# Console Web v4 — Targeted Operator UX/UI Improvements

Surgical improvements preserving the v4 Console design language (ISA-101 / ISA-18.2, semantic tokens only, 100% EN/TH parity).

## 1. Shell — Connection Recovery, Touch Targets & Focus (`web/src/app/Shell.tsx`)
- **Laws / Rules:** Shneiderman Rule 5 (Simple Error Handling), Rule 7 (Internal Locus of Control), Fitts's Law, Jakob's Law.
- **Operator problem:** When the live feed disconnected (`ws === 'closed'`), `LinkStrip` offered no one-click reconnect; the `?` shortcut modal had no close button; the mobile drawer close button was `28×28 px` (below 44 px touch target); and `AlarmSummaryChip` / `AlarmBanner` lacked high-contrast keyboard focus rings.
- **Fix:** Added a `Retry` (`reconnectWS()`) action to `LinkStrip` for `closed` as well as `forbidden`, added a visible close button to `ShortcutOverlay`, enlarged the mobile drawer close button to `44×44 px` (`h-11 w-11`) and mobile `AlarmBanner` to `min-h-11`, and added `:focus-visible` outlines on dark/danger chrome.

## 2. Alarms — Fast Bulk Triage, Mobile Select & Omnibar Clear (`web/src/features/alarms/AlarmsPage.tsx`, `AlarmRow.tsx`, `i18n.ts`)
- **Laws / Rules:** Fitts's Law, Von Restorff Effect, Hick's Law, Shneiderman Rule 3 (Informative Feedback) & Rule 6 (Easy Reversal).
- **Operator problem:** On mobile during an alarm flood, there was no bulk "select all unacknowledged" action in the sticky bar, card checkboxes were `16×16 px` without tap padding, and mobile bucket headers could not collapse. The omnibar lacked a clear button, and the bulk Acknowledge CTA blended into neutral controls.
- **Fix:** Added one-click `Select unacked (N)` (`alx.selectUnacked` EN/TH) to the sticky bulk bar, elevated active `Acknowledge N` to primary blue weight, added an omnibar clear (`×`) button, expanded `AlarmCard` checkboxes to `44×44 px` touch wrappers, and made mobile bucket headers collapsible `min-h-11` buttons.

## 3. Consistent Keyboard Tab Navigation (`web/src/features/alarms/AlarmsPage.tsx`, `web/src/features/line/LinePage.tsx`)
- **Laws / Rules:** Shneiderman Rule 1 (Consistency) & Rule 2 (Universal Usability), Jakob's Law (WAI-ARIA APG Tabs).
- **Operator problem:** `ConsoleKit` tabs (`BottomDock`, `IoPanel`) supported arrow/Home/End navigation via `tabNext`, but the Alarms state tabs and Line lower tabs did not.
- **Fix:** Wired existing `tabNext` + roving `tabIndex` onto both tablists with zero new abstractions.

## 4. Line Console — Abnormal-State Visibility & Input Tolerance (`web/src/features/line/LinePage.tsx`, `Inspector.tsx`, `i18n.ts`)
- **Laws / Rules:** Selective Attention, Von Restorff Effect, Postel's Law, Shneiderman Rule 3 & Rule 5.
- **Operator problem:** The Line toolbar `Alarms` button gave no hint when unacknowledged line alarms existed; equipment open alarms sat at the bottom of `Inspector` below the fold; filtering equipment showed no `shown/total` count; and the setpoint field rejected comma decimals and omitted `aria-describedby`.
- **Fix:** Appended unacknowledged line alarm count to the toolbar `Alarms` button, added an above-the-fold clickable `▲ N` alarm jump pill in `Inspector`'s header, added filtered count (`d2.equipmentFiltered` EN/TH) + `max-md:h-10` filter input, accepted `,` as decimal separator, and linked setpoint `aria-describedby` to hint/error text.

## 5. Overview — Immediate Boot-Retry Feedback (`web/src/features/overview/OverviewPage.tsx`)
- **Laws / Rules:** Doherty Threshold, Shneiderman Rule 3 (Informative Feedback).
- **Operator problem:** Clicking `Retry` on a failed initial boot fired background requests with zero visual feedback.
- **Fix:** Tracked `retrying` state across `Promise.allSettled` so retry immediately shows `PageSkeleton` until fetches settle.
