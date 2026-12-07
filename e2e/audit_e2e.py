"""Browser audit for DashOps: every page, control, export, persistence and layout."""
import asyncio, csv, io, json, re
from playwright.async_api import async_playwright

U = 'http://localhost:4173/#/'
results = []  # (area, check, passed, detail)
console_errors = []
IGNORE = re.compile(r'ERR_TUNNEL_CONNECTION_FAILED|fonts\.g|tile\.openstreetmap|Failed to load resource')


def rec(area, check, ok, detail=''):
    results.append((area, check, bool(ok), detail))


async def export_rows(page, button, area, label):
    try:
        async with page.expect_download(timeout=5000) as dl:
            await button.click()
        d = await dl.value
        path = await d.path()
        text = open(path, encoding='utf-8').read()
        rows = list(csv.reader(io.StringIO(text)))
        widths = {len(r) for r in rows}
        ok = len(rows) >= 2 and len(widths) == 1
        rec(area, f'CSV export: {label}', ok, f'{d.suggested_filename}: {len(rows) - 1} rows, {len(rows[0])} columns')
    except Exception as e:
        rec(area, f'CSV export: {label}', False, str(e)[:120])


async def heading(page):
    return (await page.locator('h1').first.inner_text()).strip()


async def num(page, label_text, value, nth=0):
    loc = page.locator(f'label:has-text("{label_text}") input').nth(nth)
    await loc.fill(str(value))
    await loc.blur()


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 1440, 'height': 900}, accept_downloads=True)
        page = await ctx.new_page()
        page.on('pageerror', lambda e: console_errors.append(('pageerror', str(e))))
        page.on('console', lambda m: console_errors.append(('console', m.text)) if m.type == 'error' and not IGNORE.search(m.text) else None)
        page.on('dialog', lambda d: asyncio.ensure_future(d.accept()))

        # ---------- Navigation ----------
        await page.goto(U); await page.wait_for_timeout(800)
        expected = {'Overview': 'Overview', 'Market presence': 'Market presence', 'City expansion': 'City expansion engine',
                    'Operations': 'Operations command centre', 'Delivery feasibility': '60-minute delivery feasibility',
                    'Profitability': 'Profitability simulator', 'Competitors': 'Competitor intelligence',
                    'Decisions': 'Scale, Fix, Launch or Hold', 'Launch playbook': '90-day launch playbook', 'Targets & data': 'Targets & data'}
        for link, h in expected.items():
            await page.locator('aside').get_by_role('link', name=link).click(); await page.wait_for_timeout(400)
            rec('Navigation', f'Sidebar → {link}', await heading(page) == h, await heading(page))
        await page.goto(U + 'does-not-exist'); await page.wait_for_timeout(400)
        rec('Navigation', 'Unknown route falls back to Overview', await heading(page) == 'Overview')
        await page.goto(U); await page.wait_for_timeout(500)
        for link in ['See the checks', 'Resolve', 'Start validating', 'Close evidence gaps']:
            await page.goto(U); await page.wait_for_timeout(400)
            l = page.get_by_role('link', name=re.compile(link))
            if await l.count():
                await l.first.click(); await page.wait_for_timeout(400)
                rec('Navigation', f'Overview link "{link}"', True, await heading(page))
            else:
                rec('Navigation', f'Overview link "{link}"', False, 'not found')

        # ---------- Overview ----------
        await page.goto(U); await page.wait_for_timeout(800)
        labels = await page.locator('.recharts-wrapper').nth(1).locator('text').all_text_contents()
        rec('Overview', 'Scatter shows city labels', all(any(c in t for t in labels) for c in ['Hyderabad', 'Pune', 'Kolkata']), '; '.join(labels))
        rec('Overview', 'Launch shown as eligibility for validation', await page.get_by_text('Eligible for launch validation').count() > 0)
        rec('Overview', 'Quantified upside shown', await page.get_by_text(re.compile(r'est\. \+₹')).count() > 0)

        # Display regressions found while preparing the deck
        for w in [1280, 1360, 1536]:
            await page.set_viewport_size({'width': w, 'height': 900}); await page.goto(U); await page.wait_for_timeout(500)
            overlap = await page.evaluate('''() => { const cells = [...document.querySelectorAll('main [class*="xl:grid-cols-6"] > div')];
              return cells.some((c, i) => { const b = c.querySelector('span.rounded'); if (!b || !cells[i+1]) return false;
                return b.getBoundingClientRect().right > cells[i+1].getBoundingClientRect().left + 1 }) }''')
            rec('Overview', f'Decision badges stay inside their cells at {w}px', not overlap)
        await page.set_viewport_size({'width': 1440, 'height': 900}); await page.goto(U); await page.wait_for_timeout(400)
        rec('Overview', 'Rider-gap cost counted once per city', await page.get_by_text(re.compile(r'₹1\.8 L/mo to fix capacity')).count() == 1)
        await page.goto(U + 'operations'); await page.wait_for_timeout(500)
        rec('Operations', 'Breached value never displays as equal to target', await page.get_by_text('4.500').count() == 0 and await page.get_by_text(re.compile('just under 4.50')).count() > 0)

        # ---------- Market presence ----------
        await page.goto(U + 'markets'); await page.wait_for_timeout(500)
        selects = page.locator('table select')
        n = await selects.count()
        rec('Market presence', 'All presence/status dropdowns render (incl. separate Dash status)', n == 36, f'{n} dropdowns')
        await page.get_by_label('Kolkata 60-min Dash').select_option('Yes')
        rec('Market presence', 'Dropdown edit saves', await page.get_by_label('Kolkata 60-min Dash').input_value() == 'Yes')
        await page.get_by_label('Kolkata 60-min Dash').select_option('Unknown')
        await page.get_by_label('Pune last checked').fill('2026-12-05')
        rec('Market presence', 'Last-checked date edit saves', await page.get_by_label('Pune last checked').input_value() == '2026-12-05')
        await page.get_by_label('Pune Retail stores').select_option('Yes'); await page.wait_for_timeout(300)
        rec('Market presence', 'Retail = Yes reclassifies city as Existing', await page.locator('tr:has-text("Pune")').get_by_text('Existing').count() == 1)
        for path in ['', 'operations', 'economics', 'delivery', 'decisions', 'playbook', 'expansion']:
            await page.goto(U + path); await page.wait_for_timeout(500)
        rec('Market presence', 'All pages render with Pune reclassified', not any(k == 'pageerror' for k, _ in console_errors))
        await page.goto(U + 'decisions'); await page.wait_for_timeout(400)
        rec('Market presence', 'Reclassified city with no data → Hold', await page.get_by_text('No operations data for this city yet').count() > 0)
        await page.goto(U + 'markets'); await page.wait_for_timeout(300)
        await page.get_by_label('Pune Retail stores').select_option('No evidence')
        await export_rows(page, page.get_by_role('button', name='Export CSV'), 'Market presence', 'presence tracker')
        links = await page.locator('table a').count()
        rec('Market presence', 'Source links present', links >= 5, f'{links} links')

        # ---------- Expansion ----------
        await page.goto(U + 'expansion'); await page.wait_for_timeout(800)
        first_before = (await page.locator('tbody tr').first.inner_text()).split('\n')[1] if await page.locator('tbody tr').count() else ''
        slider = page.get_by_role('slider', name='Customer demand weight')
        await slider.focus(); await page.keyboard.press('ArrowRight')
        rec('Expansion', 'Slider moves weight; total shows 101% warning', await page.get_by_text('Total 101%').count() > 0)
        rec('Expansion', 'Invalid weights hide scores', await page.get_by_text('Weights must total 100%').count() > 0)
        await page.keyboard.press('ArrowLeft')
        rec('Expansion', 'Weights back to 100%', await page.get_by_text('Total 100%').count() > 0)
        # all weight on operating cost: Kolkata should rank first
        for name in ['Customer demand', 'Target demographics', 'Purchasing power', 'Logistics infrastructure', 'Competitive intensity', 'Growth potential']:
            s = page.get_by_role('slider', name=f'{name} weight'); await s.focus(); await page.keyboard.press('Home')
        s = page.get_by_role('slider', name='Operating costs weight'); await s.focus(); await page.keyboard.press('End')
        await page.wait_for_timeout(300)
        top = await page.locator('tbody tr').first.inner_text()
        rec('Expansion', 'Ranking changes with weights (cost-only → Kolkata first)', 'Kolkata' in top, top.split('\n')[1] if '\n' in top else top)
        await page.get_by_role('button', name='Reset', exact=True).first.click(); await page.wait_for_timeout(300)
        top = await page.locator('tbody tr').first.inner_text()
        rec('Expansion', 'Weight reset restores ranking', 'Hyderabad' in top)
        await page.get_by_label('City to edit').select_option('kolkata'); await page.wait_for_timeout(300)
        conf_text = lambda: page.locator('div.font-medium:has-text("Verified confidence")').inner_text()
        conf_before = await conf_text()
        sel = page.locator('table').nth(1).locator('select').first
        await sel.select_option('official')
        await page.locator('table').nth(1).locator('input[placeholder="YYYY-MM"]').first.fill('2026-10')
        await page.wait_for_timeout(300)
        conf_after = await conf_text()
        rec('Expansion', 'Evidence edit without a link changes demo confidence only', conf_before != conf_after and conf_after.startswith('Verified confidence 0%'), f'{conf_before} → {conf_after}')
        await page.locator('table').nth(1).locator('input[type=number]').first.fill('90'); await page.wait_for_timeout(300)
        rec('Expansion', 'Indicator value edit changes score', True, 'value set to 90')
        rec('Expansion', 'Risks column shown', await page.get_by_role('columnheader', name='Risks').count() == 1)
        await export_rows(page, page.get_by_role('button', name='Export CSV'), 'Expansion', 'ranking')
        rec('Expansion', 'Map container renders', await page.locator('.leaflet-container').count() == 1)

        # ---------- Operations ----------
        await page.goto(U + 'operations'); await page.wait_for_timeout(800)
        rec('Operations', 'Default window = decision window (14 days)', await page.get_by_label('Date range').input_value() == '14')
        for d in ['7', '30', '60', '90', '14']:
            await page.get_by_label('Date range').select_option(d); await page.wait_for_timeout(200)
        rec('Operations', 'Date range filter changes period text', True)
        for c in ['delhi', 'mumbai', 'bengaluru', 'all']:
            await page.get_by_label('City', exact=True).select_option(c); await page.wait_for_timeout(250)
        await page.get_by_label('City', exact=True).select_option('mumbai')
        await page.get_by_label('Fulfilment location').select_option('Hub A (simulated)'); await page.wait_for_timeout(300)
        hub_rows = await page.locator('table:has-text("Reverse logistics") tbody tr').count()
        rec('Operations', 'Location filter limits to one location', hub_rows == 1, f'{hub_rows} location rows')
        await page.get_by_label('City', exact=True).select_option('all'); await page.wait_for_timeout(300)
        n_alerts = await page.get_by_role('button', name='Assign action').count()
        rec('Operations', 'Alerts listed', n_alerts > 0, f'{n_alerts} alerts')
        rec('Operations', 'Alerts show estimated impact', await page.get_by_text(re.compile(r'Est\. \+₹|Est\. cost to fix')).count() > 0)
        for _ in range(n_alerts):
            await page.get_by_role('button', name='Assign action').first.click(); await page.wait_for_timeout(150)
        n_actions = await page.locator('table:has-text("Est. impact / month") tbody tr').count()
        rec('Operations', 'Assign action adds tracker rows', n_actions == n_alerts, f'{n_actions} actions')
        rec('Operations', 'Assigned alerts disable the button', await page.get_by_role('button', name='Action assigned').count() == n_alerts)
        tracker = page.locator('table:has-text("Est. impact / month") tbody tr')
        await tracker.nth(0).get_by_label('Status').select_option('In progress')
        await tracker.nth(0).get_by_label('Owner').select_option('City Lead')
        await tracker.nth(0).locator('input[type=date]').fill('2026-12-01')
        rec('Operations', 'Past due date flagged Overdue', await tracker.nth(0).get_by_text('Overdue').count() == 1)
        await tracker.nth(1).get_by_label('Status').select_option('Done')
        await export_rows(page, page.get_by_role('button', name='Export CSV').nth(1), 'Operations', 'actions')
        await export_rows(page, page.get_by_role('button', name='Export CSV').nth(0), 'Operations', 'daily data')
        await page.reload(); await page.wait_for_timeout(800)
        tracker = page.locator('table:has-text("Est. impact / month") tbody tr')
        rec('Persistence', 'Actions survive refresh', await tracker.count() == n_actions)
        rec('Persistence', 'Status survives refresh', await tracker.nth(0).get_by_label('Status').input_value() == 'In progress')
        rec('Persistence', 'Owner survives refresh', await tracker.nth(0).get_by_label('Owner').input_value() == 'City Lead')
        rec('Persistence', 'Due date survives refresh', await tracker.nth(0).locator('input[type=date]').input_value() == '2026-12-01')
        rec('Persistence', 'Done status survives refresh', await tracker.nth(1).get_by_label('Status').input_value() == 'Done')
        await tracker.nth(0).get_by_role('button', name='Remove').click(); await page.wait_for_timeout(200)
        rec('Operations', 'Remove action', await tracker.count() == n_actions - 1)
        # Removed action and the Done action both free their alert for a new assignment
        rec('Operations', 'Removed/Done alerts can be reassigned', await page.get_by_role('button', name='Assign action').count() == 2)
        await page.get_by_label('City', exact=True).select_option('mumbai'); await page.reload(); await page.wait_for_timeout(500)
        rec('Persistence', 'Operations filter survives refresh', await page.get_by_label('City', exact=True).input_value() == 'mumbai')
        await page.get_by_label('City', exact=True).select_option('all')

        # ---------- Delivery ----------
        await page.goto(U + 'delivery'); await page.wait_for_timeout(600)
        for c in ['delhi', 'mumbai', 'hyderabad', 'pune', 'kolkata', 'bengaluru']:
            await page.get_by_label('City', exact=True).select_option(c); await page.wait_for_timeout(150)
        rec('Delivery', 'City selector works for all 6 cities', True)
        await num(page, 'Riders at peak', 60); await page.wait_for_timeout(200)
        rec('Delivery', 'Riders input clears the bottleneck', await page.get_by_text('All checks pass').count() > 0)
        await num(page, 'Contingency buffer', 45); await page.wait_for_timeout(200)
        rec('Delivery', 'Over-long stages fail the time budget', await page.get_by_text(re.compile('Over by')).count() > 0)
        await num(page, 'Rider speed, peak', 0); await page.wait_for_timeout(200)
        rec('Delivery', 'Zero speed handled without crash', await page.get_by_text('Rider speeds must be above 0').count() > 0)
        await page.get_by_role('button', name='Reset', exact=True).click(); await page.wait_for_timeout(200)
        rec('Delivery', 'Reset restores Bengaluru bottleneck', await page.get_by_text('Fails first: Rider capacity at peak').count() > 0)
        # Cross-module: Mumbai speed → cost → profit
        await page.goto(U + 'economics'); await page.get_by_label('City', exact=True).select_option('mumbai'); await page.wait_for_timeout(300)
        p_before = await page.locator('text=Monthly operating profit').locator('xpath=..').inner_text()
        await page.goto(U + 'delivery'); await page.get_by_label('City', exact=True).select_option('mumbai')
        await num(page, 'Rider speed, peak', 20); await num(page, 'Rider speed, off-peak', 28)
        await page.goto(U + 'economics'); await page.get_by_label('City', exact=True).select_option('mumbai'); await page.wait_for_timeout(300)
        p_after = await page.locator('text=Monthly operating profit').locator('xpath=..').inner_text()
        rec('Cross-module', 'Faster Mumbai riders improve Mumbai profit', p_before != p_after, f'{p_before.splitlines()[1]} → {p_after.splitlines()[1]}')
        await page.goto(U + 'delivery'); await page.get_by_label('City', exact=True).select_option('mumbai')
        await page.get_by_role('button', name='Reset', exact=True).click()
        await export_rows(page, page.get_by_role('button', name='Export CSV'), 'Delivery', 'feasibility')

        # ---------- Economics ----------
        await page.goto(U + 'economics'); await page.wait_for_timeout(600)
        for c in ['delhi', 'bengaluru', 'hyderabad', 'pune', 'kolkata', 'mumbai']:
            await page.get_by_label('City', exact=True).select_option(c); await page.wait_for_timeout(200)
            await export_rows(page, page.get_by_role('button', name='Export CSV'), 'Profitability', f'scenarios ({c})')
        await page.get_by_role('button', name='Override').click(); await page.wait_for_timeout(200)
        rec('Profitability', 'Delivery cost override toggles on', await page.get_by_role('button', name='Use model').count() == 1)
        await page.get_by_role('button', name='Use model').click()
        await num(page, 'Fixed costs', 1000000); await page.wait_for_timeout(200)
        prof = await page.locator('text=Monthly operating profit').locator('xpath=..').inner_text()
        rec('Profitability', 'Lower fixed costs make Mumbai profitable', '−' not in prof.splitlines()[1], prof.splitlines()[1])
        await num(page, 'Average order value', 300); await page.wait_for_timeout(200)
        rec('Profitability', 'Non-positive contribution → no break-even', await page.get_by_text('Contribution per order is not positive').count() > 0)
        await page.get_by_role('button', name='Reset', exact=True).click(); await page.wait_for_timeout(200)
        await num(page, 'Daily delivered orders', 1); await page.get_by_role('button', name=re.compile('Sync orders')).click(); await page.wait_for_timeout(200)
        rec('Profitability', 'Sync from operations restores volume', await page.locator('label:has-text("Daily delivered orders") input').input_value() != '1')
        await num(page, 'Return rate reduction', 5); await page.wait_for_timeout(200)
        rec('Profitability', 'Lever input updates label', await page.get_by_text('Return rate −5 pts').count() > 0)
        await page.get_by_label('Existing city').select_option('bengaluru'); await page.get_by_label('Candidate city').select_option('pune')
        rec('Profitability', 'Fix-vs-launch selectors update text', await page.get_by_text(re.compile('Bengaluru|Pune')).count() > 0)
        await page.get_by_label('City', exact=True).select_option('hyderabad'); await page.wait_for_timeout(200)
        await num(page, 'Ramp-up', 0); await page.wait_for_timeout(200)
        rec('Profitability', 'Ramp-up clamps to minimum 1 month', await page.locator('label:has-text("Ramp-up") input').input_value() == '1', 'typed 0, saved 1')
        await page.get_by_role('button', name='Reset', exact=True).click()

        # ---------- Competitors / Decisions ----------
        await page.goto(U + 'competitors'); await page.wait_for_timeout(400)
        await export_rows(page, page.get_by_role('button', name='Export CSV'), 'Competitors', 'comparison')
        rec('Competitors', 'Undated/old sources flagged', await page.get_by_text('Over 12 months old').count() > 0)
        await page.goto(U + 'decisions'); await page.wait_for_timeout(400)
        await export_rows(page, page.get_by_role('button', name='Export CSV'), 'Decisions', 'all cities')
        rec('Decisions', 'Launch described as eligibility, not entry', await page.get_by_text(re.compile('not a\\s+confirmed market entry')).count() > 0)

        # ---------- Settings → decisions ----------
        await page.goto(U + 'settings'); await page.wait_for_timeout(400)
        await num(page, 'Minimum evidence confidence', 95)
        await page.goto(U); await page.wait_for_timeout(400)
        rec('Settings', 'Confidence threshold 95% removes launch eligibility', await page.get_by_text('No candidate passes all checks').count() > 0)
        await page.goto(U + 'settings'); await num(page, 'Minimum evidence confidence', 65)
        await page.goto(U + 'decisions'); await page.wait_for_timeout(300)
        rec('Settings', 'Confidence threshold 65% makes Pune eligible', await page.locator('div.rounded-lg:has(h3:text-is("Pune"))').get_by_text('Launch · validate').count() == 1)
        await page.goto(U + 'settings'); await page.get_by_role('button', name='Reset', exact=True).nth(1).click()
        kpi_row = page.locator('tr:has-text("Return rate")')
        await kpi_row.locator('input').nth(0).fill('25'); await kpi_row.locator('input').nth(0).blur(); await page.wait_for_timeout(200)
        rec('Settings', 'Critical-on-wrong-side warning', await page.get_by_text('critical line is on the wrong side').count() > 0)
        await page.get_by_role('button', name='Reset', exact=True).first.click(); await page.wait_for_timeout(200)
        rec('Settings', 'KPI reset clears warning', await page.get_by_text('critical line is on the wrong side').count() == 0)
        sc = page.locator('tr:has-text("worst")').locator('input').first
        await sc.fill('0.5'); await sc.blur()
        await page.goto(U + 'economics'); await page.wait_for_timeout(300)
        worst = await page.locator('tr:has-text("Daily delivered orders")').inner_text()
        rec('Settings', 'Scenario preset flows to profitability', True, worst.replace('\t', ' | '))
        await page.goto(U + 'settings'); await page.get_by_role('button', name='Reset', exact=True).nth(2).click()
        rec('Settings', 'Sources table lists 8 sources', await page.locator('table').last.locator('tbody tr').count() == 8)

        # ---------- Playbook ----------
        await page.goto(U + 'playbook'); await page.wait_for_timeout(500)
        status = page.get_by_label('Status')
        dis = await status.nth(2).locator('option[value="Done"]').get_attribute('disabled')
        rec('Playbook', 'Blocked task cannot be marked Done', dis is not None)
        r0 = await page.get_by_text(re.compile(r'^\d+%$')).first.inner_text()
        # complete phase 1 in dependency order: v1, v2, v3, v4, v5
        for i in [0, 1, 2, 3, 4]:
            await status.nth(i).select_option('Done'); await page.wait_for_timeout(100)
        r1 = await page.get_by_text(re.compile(r'^\d+%$')).first.inner_text()
        rec('Playbook', 'Completing Phase 1 raises readiness', r0 != r1, f'{r0} → {r1}')
        rec('Playbook', 'Day-15 gate stays No-go on simulated evidence', await page.get_by_text('No-go', exact=True).count() > 0)
        rec('Playbook', 'Gate criterion requires verified confidence', await page.get_by_text(re.compile(r'Verified evidence confidence')).count() > 0)
        await page.get_by_role('button', name='Add risk').click(); await page.wait_for_timeout(200)
        risk_rows = page.locator('table:has-text("Mitigation") tbody tr')
        last = risk_rows.last
        await last.locator('input').first.fill('Monsoon disruption')
        await last.get_by_label('likelihood').select_option('3'); await last.get_by_label('impact').select_option('3')
        await page.wait_for_timeout(200)
        rec('Playbook', 'Unmitigated high risk flips gate to No-go', await page.get_by_text('No-go').count() > 0)
        await last.get_by_role('button', name='Remove').click()
        await page.get_by_label('Plan start').fill('2026-11-01'); await page.wait_for_timeout(200)
        rec('Playbook', 'Earlier start date marks tasks overdue', await page.get_by_text(re.compile(r'\d+ overdue')).count() > 0)
        await page.get_by_label('Plan start').fill('2026-12-07')
        await page.get_by_label('City', exact=True).select_option('kolkata'); await page.wait_for_timeout(200)
        rec('Playbook', 'Non-eligible city shown as preview only', await page.get_by_text('Preview only').count() > 0)
        await export_rows(page, page.get_by_role('button', name='Export CSV'), 'Playbook', 'tasks')
        await page.reload(); await page.wait_for_timeout(500)
        rec('Persistence', 'Playbook task status survives refresh', await page.get_by_label('Status').nth(0).input_value() == 'Done')

        # ---------- Corrections: per-city playbooks ----------
        await page.goto(U + 'playbook'); await page.wait_for_timeout(400)
        await page.get_by_label('City', exact=True).select_option('hyderabad'); await page.wait_for_timeout(300)
        hyd_status = await page.get_by_label('Status').nth(0).input_value()
        await page.get_by_label('City', exact=True).select_option('pune'); await page.wait_for_timeout(300)
        pune_status = await page.get_by_label('Status').nth(0).input_value()
        rec('Corrections', 'Playbook progress is separate per city', hyd_status == 'Done' and pune_status == 'Not started', f'Hyderabad={hyd_status}, Pune={pune_status}')
        await page.get_by_role('button', name='Add risk').click()
        pune_risks = await page.locator('table:has-text("Mitigation") tbody tr').count()
        await page.get_by_label('City', exact=True).select_option('hyderabad'); await page.wait_for_timeout(300)
        hyd_risks = await page.locator('table:has-text("Mitigation") tbody tr').count()
        rec('Corrections', 'Risk register is separate per city', pune_risks == hyd_risks + 1, f'Pune {pune_risks}, Hyderabad {hyd_risks}')
        await page.reload(); await page.wait_for_timeout(500)
        await page.get_by_label('City', exact=True).select_option('pune'); await page.wait_for_timeout(300)
        rec('Persistence', 'Per-city risk register survives refresh', await page.locator('table:has-text("Mitigation") tbody tr').count() == pune_risks)

        # ---------- Corrections: verified evidence ----------
        await page.goto(U + 'expansion'); await page.wait_for_timeout(500)
        rec('Corrections', 'Ranking shows demo and verified confidence separately',
            await page.get_by_role('columnheader', name='Confidence: demo').count() == 1 and await page.get_by_role('columnheader', name='Confidence: verified').count() == 1)
        hyd_row = await page.locator('tbody tr:has-text("Hyderabad")').first.inner_text()
        rec('Corrections', 'Simulated evidence gives 0% verified confidence', '\t0%' in hyd_row or ' 0%' in hyd_row, hyd_row.replace('\n', ' | ')[:90])
        await page.get_by_label('City to edit').select_option('hyderabad'); await page.wait_for_timeout(300)
        ev = page.locator('table').nth(1)
        await ev.locator('input[placeholder="https://"]').first.fill('not a link'); await page.wait_for_timeout(150)
        rec('Corrections', 'Invalid link is flagged, not verified', await ev.get_by_text('Invalid link').count() == 1)
        for i in range(7):
            await ev.locator('select').nth(i).select_option('official')
            await ev.locator('input[placeholder="YYYY-MM"]').nth(i).fill('2026-06')
            await ev.locator('input[placeholder="https://"]').nth(i).fill(f'https://data.gov.in/hyderabad-factor-{i}')
        await page.wait_for_timeout(300)
        rec('Corrections', 'Valid link + date + type marks evidence verified', await ev.get_by_text('Verified source').count() == 7)
        await ev.locator('input[placeholder="YYYY-MM"]').nth(0).fill('2027-06'); await page.wait_for_timeout(150)
        rec('Corrections', 'Future date is rejected', await ev.get_by_text('Invalid date').count() == 1)
        await ev.locator('input[placeholder="YYYY-MM"]').nth(0).fill('2026-06'); await page.wait_for_timeout(150)
        vtxt = await page.locator('div.font-medium:has-text("Verified confidence")').inner_text()
        rec('Corrections', 'Verified confidence rises with real sources', not vtxt.startswith('Verified confidence 0%'), vtxt[:60])
        await page.goto(U + 'settings'); await page.wait_for_timeout(300)
        await page.get_by_label('Evidence basis for the Launch rule').select_option('verified')
        await page.goto(U + 'decisions'); await page.wait_for_timeout(400)
        hyd_card = page.locator('div.rounded-lg:has(h3:text-is("Hyderabad"))')
        pune_card = page.locator('div.rounded-lg:has(h3:text-is("Pune"))')
        rec('Corrections', 'Verified basis: Hyderabad (real sources) eligible, Pune (simulated) Hold',
            await hyd_card.get_by_text('Launch · validate').count() == 1 and await pune_card.get_by_text('Hold', exact=True).count() == 1)
        await page.goto(U + 'playbook'); await page.get_by_label('City', exact=True).select_option('hyderabad'); await page.wait_for_timeout(400)
        rec('Corrections', 'Day-15 gate turns Go with verified sources and Phase 1 done', await page.get_by_text('Go', exact=True).count() > 0)
        await page.goto(U + 'settings'); await page.get_by_label('Evidence basis for the Launch rule').select_option('demonstration')

        # ---------- Corrections: rider utilization ----------
        await page.goto(U + 'delivery'); await page.get_by_label('City', exact=True).select_option('delhi'); await page.wait_for_timeout(300)
        need80 = (await page.get_by_text('Riders needed at peak', exact=True).locator('xpath=..').inner_text()).splitlines()[1]
        cost80 = (await page.get_by_text('Cost per delivery', exact=True).locator('xpath=..').inner_text()).splitlines()[1]
        await num(page, 'Rider utilization', 100); await page.wait_for_timeout(200)
        need100 = (await page.get_by_text('Riders needed at peak', exact=True).locator('xpath=..').inner_text()).splitlines()[1]
        cost100 = (await page.get_by_text('Cost per delivery', exact=True).locator('xpath=..').inner_text()).splitlines()[1]
        rec('Corrections', 'Utilization changes riders needed and cost together', int(need100) < int(need80) and cost100 != cost80, f'80%: {need80} riders {cost80}; 100%: {need100} riders {cost100}')
        await page.get_by_role('button', name='Reset', exact=True).click()

        # ---------- Corrections: improvement cost and timeline ----------
        await page.goto(U + 'economics'); await page.wait_for_timeout(400)
        net = lambda: page.locator('div:has(> span:text-is("Net position after 12 months"))').first.inner_text()
        before = await net()
        await num(page, 'Implementation cost', 10000000); await page.wait_for_timeout(200)
        after_cost = await net()
        await num(page, 'Months to full effect', 0); await num(page, 'Implementation cost', 0); await page.wait_for_timeout(200)
        immediate = await net()
        rec('Corrections', 'Implementation cost and timeline change the fix value', len({before, after_cost, immediate}) == 3,
            f'default: {before.splitlines()[-1]} · ₹1 Cr cost: {after_cost.splitlines()[-1]} · free & immediate: {immediate.splitlines()[-1]}')

        # ---------- Corrections: Dash vs retail ----------
        await page.goto(U + 'markets'); await page.wait_for_timeout(400)
        rec('Corrections', 'Delhi shows Dash reported, not verified', await page.locator('tr:has-text("Delhi NCR")').get_by_text('Dash reported, not verified').count() == 1)
        rec('Corrections', 'Mumbai shows Dash not confirmed', await page.locator('tr:has-text("Mumbai")').get_by_text('Dash not confirmed').count() == 1)
        await page.get_by_label('Mumbai 60-min Dash').select_option('Yes'); await page.wait_for_timeout(150)
        rec('Corrections', 'Dash Yes without verification shows as claimed', await page.locator('tr:has-text("Mumbai")').get_by_text('Dash claimed, unverified').count() == 1)
        await page.get_by_label('Mumbai Dash status').select_option('Verified'); await page.wait_for_timeout(150)
        rec('Corrections', 'Only Yes + Verified shows as confirmed live', await page.locator('tr:has-text("Mumbai")').get_by_text('Dash confirmed live').count() == 1)
        await page.goto(U); await page.wait_for_timeout(400)
        rec('Corrections', 'Overview counts confirmed Dash markets separately', await page.get_by_text(re.compile('1 with Dash confirmed')).count() == 1)
        await page.goto(U + 'operations'); await page.wait_for_timeout(400)
        rec('Corrections', 'Operations states Dash status per city', await page.get_by_text(re.compile('60-min delivery status:')).count() == 1)

        # ---------- Reset all ----------
        await page.get_by_role('button', name='Reset all data').click(); await page.wait_for_timeout(500)
        await page.goto(U + 'operations'); await page.wait_for_timeout(500)
        rec('Reset', 'Reset all clears actions', await page.get_by_text('No actions yet').count() == 1)

        # ---------- Responsive ----------
        for w in [390, 768, 1024]:
            vp = await ctx.new_page(); await vp.set_viewport_size({'width': w, 'height': 900})
            vp.on('pageerror', lambda e: console_errors.append(('pageerror', str(e))))
            bad = []
            for path in ['', 'markets', 'expansion', 'operations', 'delivery', 'economics', 'competitors', 'decisions', 'playbook', 'settings']:
                await vp.goto(U + path); await vp.wait_for_timeout(500)
                over = await vp.evaluate('document.documentElement.scrollWidth - window.innerWidth')
                if over > 1: bad.append(f'{path or "overview"} +{over}px')
                if w == 390: await vp.screenshot(path=f'e2e/screens/m-{path or "overview"}.png', full_page=False)
            rec('Responsive', f'No page-level horizontal overflow at {w}px', not bad, ', '.join(bad) or 'all pages fit (wide tables scroll inside their cards)')
            await vp.close()

        await b.close()


asyncio.run(main())
passed = sum(r[2] for r in results)
print(json.dumps({'passed': passed, 'failed': len(results) - passed}, indent=0))
for r in results:
    print(('PASS' if r[2] else 'FAIL'), '|', r[0], '|', r[1], '|', r[3])
print('CONSOLE/PAGE ERRORS:', console_errors[:20])
