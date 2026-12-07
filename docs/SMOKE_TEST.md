# Smoke test checklist (live site)

Do this on the live Vercel link before sharing it. It takes about 15 minutes. Tick each box; if anything fails, note the page, device and what you saw.

Use a **private / incognito window** first, so you see exactly what a recruiter sees (original data, nothing saved).

## Desktop (Chrome, and Safari or Firefox if you have them)

**Loading and navigation**
- [ ] The link opens the Overview with six city decisions: Delhi NCR Scale, Mumbai Fix, Bengaluru Fix, Hyderabad Launch · validate, Pune Hold, Kolkata Hold
- [ ] The browser tab shows the DashOps title and the navy "D" icon
- [ ] Each of the 10 sidebar links opens its page
- [ ] Copy the address of the Operations page, open it in a new tab: it loads Operations directly
- [ ] Press refresh on any page: it stays on that page (no 404)

**Charts and map**
- [ ] Overview: profit bar chart and the opportunity vs evidence scatter, with city labels
- [ ] City expansion: factor score chart and the **map with background tiles** (this could not be checked before deploying)
- [ ] Operations: four charts (orders, delivery reliability, returns vs exchanges, size availability)
- [ ] Delivery feasibility: peak staffing chart; Profitability: per-order chart
- [ ] Hovering over a chart shows a tooltip

**Core flows (2 minutes each)**
- [ ] City expansion: move a weight slider. The total turns red at 101%; move it back to 100%
- [ ] Operations: click **Assign action** on an alert. It appears in the action tracker with an owner, priority and due date
- [ ] Change that action's status to In progress, then **refresh**. The status is still In progress
- [ ] Delivery feasibility: choose Mumbai, raise peak speed. Cost per delivery falls. On Profitability, Mumbai's profit improves
- [ ] Targets & data: set "Launch rule uses" to **Verified only**. On Decisions, Hyderabad changes to Hold (no verified sources yet). Set it back to **Demo evidence**
- [ ] Launch playbook: mark the first task Done for Hyderabad, switch to Pune. Pune's first task is still Not started
- [ ] Any **Export CSV** button downloads a file that opens in Excel or Google Sheets
- [ ] Competitors and Targets & data: click two source links. They open the source page in a new tab

**Reset**
- [ ] Sidebar → **Reset all data** → OK. Your action and playbook changes are gone

## Mobile (your phone: Chrome on Android or Safari on iPhone)

- [ ] The link opens; the top bar shows DashOps and a scrollable row of page links
- [ ] Swipe through the page links; every page opens
- [ ] No page scrolls sideways as a whole (wide tables scroll inside their own box, which is expected)
- [ ] Charts fit the screen width and labels are readable
- [ ] The map shows and can be dragged
- [ ] Dropdowns and number fields open the phone's picker or keyboard
- [ ] Rotate to landscape: the layout adjusts

## Before sending the link

- [ ] README shows the live link, and GitHub's About section has the website
- [ ] In your own browser, click **Reset all data** so your demo starts clean
- [ ] Open the link once more in incognito, to confirm it still loads after the last push

## Tested before deployment (for reference)

On the production build served as plain static files (the way Vercel serves it), in Chromium:

- all 116 browser-audit checks passed
- direct links and reloads worked on every page
- charts rendered
- settings persisted, and a fresh visitor saw the original data
- the app still worked with localStorage blocked, and with fonts and map tiles blocked
- no sideways scrolling at 390, 768 and 1024 px

**Not tested before deployment:** Safari, Firefox, real phones and real map tiles. The checklist above covers these.
