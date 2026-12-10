# แผน Console v6: ดีไซน์แบบ engineering console

สถานะ ณ 2026-11-11: F00 ถึง F21 ทำเสร็จและ merge เข้า `integration/product-v1` แล้ว แต่ `ui-v4` ยังอยู่ที่ F09 และ `fix/T-findings` มีงานแก้ 5 commit ที่ยังไม่ได้รวม แผนนี้ปิดงานค้างก่อน แล้วปรับหน้าตา console ทั้งหมดตามรูปอ้างอิงที่เจ้าของเลือก (โปรแกรมควบคุมหุ่นยนต์ ACME Robot Control V170 บนจอ LG)

- คนสั่งงาน: PM ตาม [docs/console-v6-pm.md](console-v6-pm.md)
- คนลงมือ: opencode โมเดล `opencode-go/deepseek-v4.1-flash` เท่านั้น เขียนโค้ด เขียนเทสต์ แตก branch และ commit เอง
- ทุก agent โหลดสกิล `ponytail` (full) ก่อนเริ่ม และจะได้โหลดอยู่แล้วจาก `~/.config/opencode/AGENTS.md`
- ledger อยู่ที่ `.superpowers/sdd/console-v6/progress.md` และสคริปต์รันอยู่ที่ `.superpowers/sdd/console-v6/run.sh`

## 1. ดีไซน์ที่ได้จากรูปอ้างอิง

ไฟล์ดีไซน์ต้นแบบ (FigCraft 0.17.0): [design/figcraft/console-v6.figcraft](../design/figcraft/console-v6.figcraft) ภาพที่ export ไว้คือ [line-control-1440.png](../design/figcraft/line-control-1440.png) และ [components.png](../design/figcraft/components.png) D1 และ D2 ต้องทำให้ตรงกับไฟล์นี้ เปิดดูหรือแก้ได้ผ่าน MCP `figcraft-app` (เปิดแอปด้วย `figcraft.exe --control 7979`) หรือ `figcraft` แบบไม่มีหน้าต่าง โดยทั้งสองตัวลงทะเบียนไว้ใน `.mcp.json` แล้ว

ใช้ token และโทนเดิมใน `web/src/dd-theme.css` ต่อไป (พื้นเทา แผงขาว rail สีเข้ม และสี accent `--color-blue` สีเดียว) สิ่งที่เปลี่ยนคือความหนาแน่นและโครงหน้าแบบโปรแกรมวิศวกรรม ไม่เปลี่ยนตัวตนของแบรนด์

### 1.1 โครงหน้า (ทุกหน้าที่ใช้ทำงาน)

```text
┌ ชื่อหน้า ───────────────────────────────────────────────────────┐
│ ⓘ แถบข้อมูลสีฟ้า: ขอบเขตของหน้า และคำเตือนด้านความปลอดภัย          │
├ Toolbar: [ไอคอน/ป้าย]…  │  [ไอคอน/ป้าย]…  │  [Refresh]   [สถานะเชื่อมต่อ]│
├──────────────┬──────────────────────────────────────────────────┤
│ Inspector    │ [Equipment (7)]  ตารางหลัก หัวคอลัมน์แบบกลุ่ม         │
│ ┌ Readout ┐  │  # │ ชื่อ │ ค่าสด: หน่วย │ raw │ ขีดจำกัด: LO HI │ สถานะ │
│ │ -20.01 mm│  │  แถวที่เลือกเป็นสีเหลืองอ่อน ตัวเลขชิดขวาใช้ฟอนต์ mono     │
│ └─────────┘  ├──────────────────────────────────────────────────┤
│ ปุ่มการทำงาน  │ [แท็บล่าง] Commands │ Message log                    │
│ การตั้งค่า     │  แถวแบบ program พร้อม chip ประเภทคำสั่งและช่องตรวจ ✓   │
├──────────────┴──────────────────────────────────────────────────┤
│ Dock ล่าง: Log │ Events   ระดับ log: Info ▾                        │
└─────────────────────────────────────────────────────────────────┘
```

### 1.2 ส่วนประกอบที่ต้องมี

| ส่วนประกอบ | ลักษณะจากรูป | กติกา |
|---|---|---|
| `Toolbar`, `ToolGroup`, `ToolButton` | ไอคอนอยู่เหนือป้าย 11 ถึง 12px กว้างราว 56px และมีเส้นคั่นระหว่างกลุ่ม | ป้ายต้องอ่านได้ ปุ่มที่กดไม่ได้เป็นสีเทาและมี tooltip บอกเหตุผล ไอคอนใช้ Lucide |
| `SectionTag` | ป้ายพื้นสี accent ตัวขาว เช่น "Axes (7)", "Selected Axis" | ใช้เป็นหัวแผงแทนหัวข้อใหญ่ |
| `Readout` | แผงสีเข้ม ตัวเลขใหญ่ฟอนต์ mono มีหน่วย ค่ารอง 3 ช่อง และแถบช่วงค่าพร้อมขีดจำกัด | แสดงคุณภาพข้อมูลและเวลาล่าสุด ถ้าข้อมูลเก่าให้ใช้สถานะ "ไม่เป็นปัจจุบัน" |
| `DataGrid` (ขยายของเดิม) | หัวคอลัมน์สองชั้นแบบกลุ่ม แถวสูง 28px ตัวเลข mono ชิดขวาพร้อมหน่วย ช่องแก้ค่าในแถว และหัวตารางติดบน | แถวที่เลือกใช้ `--color-row-selected` ห้ามใช้แถบสีตามสถานะทั้งแถว |
| `CommandChip` | chip สีตามประเภทคำสั่ง เช่น HOME, MOVE, SET OUT, WAIT, END | สีบอกประเภท ไม่ได้บอกสถานะ และต้องมีข้อความเสมอ |
| `RunBar` | ปุ่ม Run, Step, Pause, Stop และบรรทัดสถานะ เช่น "RUNNING · LINE 1 …" | ใช้กับคิวคำสั่งของ F05 เท่านั้น ทุกคำสั่งยังต้องผ่าน confirm, เหตุผล และ audit |
| `IoPanel`, `IoDot` | แท็บ DI/DO และหลอดสถานะ | เปิดเป็นจุดทึบ ปิดเป็นวงกลม และมีข้อความกำกับ ห้ามใช้สีอย่างเดียว |
| `InfoBanner` | แถบข้อมูลสีฟ้าใต้ชื่อหน้า | ใช้บอกขอบเขตและข้อจำกัดด้านความปลอดภัย |
| `BottomDock` | แท็บ Log/Terminal ด้านล่าง ยุบและปรับความสูงได้ | ในแอปนี้คือ Log และ Events ไม่มี terminal |
| `ConnPill` | สถานะการเชื่อมต่อแบบย่อข้างปุ่มใหญ่ด้านขวา | บอกทั้งสถานะและเวลาที่ได้รับข้อมูลล่าสุด |

### 1.3 token ใหม่ (เพิ่มใน `dd-theme.css` และห้ามเปลี่ยนชื่อ token เดิม)

- `--color-readout`, `--color-readout-ink`, `--color-readout-dim`: แผง readout สีเข้ม คู่ตัวอักษรต้องมี contrast อย่างน้อย 7:1
- `--color-row-selected`: เหลืองอ่อนแบบในรูป ตัวอักษร `--color-ink` บนพื้นนี้ต้องได้อย่างน้อย 4.5:1
- `--color-cmd-home`, `-move`, `-set`, `-wait`, `-loop`, `-end`, `-other`: สีประเภทคำสั่ง ข้อความบน chip ต้องได้อย่างน้อย 4.5:1
- `--row-h-compact: 28px`, `--row-h: 32px`, `--tool-btn-w: 56px`
- `--font-mono`: ใช้ฟอนต์ mono ที่โหลดอยู่แล้ว ห้ามเพิ่ม dependency

### 1.4 สิ่งที่ตั้งใจไม่ทำตามรูป

| สิ่งในรูป | การตัดสิน | เหตุผล |
|---|---|---|
| ปุ่มแดงใหญ่ "STOP ALL" | ไม่ทำ | ระบบนี้ไม่มีคำสั่งหยุดทั้งโรงงาน และไม่ใช่ระบบ safety แต่จะใช้แถบข้อมูลแบบเดียวกับในรูปเพื่อบอกว่า interlock ต้องอยู่ที่ PLC |
| pill เขียว "SERVO ON" | ใช้ pill สีกลางแทน | กติกา ISA-101 ใน `web/src/shared/ui/README.md` ให้ใช้สีเฉพาะสถานะผิดปกติ และสถานะเดินเครื่องห้ามเป็นสีเขียว |
| แท็บ Workspace ด้านบน | ไม่ทำ | เป็นส่วนของโปรแกรม Kvaser ไม่ใช่ของหน้าควบคุม |
| ปุ่ม Jog แบบกดค้าง | ไม่ทำ | แอปนี้สั่งงานผ่านคิวคำสั่งที่ตรวจสอบได้เท่านั้น |

### 1.5 กติกาที่ยังใช้เหมือนเดิม

- กติกาข้อ 1 และ 6 ถึง 8 ใน `web/src/shared/ui/README.md`, ห้ามใช้ hex ในโค้ด (`scripts/check-hex.mjs`) และข้อความต้องมีทั้ง EN และ TH (`scripts/check-i18n.mjs`)
- ไอคอนสถานะใช้ Lucide พร้อมข้อความเสมอ ห้ามใช้สัญลักษณ์ ▲◆○
- กราฟคงรายละเอียดจริงไว้ ได้แก่ แถบ min ถึง max, หน่วย, ขีดจำกัด, ค่าเมื่อ hover และการซูม
- ภาษาไทยใช้ฟอนต์ Anuphan ขนาดไม่ต่ำกว่า 14px ยกเว้น chip ความสูงคงที่ที่ตัดสินไว้แล้ว
- ที่ความกว้าง 390px: inspector ย้ายไปไว้เหนือตาราง ตารางแสดงเป็นการ์ด และ toolbar เลื่อนแนวนอนได้
- Landing, หน้า status สาธารณะ และ Wall ไม่อยู่ในแผนนี้

## 2. กติกาการทำงาน

1. **หนึ่งงาน หนึ่ง opencode agent หนึ่ง worktree หนึ่ง branch** worktree อยู่ที่ `.claude/worktrees/<id>` และ branch ชื่อ `ui6/<id>-<ชื่อสั้น>` แตกจาก `integration/product-v1` ปลายล่าสุด
2. **แก้ได้เฉพาะไฟล์ในช่อง "เป็นเจ้าของ"** ถ้าต้องแตะไฟล์อื่นให้เขียนเหตุผลหนึ่งบรรทัดในรายงาน ส่วนไฟล์ส่วนกลาง (`App.tsx`, `nav.ts`, `lib/i18n.ts`, `package.json`, `bun.lock`, `main.py`, compose และ ci) ให้ PM เป็นคนแก้
3. **ไม่แตะ backend และ API** งานนี้เป็นงานหน้าจอล้วน ถ้าต้องมี endpoint ใหม่ให้หยุดและรายงาน
4. **TDD** ให้เห็นทั้ง RED และ GREEN ครอบคลุมการเลือกแถว, คีย์บอร์ด, สถานะว่าง/error/กำลังโหลด, ข้อมูลเก่า และสิทธิ์ (viewer ต้องกดสั่งไม่ได้)
5. **E2E หนึ่งไฟล์ต่องาน** ชื่อ `tests/e2e/e2e_<id>_<ชื่อ>.py` ตาม `.superpowers/sdd/product-gap-plan/e2e-convention.md` ใช้พอร์ตตามที่กำหนดในข้อ 4 แคปภาพที่ 1440x900 และ 390x844 ลงใน `.superpowers/sdd/console-v6/<id>-shots/` แล้วเปิดดูภาพเอง
6. **E2E เดิมของหน้าที่แก้ต้องผ่าน** เช่น `e2e_f05_commands.py`, `e2e_f06_alarms.py` และเทสต์ของ F08 ถึง F21
7. **Commit** ต้องดู `git status` และ `git diff --stat` ก่อนทุกครั้ง stage ไฟล์ทีละชื่อ ห้าม `git add -A` และ `git add .` ใช้รูปแบบ `feat(ui): <เรื่อง> (D2)` โดยหนึ่ง commit ทำเรื่องเดียวและเทสต์ของเรื่องนั้นผ่าน
8. **ก่อนส่งรีวิว** ให้ rebase บน `integration/product-v1` ล่าสุด แล้วรัน gate ในข้อ 3 และเก็บ output จริงไว้ในรายงาน `.superpowers/sdd/console-v6/<id>-report.md`
9. **ponytail**: เขียนโค้ดเท่าที่จำเป็น ขยาย component เดิมก่อนสร้างใหม่ แต่ห้ามลดเทสต์ รีวิว หรือ gate
10. **ห้าม** push, force push, merge เอง, ใช้ `--no-verify`, แก้เทสต์เดิมให้อ่อนลง, ใส่ hex, เพิ่ม dependency และลบ worktree ที่มี `web/node_modules` เป็น junction โดยไม่ `cmd /c rmdir` ก่อน

## 3. Gate ของทุกงาน

รันบน commit สุดท้ายหลัง rebase:

```bash
cd web && bun test && bun run lint && bun run build && cd ..
node scripts/check-hex.mjs && node scripts/check-i18n.mjs
.venv/Scripts/python.exe -I tests/e2e/e2e_<id>_<name>.py      # E2E ของงานนี้
.venv/Scripts/python.exe -I tests/e2e/<E2E เดิมของหน้าที่แตะ>.py
```

ผ่านเมื่อ: ทุกคำสั่งได้ exit 0, รีวิวอิสระไม่มี Critical และ Important, และ PM เปิดดูภาพแคปแล้ว ส่วน gate ตอน merge ให้รันชุดเดียวกันซ้ำบน merge commit แล้วเพิ่ม `make test-contract`

## 4. ลำดับงาน

| รอบ | งาน | ทำพร้อมกัน | พอร์ต E2E |
|---|---|---|---|
| 0 | P0 ปิดงานค้าง (PM ทำเอง) | ไม่ | - |
| 1 | D1 token และชุด component | คนเดียว | 5331 |
| ด่าน | เจ้าของดูภาพ D1 และ D2 ก่อนเริ่มรอบ 2 ที่เหลือ | - | - |
| 2 | D2, D3, D4, D5, D6, D7 | พร้อมกันได้ไม่เกิน 4 งาน merge ทีละงาน | D2 5332, D3 5333, D4 5334, D5 5335, D6 5336, D7 5337 |
| 3 | D8 Dock ล่างระดับแอป (ไฟล์ shell ส่วนกลาง) | คนเดียว | 5338 |
| 4 | D9 QA ทั้ง branch | คนเดียว | 5339 |

D2 เริ่มได้ทันทีหลัง D1 merge เพื่อเอาภาพไปให้เจ้าของดูที่ด่าน ส่วน D3 ถึง D7 รอให้เจ้าของตอบ OK ก่อน

## 5. งาน

### P0 ปิดงานค้าง

- **ทำโดย:** PM
- **งาน**
  - [ ] merge `fix/T-findings` เข้า `integration/product-v1` แบบ `--no-ff` แล้วรัน gate เต็ม (`make test-contract`, เทสต์ edge, web gate และ E2E ทั้งหมด)
  - [ ] ตรวจ migration chain ถึง `0073` ว่ามี head เดียว
  - [ ] merge `integration/product-v1` เข้า `ui-v4` แบบ `--no-ff` แล้วติด tag `wave-6`
  - [ ] push `integration/product-v1`, `ui-v4` และ tag แบบไม่ force (ตามนโยบายใน `docs/product-gap-plan.md`) แล้วรอให้ CI เป็นสีเขียว
  - [ ] ติด tag สำรอง `pre-console-v6` ไว้ก่อนเริ่ม D1
- **เสร็จเมื่อ:** CI ของ `ui-v4` เป็นสีเขียว และ progress.md มีบรรทัด `P0 DONE @ <sha>`

### D1 token และชุด component (L)

- **เป็นเจ้าของ:** `web/src/dd-theme.css`, `web/src/shared/ui/*`, `web/src/features/devui/`, `tests/e2e/e2e_d1_kit.py`
- **สกิล:** `ponytail`, `impeccable`, `uxui-law`, `design:design-system`, `design:accessibility-review`, `react-best-practices`, `test-driven-development`
- **งาน**
  - [ ] เพิ่ม token ตามข้อ 1.3 และเพิ่มคู่สีลงใน `check-hex.allow.txt` เฉพาะในไฟล์ theme
  - [ ] เขียน `Toolbar`/`ToolGroup`/`ToolButton`, `SectionTag`, `Readout`, `CommandChip`, `RunBar`, `IoPanel`/`IoDot`, `InfoBanner`, `BottomDock` และ `ConnPill` ตามข้อ 1.2
  - [ ] ขยาย DataGrid เดิมให้รองรับหัวคอลัมน์แบบกลุ่ม, แถว compact, เซลล์ตัวเลขพร้อมหน่วย, เซลล์แก้ค่าในแถว และแถวที่เลือก โดย API เดิมต้องไม่พัง
  - [ ] ใช้คีย์บอร์ดได้ทั้งหมด: ลูกศรเลื่อนแถว, Enter เปิด inspector, Esc ยกเลิกการแก้ค่า และ focus ring ต้องมองเห็น
  - [ ] หน้า gallery ใน `devui` แสดงทุก component ทุกสถานะ (ปกติ, เลือกอยู่, กดไม่ได้, ข้อมูลเก่า, error) ทั้ง EN และ TH
  - [ ] อัปเดต `web/src/shared/ui/README.md` ด้วยกติกาข้อ 1.2 ถึง 1.4
- **เสร็จเมื่อ:** gallery ที่ 1440 และ 390 ไม่มีข้อความล้น คู่สีผ่าน contrast ตามข้อ 1.3 และหน้าเดิมทุกหน้ายัง build ผ่าน

### D2 หน้าควบคุมไลน์ (L)

- **ต้องรอ:** D1
- **เป็นเจ้าของ:** `web/src/features/line/`, `web/src/features/commands/`, mock ของ endpoint สองกลุ่มนี้ใน `web/mock/`, `tests/e2e/e2e_d2_line.py`
- **สกิล:** `ponytail`, `impeccable`, `uxui-law`, `design:ux-copy`, `security-review`, `webapp-testing`
- **งาน**
  - [ ] จัดโครงตามข้อ 1.1: แถบข้อมูลว่าระบบนี้ไม่ใช่ safety, toolbar ที่ใช้ action ที่มีอยู่จริง, inspector พร้อม readout ของอุปกรณ์ที่เลือก และตารางอุปกรณ์/สัญญาณแบบหัวคอลัมน์กลุ่ม (ค่าสด, ขีดจำกัด, คำสั่งล่าสุด, สถานะ)
  - [ ] แท็บล่างมี Commands และ Message log โดย Commands แสดงคิวคำสั่งของ F05 เป็นแถวแบบ program พร้อม `CommandChip`, ช่องผลตรวจก่อนส่ง และสถานะตาม lifecycle เดิม
  - [ ] `RunBar` ใช้ได้เฉพาะกับคิวที่ F05 รองรับ ถ้า API ไม่มี step หรือ pause ห้ามแสดงปุ่มนั้น
  - [ ] ทุกคำสั่งยังต้องผ่าน `CommandSheet` เดิม (confirm, เหตุผล, audit, dry-run ของ AI) และ viewer ต้องกดสั่งไม่ได้
  - [ ] Mimic เดิมย้ายเข้าแท็บหรือแผง ห้ามลบทิ้ง
- **เสร็จเมื่อ:** สั่งงานหนึ่งคำสั่งได้ครบเส้นทางเดิมผ่านหน้าใหม่, `e2e_f05_commands.py` ผ่าน และไม่มี POST คำสั่งที่ไม่ได้ตั้งใจส่ง

### D3 สัญญาณ แหล่งข้อมูล และอุปกรณ์ (M)

- **ต้องรอ:** D1 และด่านเจ้าของ
- **เป็นเจ้าของ:** `web/src/features/tags/`, `web/src/features/datasources/`, `web/src/features/devices/`, `tests/e2e/e2e_d3_tags.py`
- **สกิล:** `ponytail`, `impeccable`, `uxui-law`, `webapp-testing`
- **งาน:** ใช้ตารางหัวคอลัมน์กลุ่ม (ค่าสด: หน่วย/raw, ขีดจำกัด, alarm rule, คุณภาพ) และ inspector พร้อม readout, เพิ่ม tag หลายตัวแบบแก้ในแถว และใช้ `IoPanel` กับสัญญาณ digital
- **เสร็จเมื่อ:** เส้นทางเพิ่ม tag และทดลองกฎของ F11 ยังผ่าน และที่ 390 ชื่อสัญญาณอ่านได้ครบ

### D4 Alarm และ My work (M)

- **ต้องรอ:** D1 และด่านเจ้าของ
- **เป็นเจ้าของ:** `web/src/features/alarms/`, `web/src/features/mywork/`, `web/src/features/alarmsettings/`, `tests/e2e/e2e_d4_alarms.py`
- **สกิล:** `ponytail`, `impeccable`, `uxui-law`, `design:ux-copy`, `webapp-testing`
- **งาน:** ทำเป็น inbox แบบเลือกแล้วค่อยทำ toolbar มี Acknowledge, Shelve และ Assign ส่วน inspector แสดง readout ของค่าเทียบกับขีดจำกัดและขั้นตอนรับมือ และแท็บล่างแสดงประวัติเหตุการณ์
- **เสร็จเมื่อ:** `e2e_f06_alarms.py` และ E2E ของ F08 ผ่าน และงานที่ทำเสร็จหายจากรายการโดยไม่ต้องรีเฟรช

### D5 การผลิต (M)

- **ต้องรอ:** D1 และด่านเจ้าของ
- **เป็นเจ้าของ:** `web/src/features/production/`, `web/src/features/downtimes/`, `tests/e2e/e2e_d5_production.py`
- **สกิล:** `ponytail`, `impeccable`, `dataviz`, `webapp-testing`
- **งาน:** ใช้ readout แสดง OEE และองค์ประกอบ ตารางเครื่องหยุดหัวคอลัมน์กลุ่ม (เวลา, ระยะ, เหตุผล, alarm ช่วงเดียวกัน) และหน้าส่งกะมี toolbar กับ footer สำหรับลงนามที่ติดอยู่ด้านล่าง
- **เสร็จเมื่อ:** E2E ส่งกะของ F09 ผ่านครบหนึ่งรอบ

### D6 งานวิศวกรรมและ AI (M)

- **ต้องรอ:** D1 และด่านเจ้าของ
- **เป็นเจ้าของ:** `web/src/features/vision/`, `web/src/features/explore/`, `web/src/features/decisions/`, `tests/e2e/e2e_d6_eng.py`
- **สกิล:** `ponytail`, `impeccable`, `dataviz`, `webapp-testing`
- **งาน:** ใช้ toolbar, inspector และตารางแบบใหม่ ตารางเทียบทางเลือกของ F10 ใช้หัวคอลัมน์กลุ่มและแสดงสูตร ส่วน confusion matrix และกราฟเดิมยังคงรายละเอียดครบ
- **เสร็จเมื่อ:** E2E ของ F10, F12 และ F13 ผ่าน

### D7 Platform และผู้ดูแล (M)

- **ต้องรอ:** D1 และด่านเจ้าของ
- **เป็นเจ้าของ:** `web/src/features/platform/`, `web/src/features/health/`, `web/src/features/integration/`, `web/src/features/lifecycle/`, `web/src/features/settings/`, `web/src/features/onboarding/`, `tests/e2e/e2e_d7_platform.py`
- **สกิล:** `ponytail`, `impeccable`, `uxui-law`, `webapp-testing`
- **งาน:** ใช้ toolbar และตารางหนาแน่นแบบใหม่ ส่วน outbox และ dead-letter ของ F18 แสดงเป็นแถวพร้อม chip ประเภทเหตุการณ์และ log ในแท็บล่าง
- **เสร็จเมื่อ:** E2E ของ F14, F16, F18, F19, F20 และ F21 ผ่าน

### D8 Dock ล่างระดับแอป (S)

- **ต้องรอ:** D2 ถึง D7 merge แล้ว
- **เป็นเจ้าของ:** `web/src/App.tsx` และ layout shell (PM มอบให้เป็นกรณีพิเศษ), `tests/e2e/e2e_d8_dock.py`
- **งาน:** ติด `BottomDock` (Log, Events) ใต้ทุกหน้าที่ใช้ทำงาน ยุบได้และจำสถานะไว้ใน localStorage แบบมี try/catch ทั้งนี้ต้องไม่บังปุ่มของหน้า
- **เสร็จเมื่อ:** dock ไม่บังเนื้อหาที่ 1440 และ 390 และ E2E ทั้งหมดยังผ่าน

### D9 QA ทั้ง branch (M)

- **ต้องรอ:** D8
- **สกิล:** `ponytail`, `web-design-guidelines`, `design:accessibility-review`, `design:design-critique`, `browser-qa`
- **งาน:** แคปทุกหน้าที่แก้ทั้งภาษา EN และ TH ที่ 1440 และ 390 ตรวจ contrast, การใช้งานด้วยคีย์บอร์ด และข้อความล้น แล้วรัน E2E ทั้งหมดกับ gate เต็ม จากนั้นทำ whole-branch review โดย agent ที่ไม่ได้เขียนโค้ด
- **เสร็จเมื่อ:** ไม่มี Critical หรือ Important ค้าง, PM merge เข้า `ui-v4`, ติด tag `console-v6` และ CI เป็นสีเขียว

### FX แก้บัคที่เจอจาก as-built capture (S)

- **ต้องรอ:** ไม่มี ทำได้ทันที
- **เป็นเจ้าของ:** ไฟล์หน้าที่ระบุด้านล่าง, `web/src/App.tsx` เฉพาะบรรทัด `<Route path="*">` (เจ้าของอนุญาตเป็นกรณีพิเศษ), หน้า 404 ใหม่ใน `web/src/features/errors/` หรือ `misc/`, `tests/e2e/e2e_fx_asbuilt.py` (พอร์ต 5344)
- **หลักฐาน:** ภาพใน `design/figcraft/asbuilt/` และ `routes-*.json` (สคริปต์แคป `design/figcraft/scripts/asbuilt_capture.py`)
- **งาน**
  - [ ] ที่ 390x844 หน้าเหล่านี้ต้องไม่เลื่อนแนวนอนทั้งหน้า (`document.documentElement.scrollWidth <= 390`): `/events` (ตอนนี้กว้าง 2964px), `/dashboards/:id` (1276), `/setup/rules` (828), `/notifications/channels` (598), `/errors` (577), `/admin/keys` (492), `/admin/users` (415), `/assistant` (409) ตารางกว้างให้เลื่อนในกล่องของตัวเองหรือเป็นการ์ดตามข้อ 1.5
  - [ ] route ที่ไม่มีจริงต้องแสดงหน้า 404 ที่บอก path ที่เปิด และมีปุ่มกลับหน้าแรกและช่องค้นหา (Ctrl+K) แทนการพากลับ `/` เงียบๆ ทั้ง EN และ TH
  - [ ] `/platform/support` ตารางว่างต้องมี empty state หนึ่งประโยคพร้อมสิ่งที่ทำต่อได้ ตรวจหน้าอื่นที่ตารางว่างโดยไม่มีข้อความด้วยวิธีเดียวกัน
- **เสร็จเมื่อ:** `e2e_fx_asbuilt.py` วนทุก route ข้างบนที่ 390 แล้ว `scrollWidth <= 390`, เปิด `/no-such-page` แล้วเห็นหน้า 404, และ E2E เดิมของหน้าที่แตะผ่าน

## 6. เรื่องที่ต้องให้เจ้าของตัดสิน

- [ ] ด่านหลัง D1 และ D2: ดูภาพใน `.superpowers/sdd/console-v6/D1-shots/` และ `D2-shots/` แล้วตอบว่า OK หรือบอกจุดที่ต้องแก้
- [ ] ถ้าอยากได้ปุ่มหยุดฉุกเฉินแบบ software ต้องมีคำสั่งนี้ที่ PLC ก่อน และต้องคุยกับวิศวกรโรงงาน (นอกแผนนี้)
