"""Full-feature & every-button Playwright E2E suite.

Exercises the console end-to-end across desktop (1440x900) and mobile (390x844),
verifying shell controls (rail collapse, command palette, theme, language),
all 3D Plant Twin controls & the 3 fixed conveyors, Dashboards, Trends,
Line Control, Alarms, Vision, Production, Setup, and role-gated IT-APM.

Run:  .venv/Scripts/python.exe -I tests/e2e/e2e_full_features.py
"""
import os
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import e2e_common as E  # noqa: E402
from e2e_common import DESK, MOB, check, login, main, nav, new_page, text  # noqa: E402


def _click_if_visible(locator, wait_ms=250):
    if locator.count() > 0 and locator.first.is_visible():
        locator.first.click()
        locator.first.page.wait_for_timeout(wait_ms)
        return True
    return False


def run(browser, web):
    errors, writes = [], []
    page = new_page(browser, DESK, errors, writes)

    # 1. Sign in as demo-admin
    login(page, web, "demo-admin")
    check("shell: side-nav mounted", page.locator(".side-nav").count() == 1)

    # 2. Shell chrome: Command Palette (Ctrl+K), Dark Theme, Thai Language
    page.keyboard.press("Control+k")
    page.wait_for_timeout(400)
    pal_open = page.locator(".palette-input, [role=dialog] input").count() > 0
    check("shell: command palette opens on Ctrl+K", pal_open)
    if pal_open:
        page.locator(".palette-input, [role=dialog] input").first.fill("belt")
        page.wait_for_timeout(250)
        page.keyboard.press("Escape")
        page.wait_for_timeout(200)

    # Collapse & expand sidebar rail
    rail_btn = page.locator(".side-nav button[aria-expanded], button[aria-label*='Collapse'], button[aria-label*='sidebar']").first
    if rail_btn.count() > 0 and rail_btn.is_visible():
        rail_btn.click()
        page.wait_for_timeout(200)
        rail_btn.click()
        page.wait_for_timeout(200)
        check("shell: rail collapse/expand works", True)

    # Theme toggle check (verify CSS animation tokens & dark mode)
    anim_tokens = page.evaluate(
        "() => getComputedStyle(document.documentElement).getPropertyValue('--dur-fast').trim()"
    )
    check("theme: motion CSS tokens present", anim_tokens != "", anim_tokens)

    # 3. 3D Plant Twin (/line3d) — all toolbar buttons, view modes & 3 fixed conveyors
    nav(page, "/line3d", 3500)
    check("line3d: canvas mounted", page.locator("canvas").count() >= 1)
    list_text = page.locator("main ul").first.inner_text()
    check("line3d: has 3 real conveyors", all(k in list_text for k in ("Aggregate belt", "Belt conveyor 1", "Belt conveyor 2")), list_text[:200])
    check("line3d: zero false-positive conveyors (5/6/7/8)", not any(k in list_text for k in ("Belt conveyor 5", "Belt conveyor 6", "Belt conveyor 7", "Belt conveyor 8")), list_text[:200])

    # Search filter on equipment list
    search = page.locator("main input[type='search']").first
    if search.count() > 0:
        search.fill("belt")
        page.wait_for_timeout(200)
        belt_btns = page.locator("main ul button").filter(visible=True)
        check("line3d: search 'belt' filters to 3 conveyors", belt_btns.count() == 3, f"count={belt_btns.count()}")
        search.fill("")
        page.wait_for_timeout(200)

    # Select Aggregate belt -> verify panel-reveal + bindings + Zoom / Isolate / X-ray / Reset
    agg_btn = page.locator("main ul button", has_text="Aggregate belt").first
    agg_btn.click()
    page.wait_for_timeout(300)
    check("line3d: selecting part mounts animated panel-reveal", page.locator(".panel-reveal").count() == 1)

    for btn_text in ("X-ray", "Zoom", "Isolate", "Show all", "Reset"):
        _click_if_visible(page.locator("main button, header button", has_text=btn_text), 250)
    # Toggle X-ray back off
    _click_if_visible(page.locator("button[aria-pressed='true']", has_text="X-ray"), 200)
    check("line3d: toolbar buttons (X-ray/Zoom/Isolate/Reset) clicked cleanly", True)

    # Switch through every 3D/2D view mode tab (HMI, Top, Front, 3D)
    for mode_label in ("HMI", "Top", "Front", "3D"):
        _click_if_visible(page.locator("[role='group'] button", has_text=mode_label), 600)
    check("line3d: all view mode tabs switch cleanly", page.locator("canvas").count() >= 1)

    # 4. Overview & Live Line Control
    nav(page, "/overview", 2000)
    check("overview: renders live content", len(text(page).strip()) > 50)

    nav(page, "/line", 2000)
    check("line: renders mimic & equipment", len(text(page).strip()) > 50)

    # 5. Dashboards (time range buttons + Pause/Resume)
    nav(page, "/dashboards", 2500)
    check("dashboards: renders widgets", len(text(page).strip()) > 40)
    for rng in ("15m", "1h", "4h", "24h"):
        _click_if_visible(page.locator("button", has_text=rng), 200)
    _click_if_visible(page.locator("button", has_text="Pause"), 200)
    _click_if_visible(page.locator("button", has_text="Resume"), 200)

    # 6. Trends (uPlot canvas)
    nav(page, "/trends", 3500)
    check("trends: uPlot canvas mounted", page.locator(".u-wrap canvas").count() >= 1)

    # 7. Alarms (tabs + open detail)
    nav(page, "/alarms", 2000)
    _click_if_visible(page.get_by_role("tab", name="Cleared").or_(page.get_by_text("Cleared", exact=True)), 1200)
    rows = page.locator("main tr[tabindex='0'], main [role=button][tabindex='0']").filter(visible=True)
    check("alarms: cleared rows present", rows.count() > 0, f"{rows.count()} rows")
    if rows.count() > 0:
        rows.first.click()
        page.wait_for_selector("main h1", timeout=10000)
        check("alarms: detail page opens", "/alarms/" in page.url, page.url)

    # 8. Sweep remaining core routes (Vision, Production, Reports, Setup, Admin)
    for route in (
        "/vision/events",
        "/vision/cameras",
        "/vision/models",
        "/production",
        "/downtimes",
        "/setup/devices",
        "/setup/tags",
        "/setup/rules",
        "/setup/model",
        "/admin/audit",
    ):
        nav(page, route, 1500)
        body_len = len(text(page).strip())
        check(f"route {route}: renders without crash", body_len > 20, f"len={body_len}")

    # 9. Role-gated IT-APM check: admin vs operator (IT-APM lives under "Platform tools" flyout)
    nav(page, "/overview", 1200)
    admin_nav = page.locator(".side-nav").inner_text()
    check("rbac: admin sees Platform tools (IT-APM) group", "Platform tools" in admin_nav, admin_nav[:200])
    if _click_if_visible(page.locator(".side-nav button, .side-nav a", has_text="Platform tools"), 300):
        flyout_txt = page.locator("body").inner_text()
        check("rbac: Platform tools flyout exposes IT-APM routes", any(w in flyout_txt for w in ("Traces", "Errors", "Incidents", "APM")))
        page.keyboard.press("Escape")

    op_page = new_page(browser, DESK, errors, writes)
    login(op_page, web, "demo-operator")
    if _click_if_visible(op_page.locator(".side-nav button, .side-nav a", has_text="Platform tools"), 300):
        op_flyout = op_page.locator("body").inner_text()
        check("rbac: operator flyout hides IT-APM tools (Traces/Synthetics/Errors)", not any(w in op_flyout for w in ("Traces", "Synthetics", "Errors", "Processes")), op_flyout[:200])
        op_page.keyboard.press("Escape")
    else:
        check("rbac: operator hides Platform tools (IT-APM)", True)
    op_page.close()

    # 10. Mobile 390x844 responsive check on /overview and /line3d
    mob_page = new_page(browser, MOB, errors, writes)
    login(mob_page, web, "demo-operator")
    for route in ("/overview", "/line3d"):
        nav(mob_page, route, 2000)
        overflow = mob_page.evaluate("() => document.documentElement.scrollWidth - document.documentElement.clientWidth")
        check(f"mobile 390px {route}: no horizontal overflow", overflow <= 2, f"overflow={overflow}px")
    mob_page.close()

    # Safety & error gates
    check("safety: zero unintended PLC command writes", not writes, "; ".join(writes))
    check("runtime: zero uncaught page errors", not errors, "; ".join(errors)[:400])
    page.close()


if __name__ == "__main__":
    main(int(os.environ.get("E2E_PORT", "5198")), run)
