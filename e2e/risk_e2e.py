"""End-to-end checks for the Financial risk page, desktop and mobile, with screenshots.

Usage: python e2e/risk_e2e.py [base URL] [chrome path]   (default: local preview on port 4173, bundled Chromium)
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


async def ready(pg):
    await pg.wait_for_selector("text=Pays back within", timeout=15000)
    await pg.wait_for_function("!document.querySelector('[aria-busy=\"true\"]')", timeout=15000)


async def row(pg, city):
    return pg.locator("tr", has=pg.locator(f"button:text-is('{city}')"))


async def main():
    SHOTS.mkdir(parents=True, exist_ok=True)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])
        errs = []
        ctx = await b.new_context(viewport={"width": 1440, "height": 900})
        pg = await ctx.new_page()
        pg.on("pageerror", lambda e: errs.append(str(e)))
        await pg.goto(U + "#/risk")
        await ready(pg)
        rec("Page loads with its heading", await pg.locator("h1").first.inner_text() == "Financial risk")
        body = await pg.locator("main").inner_text()
        rec("Labelled as simulation, assumption-driven and not COYU performance",
            "not machine learning" in body and "not COYU performance" in body and "not forecasts" in body)
        rec("Charts render", await pg.locator(".recharts-surface").count() >= 3, str(await pg.locator(".recharts-surface").count()))
        rec("Comparison lists all six cities", await pg.locator("tbody button").count() == 6)
        gate_btn = pg.get_by_role("button", name="Off")
        rec("Gate is off by default", await gate_btn.count() == 1)
        hyd = await row(pg, "Hyderabad")
        pune = await row(pg, "Pune")
        rec("Hyderabad: Launch (validate) in both columns with gate off",
            (await hyd.locator("td").nth(1).inner_text()).startswith("Launch") and (await hyd.locator("td").nth(2).inner_text()).startswith("Launch"))
        rec("Pune: Hold", (await pune.locator("td").nth(2).inner_text()).startswith("Hold"))
        await pg.screenshot(path=str(SHOTS / "risk-desktop.png"), full_page=True)

        # Assumption slider moves the result
        before = await pg.locator("text=Pays back within").locator("..").inner_text()
        slider = pg.get_by_role("slider", name="Order volume spread")
        await slider.focus()
        for _ in range(30):
            await pg.keyboard.press("ArrowRight")
        await pg.wait_for_timeout(400)
        await ready(pg)
        after = await pg.locator("text=Pays back within").locator("..").inner_text()
        rec("Changing an assumption reruns the simulation", before != after, f"{before!r} -> {after!r}")

        # Gate on with a strict bar: Hyderabad becomes Hold in the risk-adjusted column only
        await gate_btn.click()
        mp = pg.get_by_label("Minimum probability")
        await mp.fill("99")
        await mp.blur()
        await pg.wait_for_timeout(600)
        await ready(pg)
        rec("Strict gate: original stays Launch, risk-adjusted becomes Hold",
            (await hyd.locator("td").nth(1).inner_text()).startswith("Launch") and (await hyd.locator("td").nth(2).inner_text()).startswith("Hold"))
        rec("Strict gate never turns Pune into Launch", (await pune.locator("td").nth(2).inner_text()).startswith("Hold"))
        await pg.screenshot(path=str(SHOTS / "risk-gate-on.png"), full_page=True)

        # Reset restores defaults
        await pg.get_by_role("button", name="Reset to defaults").click()
        await pg.wait_for_timeout(600)
        await ready(pg)
        rec("Reset restores the gate to off", await pg.get_by_role("button", name="Off").count() == 1)

        # Contradictory correlations are rejected with a message
        await pg.locator("summary", has_text="Correlations between assumptions").click()
        for label, v in (("Correlation demand aov", "0.9"), ("Correlation aov cac", "0.9"), ("Correlation demand cac", "-0.9")):
            f = pg.get_by_label(label)
            await f.fill(v)
            await f.blur()
        await pg.wait_for_timeout(700)
        alert = pg.get_by_role("alert")
        rec("Contradictory correlations are rejected", await alert.count() == 1 and "not positive definite" in await alert.inner_text())
        await ctx.close()

        # Phase 1.1: gate at its default 60% threshold, profitability outputs, wording
        ctx2 = await b.new_context(viewport={"width": 1440, "height": 900})
        pg2 = await ctx2.new_page()
        pg2.on("pageerror", lambda e: errs.append("gate60: " + str(e)))
        await pg2.goto(U + "#/risk")
        await ready(pg2)
        txt = await pg2.locator("main").inner_text()
        rec("Profitability outputs shown with horizons for a candidate city",
            all(k in txt for k in ("Positive contribution per order", "Operating profit in a steady-state month", "Any profitable month within 36", "Expected contribution per order")))
        rec("Sampling error is distinguished from assumption uncertainty", "sampling error only" in txt and "uncertainty about the assumed ranges" in txt)
        rec("Correlation-ratio measures labelled as overlapping associations", "overlapping associations, not unique contributions" in txt)
        await pg2.get_by_role("button", name="Off").click()
        await pg2.wait_for_timeout(300)
        h2 = await row(pg2, "Hyderabad")
        rec("Default 60% gate: Hyderabad original Launch, risk-adjusted Hold (57.8% < 60%)",
            (await h2.locator("td").nth(1).inner_text()).startswith("Launch") and (await h2.locator("td").nth(2).inner_text()).startswith("Hold")
            and await pg2.get_by_label("Minimum probability").input_value() == "60")
        rec("Default 60% gate: existing cities unchanged",
            all([(await (await row(pg2, c)).locator("td").nth(1).inner_text()) == (await (await row(pg2, c)).locator("td").nth(2).inner_text())
                 for c in ("Delhi NCR", "Mumbai", "Bengaluru")]))
        await pg2.screenshot(path=str(SHOTS / "risk-gate-default-60.png"), full_page=True)
        await ctx2.close()

        # Mobile
        m = await b.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
        mp2 = await m.new_page()
        mp2.on("pageerror", lambda e: errs.append("mobile: " + str(e)))
        await mp2.goto(U + "#/risk")
        await ready(mp2)
        over = await mp2.evaluate("document.documentElement.scrollWidth - innerWidth")
        rec("No sideways page scroll on mobile", over <= 1, f"{over}px")
        rec("Mobile nav includes Financial risk", await mp2.locator("header nav a", has_text="Financial risk").count() == 1)
        toggle = mp2.get_by_role("button", name="Assumptions and gate")
        box = await toggle.bounding_box()
        rec("Mobile: assumption controls reachable near the top", box is not None and box["y"] < 700, f"y={box and round(box['y'])}")
        rec("Mobile: controls folded by default", not await mp2.get_by_role("slider", name="Order volume spread").is_visible())
        await mp2.screenshot(path=str(SHOTS / "risk-mobile.png"), full_page=True)
        await toggle.click()
        rec("Mobile: controls open on tap", await mp2.get_by_role("slider", name="Order volume spread").is_visible())
        await mp2.screenshot(path=str(SHOTS / "risk-mobile-controls.png"), full_page=False)
        wide = await mp2.evaluate("""() => [...document.querySelectorAll('main table')].map(t => {
            const w = t.parentElement; return { scrolls: w.scrollWidth > w.clientWidth, minw: t.offsetWidth } })""")
        rec("Mobile: wide tables scroll inside their box, not the page",
            any(x["scrolls"] for x in wide) and await mp2.evaluate("document.documentElement.scrollWidth - innerWidth") <= 1, str(wide[:4]))
        await b.close()
        rec("No page errors", not errs, str(errs[:3]))


asyncio.run(main())
for c, ok, d in res:
    print("PASS" if ok else "FAIL", "|", c, "|", d)
print(sum(r[1] for r in res), "/", len(res), "passed")
sys.exit(0 if all(r[1] for r in res) else 1)
