"""End-to-end checks for the Demand forecast page, desktop and mobile, with screenshots.

Usage: python e2e/demand_e2e.py [base URL] [chrome path]
"""

import asyncio
import sys
from pathlib import Path

from playwright.async_api import async_playwright

U = (sys.argv[1].rstrip("/") + "/") if len(sys.argv) > 1 else "http://localhost:4173/"
CHROME = sys.argv[2] if len(sys.argv) > 2 else None
SHOTS = Path("e2e/screens")
res = []


def rec(name, ok, detail=""):
    res.append((name, bool(ok), detail))


async def main():
    SHOTS.mkdir(parents=True, exist_ok=True)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])
        errs = []
        ctx = await b.new_context(viewport={"width": 1440, "height": 900})
        pg = await ctx.new_page()
        pg.on("pageerror", lambda e: errs.append(str(e)))
        await pg.goto(U + "#/demand")
        await pg.wait_for_selector("text=Held-out test period", timeout=20000)
        txt = await pg.locator("main").inner_text()
        rec("Page loads model files and evaluation", "Models against the baselines" in txt)
        rec("Labelled as public proxy data, not COYU", "Public proxy data" in txt and "not COYU data" in txt and "Indian quick commerce" in txt)
        rec("Honest promotion result shown", "Seasonal naive" in txt and "not promoted" in txt and "calibration" in txt)
        rec("Charts render", await pg.locator(".recharts-surface").count() >= 2)
        cmp_rows = await pg.locator("table").nth(0).locator("tbody tr").count()
        rec("Four models compared", cmp_rows == 4, str(cmp_rows))
        riders = pg.locator("table").nth(2)
        rec("Five rider plans compared", await riders.locator("tbody tr").count() == 5)
        before = await riders.inner_text()
        await pg.get_by_label("City for rider simulation").select_option("delhi")
        await pg.wait_for_timeout(200)
        rec("Rider simulation reruns for another city", before != await riders.inner_text())
        rec("Live inference labelled as a candidate, not promoted", "not promoted" in await pg.locator("text=Candidate model").inner_text())
        await pg.screenshot(path=str(SHOTS / "demand-desktop.png"), full_page=True)
        live_chart = pg.locator(".recharts-surface").last  # the live-inference chart is the last chart on the page
        tip_before = await live_chart.inner_html()
        s = pg.get_by_role("slider", name="Scale the last 7 days")
        await s.focus()
        for _ in range(10):
            await pg.keyboard.press("ArrowRight")
        await pg.wait_for_timeout(200)
        rec("Editing the inputs changes the live forecast", tip_before != await live_chart.inner_html())
        for _ in range(30):
            await pg.keyboard.press("ArrowRight")
        await pg.wait_for_timeout(200)
        rec("Extreme inputs are flagged by input monitoring", await pg.get_by_role("status").filter(has_text="Outside the training range").count() == 1)
        await ctx.close()

        m = await b.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
        mp = await m.new_page()
        mp.on("pageerror", lambda e: errs.append("mobile: " + str(e)))
        await mp.goto(U + "#/demand")
        await mp.wait_for_selector("text=Held-out test period", timeout=20000)
        rec("No sideways page scroll on mobile", await mp.evaluate("document.documentElement.scrollWidth - innerWidth") <= 1)
        await mp.screenshot(path=str(SHOTS / "demand-mobile.png"), full_page=True)
        await b.close()
        rec("No page errors", not errs, str(errs[:3]))


asyncio.run(main())
for c, ok, d in res:
    print("PASS" if ok else "FAIL", "|", c, "|", d)
print(sum(r[1] for r in res), "/", len(res), "passed")
sys.exit(0 if all(r[1] for r in res) else 1)
