# Datadog-style UI patterns for the console (patterns only, no branding)

Method: WebFetch of public docs pages (text only; screenshots not viewable, so layout and density details marked [general] come from widely documented Datadog behaviour and common explorer UX, not from a fetched page). No login, no personal data sent.
Sources: LOG = https://docs.datadoghq.com/logs/explorer/ , FAC = https://docs.datadoghq.com/logs/explorer/facets/ , MON = https://docs.datadoghq.com/monitors/manage/ , DASH = https://docs.datadoghq.com/dashboards/ , WID = https://docs.datadoghq.com/dashboards/widgets/ , NB = https://docs.datadoghq.com/notebooks/

Our pages: overview, line, alarms, incidents, trends, query, metrics, tags, explore, dashboards, vision, cameras, admin, platform, plant, material, onboarding. Use our existing tokens (light grey ground, white panels, dark rail/topbar).

## Priority order
1 Explorer shell (P1+P2+P3)  2 Alarm status list (P5)  3 Dashboard grid (P6)  4 Table density (P7)  5 Saved views (P8)  6 Status color (P10)  7 Empty states (P9)  8 Notebook investigation (P12)  then shortcuts (P11).

---
## P1. Global time picker + query bar (one control strip)
- Look: one full-width strip under the topbar, ~40-44px tall, 8px gaps. Left: query input (flex-1, mono font, token chips, autocomplete). Right: time-range button (relative label such as "Past 1 hour", opens popover with presets + custom absolute range + "now" toggle), refresh/live toggle, optional "Save view" button.
- Behaviour: query and time live in the URL; every widget/list on the page reads the same range. Drag-select on a chart narrows the range (zoom), back button restores. Refresh cadence tied to range (DASH: 5 min range refreshes every 10 s, 1 week every hour).
- Why: one source of truth for scope; shareable links; no per-widget pickers fighting each other.
- Use on: explore, trends, query, metrics, alarms, incidents, vision, cameras, line, plant, dashboards. Source: LOG, DASH, NB (graphs follow the global time picker; per-graph unlink is allowed).
- Notebook nuance (NB): changing time updates the URL but not the saved object until "Set default time" is pressed. Copy this for dashboards/investigations.

## P2. Facet sidebar with counts
- Look [general]: left column 240-280px, collapsible, grouped sections (collapsible headers), each facet shows top ~5 values as checkbox rows with right-aligned count in muted tabular numerals, "show more" link, mini search box at top filtering facet names (FAC: matches display name and field name).
- Behaviour (FAC): clicking a value toggles the search on that value; checkboxes add or remove values from the included set; measures (numbers) use a min/max slider that creates a range filter. Counts reflect the CURRENT query scope, so they update as filters change. Facet groups only organise display.
- Why: filter without learning query syntax, and counts teach the data distribution.
- Use on: alarms (severity, area, state, ack), incidents (status, owner), tags, explore, vision/cameras (site, state, class), material, admin lists. Source: FAC, MON.
- Rule for us: facet selection and query bar are two views of one query; editing either updates the other and the URL.

## P3. Explorer list + side-panel drawer
- Look [general]: list/table fills center; clicking a row opens a right-side panel (~420-560px, resizable) over the list without navigation; list stays scrollable and the selected row stays highlighted. Panel has header (title, status chip, copy-link, close, prev/next arrows), tabs (Overview, Related, Raw), key/value attribute grid where each value has a hover menu "filter by / exclude / copy".
- Why: triage many items quickly without losing list position.
- Behaviour to copy: Esc closes; Up/Down moves selection while panel open; panel state in URL (`?item=`).
- Use on: alarms, incidents, explore, tags, vision events, cameras, material, admin (users/devices). Source: LOG (list + detail), MON (click name opens status page).
- Mobile (390): panel becomes a full-height bottom sheet.

## P4. Visualization switcher on same query
- Look: segmented control right of query bar (List | Timeseries | Table/Top list) so one query renders several ways. Group-by and aggregate pickers sit in a row below the bar (LOG: list, timeseries, group fields/patterns/transactions).
- Use on: explore, query, trends, metrics. Source: LOG.

## P5. Alarm/monitor status list with grouped states
- Look (MON): checkbox column, status column with header select-all, name, muted info, tags; column-visibility dropdown. Rows grouped or sorted by status (Alert, Warn, No data, OK) with a count chip per group heading; groups collapsible; triggered view shows ONE ROW PER FAILING GROUP/SOURCE rather than per rule.
- Row actions appear on hover at far right (edit, clone, mute, delete); bulk bar appears above results when rows are checked (mute, unmute, resolve, delete, edit tags). MON.
- Why: operators scan worst state first; per-source rows prevent hiding 14 failing hosts behind one rule.
- Use on: alarms (primary), incidents, line (per-machine state), platform (service health), cameras. Pairs with our SelectionToolbar/SelectionStack primitives; destructive bulk actions keep Confirm.
- Top of list: summary strip of counts by state (clickable, they set the facet).

## P6. Dashboard widget grid + widget header controls
- Look (DASH): 12-column grid, widgets snap to grid squares; also free layout for screens. Tabs bar at top for sections (WID). Template-variable bar (dropdowns such as site/line) under the title filters all widgets. Edit mode toggled by a button; add widget via "Add widget" picker; widgets drag and resize.
- Widget card [general]: white panel, 1px border, 8px radius; header ~28-32px: title left (truncating), on hover show right icons (expand/fullscreen, menu with "view related", "export", "move to tab" (WID), "edit"); body is chart with axis and unit; footer legend optional. Header controls hidden until hover/focus to keep density, but always reachable by keyboard.
- Cross-widget crosshair sync: hovering one time chart shows a vertical guide and values on all charts.
- Use on: dashboards (primary), overview, line, plant, trends, platform. Source: DASH, WID.

## P7. Table density and column conventions
- Look [general]: row height 28-32px (compact toggle 24px / comfortable 40px), 12-13px text, 8-12px cell padding, zebra off, 1px row separators only. Sticky header and first column. Header click sorts, drag edge resizes, column menu offers hide/show (MON: visibility dropdown).
- Conventions: status = first column as dot + label; name = text, bold-ish, link; numeric = right-aligned tabular-nums with units in header; timestamps = relative ("4m ago") with absolute on hover; tags = small chips, max 2 visible plus "+N"; row actions = last column, hover-revealed.
- Use on: every list page (alarms, incidents, tags, explore, admin, material, cameras, vision).

## P8. Saved views
- Look: "Views" dropdown near the query bar listing personal and shared views, star to pin as default, "Save view as" captures query + time range + columns + facet state + visualization. A modified-view dot appears when state diverges, with "Update view" / "Reset".
- Why: operators return to the same triage context in one click. LOG ("start from scratch, from a Saved View, or from a notification/dashboard widget").
- Use on: alarms, incidents, explore, query, trends, vision. Store in URL schema first, backend later.

## P9. Empty and zero states
- Pattern [general]: three kinds, each distinct. (a) Nothing yet: icon, one-line what-this-is, primary action ("Add data source"), link to docs. (b) Filters hide everything: "No results for current filters" + the active filter chips + "Clear filters" and "Expand time range to 24h" actions. (c) Good news zero (no active alarms): calm positive message, last-incident timestamp, no big illustration.
- Keep within list bounds, same height as table so layout does not jump (pairs with SkeletonSwap/EmptyStateSwap).
- Use on: every list; onboarding uses (a) heavily; alarms uses (c).

## P10. Status color usage
- Rules [general]: fixed semantic set, never reused for decoration: red = alert/critical, amber/orange = warn, grey = no data/unknown/muted, green = OK, blue = info/selected. Color is never alone: dot + text label + icon shape variant. Status shown as small dot (8px) in dense tables, filled chip in headers/drawers, left 3px border on cards for severity. Muted (silenced) items shown desaturated with a mute icon. MON groups states Alert/Warn/No Data/OK.
- Charts: series use a neutral categorical palette; red/amber reserved for thresholds and alarm bands (shaded region + dashed threshold line with label).
- Use on: all pages; ensure existing tokens carry the mapping and light-mode contrast >= 4.5:1.

## P11. Keyboard shortcuts (only generic ones; we could not fetch a Datadog shortcut page, it 404s)
- Suggested set: `/` focus query bar, `t` open time picker, `[` and `]` shift time window back/forward, `Esc` close drawer/popover, `j`/`k` or arrows move row selection, `Enter` open drawer, `x` toggle row check, `?` shortcut cheat-sheet dialog, `g` then letter to jump pages. Show hints in tooltips and a cheat sheet. Ignore when focus is in an input. Destructive actions never get a single-key shortcut.
- Use on: explorer pages, alarms, incidents, dashboards.

## P12. Notebook-style investigation
- Look (NB): a document of text blocks and live graph blocks. `/` on a blank line inserts a block (graph, header, list, table, callout, code). Graphs inline, resizable XS-XL, follow the global time picker, can unlink to own range, fixed-range graphs snapshot so evidence survives retention. Auto table of contents from headers. Smart chips: @mention, $variable, date. Comments threaded on blocks. Version history preview/restore. Share permissions. Export PDF. Type tags (Postmortem, Investigation).
- Why: incident timeline, evidence and conclusion live together.
- Use on: incidents (investigation tab), trends/query ("save to notebook" from any chart), line (shift report). Smallest version for us: ordered list of cells (text | saved chart with frozen range), add from chart menu "Add to incident".

## P13. Anomaly/insight strip (Watchdog-like)
- Look [general]: slim banner above a list: "3 unusual items in this view" with chips that apply a filter. LOG mentions insights surfacing anomalous logs and outliers within the search context.
- Use on: overview, alarms, trends, line. Only if backend provides detections; else skip.

## P14. Service/asset map and catalog
- Look [general]: catalog = table of entities with health dot, owner, last change; map = node graph, nodes colored by health, edges with rate labels, click node opens the drawer (P3).
- Use on: plant (equipment map), platform (services), line (stations flow). Source: general; page not fetched.

---
## Page mapping summary
| Page | Patterns |
|---|---|
| overview | P6 grid, P13, P10 |
| line | P6, P5, P14, P12 |
| alarms | P1, P2, P3, P5, P7, P8, P9c, P10, P11 |
| incidents | P1, P2, P3, P5, P12, P8 |
| trends / query / metrics | P1, P4, P6, P8, P12 |
| tags / explore | P1, P2, P3, P4, P7 |
| dashboards | P1, P6, P8, template-variable bar |
| vision / cameras | P2, P3, P7, P14 |
| admin / platform / plant / material | P7, P3, P2, P14 |
| onboarding | P9a, stepper |

## Do NOT copy
- Datadog logo, wordmark, product names (Watchdog, Monitors, Log Explorer, Notebooks, Service Catalog) and their wording/microcopy; use our own terms (alarms, incidents, explore).
- The purple brand color and any gradients; keep our tokens in web/src/dd-theme.css.
- Their icon set and the dog mark; use lucide-react icon plus text label.
- Their illustrations, screenshots, exact layout pixel-for-pixel, and docs text.
- Query syntax copy (`@attr:value`, `group_status`); design our own grammar or reuse ours.
- Public-dashboard 30 s forced refresh and APM/RUM/log-specific widgets; irrelevant to SCADA.
- Auto-moving data without user control: SCADA operators need a pause/freeze; do not copy Datadog behaviour where live refresh reshuffles rows under the cursor.

## Safety notes for SCADA
- Bulk mute/resolve/delete and any PLC write keep the existing Confirm dialog; hold-to-confirm is an extra step only.
- Drawer actions on equipment must show the target asset name in the confirm text.
