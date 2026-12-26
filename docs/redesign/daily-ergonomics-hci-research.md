# Vissointan — 8-Hour Daily Shift Ergonomics & HCI Research Audit

**Standards & Primary Sources:**
- **ANSI/ISA-101** (*Human Machine Interfaces for Process Automation Systems*) & *The High-Performance HMI Handbook* (Hollifield et al.)
- **EEMUA Publication 201** (*Process plant control desks utilizing human-computer interfaces*)
- **ASM Consortium Guidelines** (*Effective Operator Display Design*)
- **ISO 11064** (*Ergonomic design of control centres*)
- **Nielsen's 10 Usability Heuristics**, **Cowan's Working Memory Limit (≤ 4 chunks)**, **Fitts's Law (≥ 44px targets)**, and **Emil Kowalski's Frequency-Based Motion Rule (`0ms` for 100+/day actions)**.

---

## 1. Key Scientific Findings for 8-to-12-Hour Daily Use

1. **Low-Glare Soft Neutral Gray Beats Both Pitch Black & Pure `#ffffff` White (ISA-101 / ISO 11064)**:
   - Pitch black acts like a mirror under overhead control-room fluorescent lights, causing reflection glare.
   - Pure 100% `#ffffff` across large monitor walls causes **ocular glare and retinal fatigue** over an 8-hour shift.
   - **Optimal World 1 Daily Shift Palette:** Soft neutral studio gray canvas **`#e9ecf0`** (~92% luminance) + muted matte off-white cards **`#f8f9fb`** (~97% luminance) + quiet `1px #d6dae2` hairlines. Zero dark mode, zero neon borders, zero eye burn.
2. **Moving Analog Indicators (MAI) Cut Cognitive Load Dramatically (ASM Consortium / EEMUA 201)**:
   - Reading 20 raw digital numbers (`94.7 A`, `72.8 °C`, `3.8 mm/s`) forces mental arithmetic on every glance.
   - Pairing every critical value with a compact **Moving Analog Indicator** (gray normal band `[LO..HI]` + moving tick pointer + warning/trip zone ticks) lets operators spot abnormal drift in **~0.3 seconds** via pattern recognition.
3. **Zero-Squint Typography Floor (ISO 11064)**:
   - Seated control-room distance requires character height ≥ `3 mm` (`0.005 × viewing distance`) — in web UI this means **≥ 12px minimum for labels/tables**, **13–14px body/action text**, and **22–32px primary PVs**. Never `9px–10px` on daily working screens.
4. **Progressive Disclosure & Working Memory (≤ 4 Chunks — Cowan 2001)**:
   - ISA-101 Level 1 (Overview) → Level 2 (Unit/3D Twin) → Level 3 (Detail/Trends) → Level 4 (Diagnostics/FFT).
   - Provide a **1-click `Abnormal Only` filter** (`2 abnormal / 87 total`) so operators don't scan 85 healthy green tags during a busy shift.
5. **Recognition Over Recall + Single-Key Accelerators (Nielsen #6 & #7 + Personas `Alex` & `Jordan`)**:
   - Icon-only sidebars force new operators (`Jordan`) to guess and hover. Use a **labeled collapsible navigation rail** with `44px` row heights AND visible **1-key shortcuts** (`1–6` views, `A` acknowledge, `Space` pause live stream, `/` search, `H` shift handover) with `0ms` animation (`emil-design-eng`).

---

## 2. Brutal Critique of v8 → Verified Fixes in v9

| Dimension / Heuristic | v8 Score (0–4) | Concrete Daily-Use Failure in v8 | v9 Verified Ergonomic Fix |
|---|---:|---|---|
| **Eye Comfort (8h Shift)** | 2.5 | Pure `#ffffff` cards on `#f5f5f7` were slightly harsh for 8-hour continuous viewing. | Softened Console surfaces to **ISA-101 Soft-Glare World 1** (`#e9ecf0` canvas / `#f8f9fb` matte cards); kept `#ffffff` on short-visit Landing. |
| **Pattern Recognition (ASM)** | 2.0 | Raw digital values required mental comparison against `HI/HIHI` thresholds. | Added **Moving Analog Indicators (MAI)** with normal operating band & live pointer tick on every shift watch item. |
| **Typography Floor (ISO 11064)** | 2.0 | Several engineering sub-labels dropped to `9px–10px`. | Enforced **≥ 12px floor** on Page 10 Daily Shift Console (`12px` labels, `13–14px` prose/actions, `24–32px` KPIs). |
| **Recognition vs Recall (#6)** | 2.5 | 56px icon-only left dock hid navigation labels from new operators (`Jordan`). | Built **168px labeled navigation rail** (`44px` hit rows + `1–6` shortcut badges) on Page 10B. |
| **Efficiency & Flow (#7 / `Alex`)** | 3.0 | Needed 2–3 clicks to isolate abnormal equipment or pause live charts. | Added **1-click `Abnormal Only (2)` toggle**, **Pinned Shift Watchlist**, **Single-key shortcut bar (`A / Space / / / H`)**, and inline **Shift Handover Scratchpad**. |
| **Cognitive Load (Cowan ≤4)** | 2.5 | Up to 9–11 blocks competed at equal visual weight on dense screens. | Restructured Page 10B into **3 calm visual zones**: (1) Abnormal Focus Strip (top), (2) Moving Analog Watchlist + 3D Twin (middle), (3) Inline Shift Handover & Quick Controls (bottom). |
