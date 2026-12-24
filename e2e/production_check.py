"""Production checks: direct links, charts, map, localStorage, blocked storage and external services, mobile."""
import asyncio, re
from playwright.async_api import async_playwright
import sys
# Usage: python e2e/production_check.py [base URL]   (default: local build on port 4173)
U = (sys.argv[1].rstrip('/') + '/') if len(sys.argv) > 1 else 'http://localhost:4173/'
res=[]
def rec(c, ok, d=''): res.append((c, bool(ok), d))
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=(sys.argv[2] if len(sys.argv) > 2 else None), args=['--no-sandbox'])
        errs=[]
        # 1. Deep links load directly in a fresh browser and survive reload
        ctx = await b.new_context(viewport={'width':1440,'height':900})
        pg = await ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
        for path, h in [('#/operations','Operations command centre'),('#/playbook','90-day launch playbook'),('#/settings','Targets & data'),('#/nope','Overview')]:
            await pg.goto(U+path); await pg.wait_for_timeout(700)
            t1 = await pg.locator('h1').first.inner_text()
            await pg.reload(); await pg.wait_for_timeout(700)
            t2 = await pg.locator('h1').first.inner_text()
            rec(f'Direct link + reload {path}', t1 == h and t2 == h, t1)
        # 2. Charts render as SVG on each chart page
        for path in ['', '#/expansion', '#/operations', '#/delivery', '#/economics']:
            await pg.goto(U+path); await pg.wait_for_timeout(900)
            n = await pg.locator('.recharts-surface').count()
            rec(f'Charts render on /{path or "overview"}', n > 0, f'{n} charts')
        await pg.goto(U+'#/expansion'); await pg.wait_for_timeout(800)
        rec('Map renders with 6 city markers', await pg.locator('path.leaflet-interactive').count() == 6)
        # 3. localStorage: save, reload, persists; new browser profile starts clean
        await pg.goto(U+'#/settings'); await pg.wait_for_timeout(500)
        f = pg.locator('label:has-text("Minimum opportunity score") input'); await f.fill('77'); await f.blur()
        await pg.reload(); await pg.wait_for_timeout(500)
        rec('Setting persists after reload (localStorage)', await pg.locator('label:has-text("Minimum opportunity score") input').input_value() == '77')
        keys = await pg.evaluate('Object.keys(localStorage)')
        rec('Only one localStorage key used', keys == ['dashops-v1'], str(keys))
        ctx2 = await b.new_context(); pg2 = await ctx2.new_page()
        await pg2.goto(U+'#/settings'); await pg2.wait_for_timeout(500)
        rec('Fresh visitor gets the original data', await pg2.locator('label:has-text("Minimum opportunity score") input').input_value() == '80')
        # 4. Storage blocked (e.g. strict privacy mode): app still works in memory
        ctx3 = await b.new_context(); pg3 = await ctx3.new_page(); pg3.on('pageerror', lambda e: errs.append('blocked: '+str(e)))
        await pg3.add_init_script("Object.defineProperty(window,'localStorage',{get(){throw new Error('blocked')}})")
        await pg3.goto(U); await pg3.wait_for_timeout(800)
        rec('App works when localStorage is blocked', await pg3.locator('h1').first.inner_text() == 'Overview')
        # 5. Offline external services: fonts + tiles blocked -> app still usable
        ctx4 = await b.new_context(); await ctx4.route(re.compile(r'fonts\.(googleapis|gstatic)|openstreetmap'), lambda r: r.abort())
        pg4 = await ctx4.new_page(); await pg4.goto(U+'#/expansion'); await pg4.wait_for_timeout(800)
        rec('Works with fonts and map tiles blocked', await pg4.locator('tbody tr').count() >= 3)
        # 6. Mobile viewport
        ctx5 = await b.new_context(viewport={'width':390,'height':844}, is_mobile=True, has_touch=True); pg5 = await ctx5.new_page()
        await pg5.goto(U); await pg5.wait_for_timeout(800)
        rec('Mobile nav visible', await pg5.locator('header nav a').count() == 12)  # 12 since Phase 2 added Demand forecast (Phase 1 added Financial risk)
        over = await pg5.evaluate('document.documentElement.scrollWidth - innerWidth')
        rec('No sideways scroll on mobile overview', over <= 1, f'{over}px')
        await b.close()
        rec('No page errors', not errs, str(errs[:3]))
asyncio.run(main())
for c, ok, d in res: print('PASS' if ok else 'FAIL', '|', c, '|', d)
print(sum(r[1] for r in res), '/', len(res), 'passed')
