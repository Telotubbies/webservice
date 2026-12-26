# Accessibility Audit Report (Round 2 — axe-core + Keyboard)

- **Branch:** `redesign/console-dd-motion`
- **Tooling:** `axe-core` (4.x, full ruleset — WCAG 2.0/2.1 A/AA + best-practice) via Playwright (`msedge` headless) against `MOCK_API=1` Vite (`localhost:5240`), signed in as `demo-admin`.
- **Coverage:** 21 routes × 4 viewport/theme modes (`1440×900` & `390×844` × `light` & `dark` = 84 scans) + 6 interactive keyboard tests.
- **Route mapping note:** Prompt shorthand routes were audited at their canonical `App.tsx` paths: `/cameras` → `/vision/cameras`, `/admin/api-keys` → `/admin/keys`, `/notify/channels` → `/notifications/channels`, `/devices` → `/connect/gateways`, `/datasources` → `/connect/sources`, motion showcase → `/dev/ui`, and first alarm detail → `/alarms/1`.

---

## Executive Summary

| Impact | Unique (Route × Rule) | Rule-Scan Instances (84 scans) | Total Failing Nodes (84 scans) |
| --- | ---: | ---: | ---: |
| **Critical** | **0** | 0 | 0 |
| **Serious** | **9** | 23 | 129 |
| **Moderate** | **5** | 18 | 22 |
| **Minor** | **3** | 10 | 18 |
| **Total** | **17** | **51** | **169** |

- **Clean routes (0 violations across all 4 modes):** `/overview`, `/events`, `/trends`, `/metrics`, `/dashboards`, `/admin/users`, `/admin/keys`, `/downtimes`, `/decisions`. (9 of 21 routes completely clean.)
- **Zero Critical violations** across all 84 scans.
- **Keyboard tests:** **6 / 6 PASS** (`HoldToConfirm`, `SwipeAction` fallback, `SelectionToolbar`, `FacetSidebar`, Desktop `Drawer`, Mobile `nav-drawer`).

---

## Top 10 Violations (Ranked by Impact & Blast Radius)

| # | Impact | Rule ID | Route(s) | Modes | Max Nodes | Likely Source File | Summary |
| ---: | --- | --- | --- | --- | ---: | --- | --- |
| 1 | **Serious** | `color-contrast` | `/notifications/channels` | 1440-light | 76 | `web/src/dd-theme.css` (`--color-ok`), `web/src/features/notify/ChannelsPage.tsx` | `text-[var(--color-ok)]` (`#1f8a5b`) on `#ffffff` is 4.33:1 (needs ≥ 4.5:1) on `"Sent"` cells. |
| 2 | **Serious** | `color-contrast` | `/dev/ui` | 390-dark, 1440-dark, 1440-light, 390-light | 13 | `web/src/shared/ui/DataGrid.tsx`, `web/src/dd-theme.css`, `web/src/ui/FormFields.tsx`, `web/src/viz/StatTile.tsx`, `web/src/viz/Panel.tsx` | Selected-row mobile labels (`text-ink-46` on `--color-row-selected`, 11 nodes in 390-dark), disabled switch `<label>` (`#9aa4b1` = 2.52:1), `text-warn-ink` (`#b26a00` = 4.23:1), refetch panel body. |
| 3 | **Serious** | `label-content-name-mismatch` | `/incidents` | 390-light, 390-dark | 4 | `web/src/features/incidents/IncidentsPage.tsx` | Mobile card `<button aria-label="Open incident ...">` omits visible text (severity/owner/status) from accessible name (WCAG 2.5.3). |
| 4 | **Serious** | `color-contrast` | `/incidents` | 1440-dark, 390-dark | 3 | `web/src/shared/ui/Status.tsx`, `web/src/dd-theme.css` | Solid `StatusPill` (`bg-[var(--color-danger)] text-white`, `#ffffff` on `#ff7a72`) is 2.53:1 in dark mode. |
| 5 | **Serious** | `label-content-name-mismatch` | `/connect/gateways` | 390-light, 390-dark | 3 | `web/src/features/devices/DevicesPage.tsx` | Mobile card `<button aria-label="Open details for ...">` omits visible inner text from accessible name. |
| 6 | **Serious** | `scrollable-region-focusable` | `/dev/ui` | all 4 modes | 1 | `web/src/shared/motion/ElasticScroll.tsx` | Scrollable container `<div class="overflow-auto ...">` lacks `tabIndex={0}` when it has no focusable children (WCAG 2.1.1). |
| 7 | **Serious** | `label-content-name-mismatch` | `/production/oee` | all 4 modes | 1 | `web/src/features/production/OeePage.tsx` | `<Link aria-label="Availability — View stops">` wraps KPI tile whose visible text includes the metric value. |
| 8 | **Serious** | `color-contrast` | `/vision/cameras` | 1440-light, 390-light | 1 | `web/src/dd-theme.css` (`--color-ok`), `web/src/features/cameras/CamerasPage.tsx` | `text-[var(--color-ok)]` (`#1f8a5b`) on `#ffffff` is 4.33:1 (< 4.5:1) on status `<p role="status">`. |
| 9 | **Serious** | `color-contrast` | `/vision/rules` | 1440-light, 390-light | 1 | `web/src/dd-theme.css` (`--color-ok`), `web/src/features/vision/RulesPage.tsx` | `text-[var(--color-ok)]` (`#1f8a5b`) on `#ffffff` is 4.33:1 (< 4.5:1) on rule status `<span>`. |
| 10 | **Moderate** | `page-has-heading-one` | `/alarms/1` | all 4 modes | 1 | `web/src/features/alarms/AlarmDetailPage.tsx` | Empty/not-found alarm detail view renders without an `<h1>`. |

---

## Per-Route Violations (Sorted by Impact)

### Routes with Violations

#### `/notifications/channels`
- **[SERIOUS] `color-contrast`** (WCAG 1.4.3 AA) — 76 nodes (`1440-light`; 0 in dark/390)
  - Element: `<span class="text-[12px] font-semibold text-[var(--color-ok)]">Sent</span>` (delivery history table cells)
  - Detail: Contrast 4.33:1 (`#1f8a5b` on `#ffffff`), expected ≥ 4.5:1.
  - File guess: `web/src/dd-theme.css` (`--color-ok`), `web/src/features/notify/ChannelsPage.tsx` (line 143)

#### `/incidents`
- **[SERIOUS] `label-content-name-mismatch`** (WCAG 2.5.3 A) — 4 nodes (`390-light`, `390-dark`)
  - Element: `<button type="button" aria-label="Open incident Sorter belt overheating above HiHi" ...>`
  - Detail: Visible text inside the mobile incident card button is not included in `aria-label`.
  - File guess: `web/src/features/incidents/IncidentsPage.tsx` (line 224)
- **[SERIOUS] `color-contrast`** (WCAG 1.4.3 AA) — 3 nodes (`1440-dark`, `390-dark`)
  - Element: `<span class="... bg-[var(--color-danger)] text-white" data-tone="alarm">`
  - Detail: Contrast 2.53:1 (`#ffffff` on `#ff7a72`), expected ≥ 4.5:1.
  - File guess: `web/src/shared/ui/Status.tsx`, `web/src/dd-theme.css`

#### `/connect/gateways` (prompt: `/devices`)
- **[SERIOUS] `label-content-name-mismatch`** (WCAG 2.5.3 A) — 3 nodes (`390-light`, `390-dark`)
  - Element: `<button type="button" aria-label="Open details for edge-batching-01" ...>`
  - Detail: Visible card text is not included in `aria-label`.
  - File guess: `web/src/features/devices/DevicesPage.tsx` (line 199)

#### `/production/oee`
- **[SERIOUS] `label-content-name-mismatch`** (WCAG 2.5.3 A) — 1 node (`1440-light`, `1440-dark`, `390-light`, `390-dark`)
  - Element: `<a class="min-w-[130px] flex-1" aria-label="Availability — View stops" href="/production/stops?...">`
  - Detail: Visible KPI tile text is not included in `aria-label`.
  - File guess: `web/src/features/production/OeePage.tsx` (line 169)

#### `/vision/cameras` (prompt: `/cameras`)
- **[SERIOUS] `color-contrast`** (WCAG 1.4.3 AA) — 1 node (`1440-light`, `390-light`)
  - Element: `<p role="status" class="flex items-center gap-1 text-[12px] font-medium text-[var(--color-ok)]">`
  - Detail: Contrast 4.33:1 (`#1f8a5b` on `#ffffff`), expected ≥ 4.5:1.
  - File guess: `web/src/dd-theme.css` (`--color-ok`), `web/src/features/cameras/CamerasPage.tsx`

#### `/vision/rules`
- **[SERIOUS] `color-contrast`** (WCAG 1.4.3 AA) — 1 node (`1440-light`, `390-light`)
  - Element: `<span class="inline-flex items-center gap-1 text-[var(--color-ok)]">`
  - Detail: Contrast 4.33:1 (`#1f8a5b` on `#ffffff`), expected ≥ 4.5:1.
  - File guess: `web/src/dd-theme.css` (`--color-ok`), `web/src/features/vision/RulesPage.tsx`

#### `/dev/ui` (Motion Showcase & Component Gallery)
- **[SERIOUS] `color-contrast`** (WCAG 1.4.3 AA) — 3 nodes (`1440-light`, `1440-dark`, `390-light`), 13 nodes (`390-dark`)
  - Elements:
    1. `DataGrid` mobile selected-row cell labels (`<span data-cell-label="true" class="... text-ink-46 ...">` on `bg-[var(--color-row-selected)]`, 11 nodes in `390-dark`) — `web/src/shared/ui/DataGrid.tsx`, `web/src/dd-theme.css`
    2. Disabled `Switch` `<label>` (`text-ink-4` `#9aa4b1` on `#ffffff` = 2.52:1) — `web/src/ui/FormFields.tsx`
    3. `StatTile` warning limit badge (`text-warn-ink` `#b26a00` on `#ffffff` = 4.23:1) — `web/src/viz/StatTile.tsx`
    4. `Panel` refetch state content (`text-ink-2` inside faded refetch container) — `web/src/viz/Panel.tsx`
- **[SERIOUS] `scrollable-region-focusable`** (WCAG 2.1.1 A) — 1 node (`1440-light`, `1440-dark`, `390-light`, `390-dark`)
  - Element: `<div class="overflow-auto h-24 rounded border border-line" style="overscroll-behavior-y: contain;">`
  - Detail: Scrollable `ElasticScroll` region is not keyboard focusable (`tabIndex={0}` missing).
  - File guess: `web/src/shared/motion/ElasticScroll.tsx`
- **[MODERATE] `landmark-unique`** (best-practice) — 2 nodes (`1440-light`, `1440-dark`, `390-light`, `390-dark`)
  - Elements: Duplicate `<section aria-label="Level">` (`Readout`) and `<section aria-label="I/O · Batching PLC">` (`IoPanel`).
  - File guess: `web/src/features/devui/KitGallery.tsx` (lines 154–164, 235–251)
- **[MINOR] `empty-table-header`** (best-practice) — 3 nodes (`1440-light`, `1440-dark`)
  - Element: `<th scope="colgroup" colspan="3" ...></th>` (ungrouped column group spacer cells).
  - File guess: `web/src/shared/ui/DataGrid.tsx`

#### `/alarms`
- **[MODERATE] `heading-order`** (best-practice) — 1 node (`1440-light`, `1440-dark`, `390-light`, `390-dark`)
  - Element: `<h3>No active alarms</h3>` directly under `<h1>Alarms</h1>` (skips `<h2>`).
  - File guess: `web/src/shared/ui/Feedback.tsx` (`EmptyState`)

#### `/alarms/1`
- **[MODERATE] `page-has-heading-one`** (best-practice) — 1 node (`1440-light`, `1440-dark`, `390-light`, `390-dark`)
  - Element: `<html>` (no `<h1>` rendered when alarm ID is not found / empty).
  - File guess: `web/src/features/alarms/AlarmDetailPage.tsx`

#### `/query`
- **[MODERATE] `heading-order`** (best-practice) — 1 node (`1440-light`, `1440-dark`, `390-light`, `390-dark`)
  - Element: `<h3>Choose a signal</h3>` directly under `<h1>Query</h1>` (skips `<h2>`).
  - File guess: `web/src/shared/ui/Feedback.tsx` (`EmptyState`) / `web/src/features/query/QueryPage.tsx`

#### `/vision/events`
- **[MODERATE] `landmark-unique`** (best-practice) — 1 node (`1440-light`, `1440-dark`)
  - Element: `details > aside` (`<aside class="min-w-0 text-ink ">` without unique `aria-label`).
  - File guess: `web/src/features/vision/EventsPage.tsx`, `web/src/shared/ui/Facets.tsx`
- **[MINOR] `empty-table-header`** (best-practice) — 2 nodes (`1440-light`, `1440-dark`, `390-light`, `390-dark`)
  - Elements: `<th class="w-8 px-2 py-2" aria-label="select"></th>` and `<th class="px-2 py-2 font-medium"></th>` (no visible/sr-only text).
  - File guess: `web/src/features/vision/EventsPage.tsx`

#### `/connect/sources` (prompt: `/datasources`)
- **[MINOR] `empty-table-header`** (best-practice) — 1 node (`1440-light`, `1440-dark`, `390-light`, `390-dark`)
  - Element: `<th scope="col" class="h-8 px-3 ..."></th>` (actions column header).
  - File guess: `web/src/features/datasources/DataSourcesPage.tsx`

### Clean Routes (0 Violations in All 4 Modes)
`/overview`, `/events`, `/trends`, `/metrics`, `/dashboards`, `/admin/users`, `/admin/keys`, `/downtimes`, `/decisions`.

---

## Keyboard Interaction Test Results

| Component | Route / Context | Result | Evidence |
| --- | --- | --- | --- |
| **`HoldToConfirm`** | `/dev/ui` (1440) | **PASS** | Focused `"Hold to stop line"`. Short `Space` (300 ms) cancelled cleanly (`Confirmed: 0 times`). Sustained `Space` (1450 ms) confirmed (`Confirmed: 1 times`). Mid-hold live region (`role="status" aria-live="polite"`) announced `"Holding 25%"`. |
| **`SwipeAction` fallback** | `/dev/ui` (1440) | **PASS** | Visible `"Archive"` fallback button is keyboard focusable (`tabIndex=0`, not `aria-hidden`); pressing `Enter` fired `onAction` (`Confirmed: -1 times`). Hidden swipe-revealed button is properly excluded (`tabIndex=-1`, `aria-hidden="true"`). |
| **`SelectionToolbar`** | `/dev/ui` (1440) | **PASS** | With 2 rows selected, `role="toolbar"` has `aria-hidden="false"` and `inert=false`; focused `"Clear"` and pressed `Enter` → count dropped to 0, toolbar switched to `aria-hidden="true"` and `inert=true`. |
| **`FacetSidebar`** | `/alarms` (`main aside`, 1440) | **PASS** | Search `<input type="search">` accepted keyboard typing (`"crit"`). Group header button toggled `aria-expanded` (`"true"` → `"false"` → `"true"`) via `Enter`. Facet checkbox toggled via `Space` and Clear button appeared/focused cleanly. |
| **Desktop `Drawer`** | `/dev/ui` (`<Drawer>`, 1440) | **PASS** | `Enter` on `"Open drawer"` opened `<dialog open>` and moved focus to Close button inside dialog. `Escape` closed dialog and returned `document.activeElement` to `"Open drawer"`. *(Note: Shell alarm drawer pill was not rendered because mock API starts with 0 active alarms.)* |
| **Mobile `nav-drawer`** | `/overview` (390) | **PASS** | `Enter` on `button[aria-controls="nav-drawer"]` opened `#nav-drawer` (`inert=false`) and moved focus to `#nav-drawer`. `Escape` closed drawer (`inert=true`) and returned focus to the opener button. |
