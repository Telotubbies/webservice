# คู่มือการใช้งานระบบ Vissointan (User & Operations Guide)

คู่มือสำหรับผู้ควบคุมหน้างาน (Operator), วิศวกรโรงงาน (Plant Engineer) และผู้ดูแลระบบ (Admin/Owner) ครอบคลุมตั้งแต่การเข้าสู่ระบบ, การใช้งาน 3D Digital Twin, การสร้างและแก้ไขแผนที่เครือข่ายแบบ n8n, การดูกล้อง Vision AI, การสั่งงาน PLC อย่างปลอดภัย ไปจนถึงการเชื่อมต่อ AI Client ผ่าน Universal MCP Server

---

## 1. บทบาทผู้ใช้และสิทธิ์การเข้าถึง (Roles & Access)

ระบบแยกมุมมอง **SCADA หน้างาน** ออกจากเครื่องมือ **IT-APM / Admin** เพื่อไม่ให้หน้าจอผู้ควบคุมรก:

| บทบาท | ดูค่าสด / 3D / OEE / กล้อง | รับทราบ/พัก Alarm และสั่ง PLC | จัดการ Gateway / กฎ / โมเดล 3D / Users | มุมมอง IT-APM (Traces, Logs, Errors) |
| --- | :---: | :---: | :---: | :---: |
| **Viewer** | ✓ | ✗ | ✗ | ✗ |
| **Operator** | ✓ | ✓ (ต้องใส่เหตุผล + MFA ใน prod) | ✗ | ✗ |
| **Admin** | ✓ | ✓ | ✓ | ✓ |
| **Owner** | ✓ | ✓ | ✓ (+ ตั้งค่าองค์กร / Export / Danger Zone) | ✓ |

---

## 2. เริ่มต้นใช้งานและคีย์ลัดประจำกะ (Quick Start & Shortcuts)

### 2.1 การเข้าสู่ระบบ (`/signin`)

![Sign In](screenshots/02-signin.png)

- **Production:** กดเข้าสู่ระบบผ่าน OIDC / SSO ของบริษัท (Keycloak `wds` realm, Google หรือ Microsoft หากเปิดไว้)
- **Demo / Local Mock (`MOCK_API=1 npm run dev`):** เปิด `http://localhost:5199/signin` แล้วคลิกปุ่มบัญชีทดสอบได้ทันที (`demo-admin`, `demo-operator`, `demo-viewer`)
- **แถบด้านบน (Topbar):**
  - สลับ **Site / Area Scope** ด้านบนกลางเพื่อกรองทุกหน้าให้เหลือเฉพาะพื้นที่ที่รับผิดชอบ
  - ดูนาฬิกากะและสถานะสายส่งสด (`● Live` = ปกติ, `◌ Reconnecting` = กำลังต่อใหม่, `▲ Offline` = ขาดการเชื่อมต่อ)
  - ปุ่มมุมขวาบนสลับภาษา **EN / TH**, สลับ **ธีม** และตั้งค่า **Calm motion** (ลดแอนิเมชันตกแต่งแต่คงไฟแจ้งเตือนและกระแสข้อมูลไว้)

### 2.2 คีย์ลัดสำหรับหน้างาน (ตอบสนอง 0ms)

| ปุ่มลัด | หน้าที่ |
| --- | --- |
| `1` – `6` | สลับหน้าหลักทันที (`1` Plant Twin 3D · `2` Overview · `3` Alarms · `4` Trends · `5` Commands · `6` Handovers) |
| `Ctrl + K` หรือ `/` | เปิด Command Palette ค้นหาเครื่องจักร, สลับหน้า, รับทราบ alarm หรือเปิดกราฟ |
| `?` | เปิดหน้าต่างสรุปคีย์ลัดทั้งหมด |
| `C` / `W` และ `↑` / `↓` | (เฉพาะหน้า Vision Events) ยืนยันว่า AI ตรวจจับถูกต้อง (`C`) หรือผิดพลาด (`W`) และเลื่อนแถว |

---

## 3. คู่มือใช้งานแต่ละหน้าจอหลัก

### 3.1 ดิจิทัลทวินโรงงาน 3 มิติ (`/`)

![3D Digital Twin](screenshots/03-digital-twin-3d.png)

**การควบคุมมุมมองและตรวจสอบเครื่องจักร:**
- **หมุน / แพน / ซูม:** ลากซ้ายเพื่อหมุนกล้อง, ลากขวาเพื่อเลื่อนฉาก, เลื่อนลูกกลิ้งเพื่อซูมเข้าใกล้ได้สูงสุด `28x` (ระบบข้าม raycast อัตโนมัติตอนลากและรวม draw calls เหลือ ~753 calls จึงหมุนได้ลื่นที่ ~65–78 FPS)
- **คลิกเลือกเครื่องจักร:** คลิกที่ไซโล สายพาน หรือโม่ผสม (หรือค้นหาในแผง Faceplate ด้านขวา) เพื่อเปิดค่าเซนเซอร์สด ปุ่มสั่งงาน Start/Stop และกด **Zoom to part** หรือ **Isolate** เพื่อโฟกัสชิ้นนั้น
- **สลับมุมมอง:** ปุ่มด้านบนสลับได้ 5 โหมด: `3D` · `HMI` (แผนผัง 2 มิติ) · `Board` (บอร์ดควบคุมรวม) · `Plan` (แปลนด้านบน) · `Front` (รูปด้านหน้า)

**การทดสอบกลไกและโหมดดู Polygon แบบละเอียด:**
1. กด **Run mechanics** เพื่อสั่งให้สายพาน, โม่ผสม, ใบพัด, สกิปลิฟต์ และท่อส่งทำงานต่อเนื่อง ปรับความเร็วได้ `1x / 2x / 4x`
2. สลับโหมดการแสดงผลพื้นผิวที่แถบด้านบน:
   - **Studio:** แสดงผิวโลหะและคอนกรีตตามจริง
   - **Polygons:** เปิด `flatShading` เห็นทุกหน้าตัดโพลีกอนชัดเจน พร้อมเส้น wireframe สีน้ำเงินคลุมชิ้นที่เลือก
   - **Wireframe:** แสดงโครงตาข่ายทั้งโรงงานเพื่อตรวจความละเอียดของเมช
3. ดู **Polygon HUD มุมขวาบน:** แสดงจำนวน `tris`, `verts`, `meshes`, `draw calls`, `fps` และเมื่อเลือกเครื่องจักรจะบอกจำนวน polygon พร้อมขนาดกว้าง×สูง×ลึก (เมตร) ของเครื่องนั้น

**ปั้นเพิ่ม / แต่งเครื่องจักร 3D (`3D Builder`):**
1. กดปุ่ม **3D Builder** ด้านบนเพื่อเปิดแผงเพิ่มเครื่องจักร
2. คลิกเลือกจากคลัง 9 ชิ้น (6-Axis Robot Arm, Belt Conveyor, Silo/Hopper, Vision AI Gantry, Hydraulic Piston, Control Valve, CNC Cell, Overhead Crane, Andon Beacon)
3. ปรับชื่อ, ตำแหน่ง `X / Y / Z`, มุมหมุน (`0–360°`), ขนาด (`0.5–4.5x`), รูปแบบแอนิเมชัน (`Oscillate`, `Spin`, `Piston`, `Vibrate`, `Pulse`, `Static`) และความเร็ว การตั้งค่าจะถูกบันทึกแยกตาม site อัตโนมัติ
4. หากต้องการอัปโหลดไฟล์ `.glb` ของโรงงานจริงและผูกแท็กกับชิ้นส่วนใหม่ กด **Edit mapping** (`/setup/model`)

---

### 3.2 ภาพรวมโรงงาน (`/overview`) และค่าสด (`/live`)

![Overview](screenshots/04-overview.png)

- แถบ **Moving Analog Indicators (ISA-101)** แสดงค่าปัจจุบันเทียบกับช่วงปกติ (สีเทาสงบเมื่อปกติ, เปลี่ยนสีเฉพาะเมื่อเลยขอบเขต Warning/Critical)
- กดสวิตช์ **Abnormal only** เพื่อซ่อนอุปกรณ์ที่ทำงานปกติและแสดงเฉพาะจุดที่ต้องดูแล
- หน้านี้ปรับการ์ดตาม UNS tag ของโรงงานโดยอัตโนมัติ รองรับทั้งโรงงานปูน, CNC, บรรจุภัณฑ์ และระบบสาธารณูปโภค

---

### 3.3 แผนที่เครือข่าย OT/IT แบบแก้ไขได้ (`/connect`)

![Network Map](screenshots/05-network-map.png)

หน้านี้ใช้รูปแบบ Interactive Node Canvas แบบเดียวกับ n8n บนสถาปัตยกรรม Purdue 4 ชั้น (`L4 Cloud & MCP → L3 Site Broker → L2 Edge Gateways → L1/L0 Field PLC & CCTV`):

```mermaid
flowchart LR
  ADD["1. กด + Add node เลือกโหนดจากคลัง 10 ชนิด"] --> DRAG["2. ลากวางจัดตำแหน่ง (เปิด Snap 20px หรือกด Auto layout)"]
  DRAG --> WIRE["3. ลากจุดสีน้ำเงินขวา (Output) ไปวางพอร์ตซ้าย (Input) เพื่อต่อสาย"]
  WIRE --> EDIT["4. คลิกโหนด/เส้นเชื่อม แก้ IP, Protocol, Poll ms, TLS ในแผงขวา"]
  EDIT --> TEST["5. กด Test flow ตรวจเส้นทาง L4->L1 และ Export JSON"]
```

- **ควบคุมแคนวาส:** ลากพื้นหลังเพื่อแพน, `Ctrl + Scroll` หรือปุ่ม `- / % / +` เพื่อซูม (คลิกที่ตัวเลข `%` เพื่อ Fit ครบทั้ง 4 ชั้นทันที), ดูภาพรวมที่ Minimap มุมขวาล่าง
- **ค้นหาและกรอง:** พิมพ์ค้นหาชื่อโหนด/IP/โปรโตคอล, สลับ `All | Healthy | Issues`, สลับ `Area view` (รวมตามพื้นที่) กับ `All PLCs` (แยกทุกอุปกรณ์)
- **บันทึกอัตโนมัติ:** ตำแหน่งโหนด โหนดที่สร้างเพิ่ม และสายที่ต่อไว้ถูกจำแยกตาม site (กด **Reset** เพื่อคืนค่าจากข้อมูลระบบจริง หรือ **JSON** เพื่อดาวน์โหลดผังเครือข่าย)

---

### 3.4 การเชื่อมต่อ Edge Gateway และ PLC Templates (`/connect/gateways`, `/connect/sources`)

1. ไปที่ **Connectivity → Gateways** แล้วกดสร้าง **Enrollment Code** แบบใช้ครั้งเดียวเพื่อนำไประบุใน `edge-bridge` หน้างาน (รองรับทั้ง MQTT TLS `:8883` และ MQTT over WSS `:443` ผ่าน Cloudflare Tunnel โดยไม่ต้องเปิดพอร์ตขาเข้าที่โรงงาน)
2. เข้าหน้า **Data sources** หรือหน้ารายละเอียด Gateway เพื่อเพิ่มแหล่งข้อมูล PLC:
   - เลือกจาก **6 Industry Starter Templates** ได้ในคลิกเดียว (Factory I/O Sorting, CNC Machining OPC UA, Packaging & Bottling, Boiler & Chiller Utilities, Water & Pump Station, Substation Energy Meter)
   - หรือวาง CSV / Browse โหนดจากเซิร์ฟเวอร์ OPC UA โดยตรง

---

### 3.5 กล้อง Vision AI และตรวจรับรองเหตุการณ์ (`/vision/cameras`, `/vision/events`)

![Vision CCTV](screenshots/06-vision-cctv.png)

- **Cameras (`/vision/cameras`):** ดูภาพกล้องสด (RTSP/MJPEG หรือวิดีโอเดโม `.webm`) พร้อมข้อมูลสถานะ inference และโมเดล ONNX ที่ทำงานอยู่
- **Events (`/vision/events`):** กรองเหตุการณ์ตามกล้อง/ประเภท/ผลการตรวจ, คลิกแถวเพื่อดูภาพ thumbnail ด้านขวา, ใช้คีย์ลัด `C` (ถูก) / `W` (ผิดพร้อมเลือกคลาสที่ถูกต้อง) และกด **Export ZIP** เพื่อนำภาพที่ AI ทายผิดไปเทรนโมเดลรุ่นถัดไป

---

### 3.6 สัญญาณเตือน (`/alarms`) และการสั่งงาน PLC อย่างปลอดภัย (`/commands`)

- **Alarms (ISA-18.2):** แสดงรายการแจ้งเตือนเรียงตามความรุนแรง กด **Acknowledge** เพื่อรับทราบ หรือ **Shelve** เพื่อพักชั่วคราวตามเวลาที่กำหนด (การเปลี่ยนแปลงทั้งหมดลงบันทึก audit)
- **Commands:** ก่อนเขียนค่าจริงลง PLC ระบบจะตรวจสิทธิ์พื้นที่ (RBAC), ช่วงค่าที่อนุญาต, นาฬิกา NTP และบังคับให้ใส่เหตุผล (พร้อม MFA step-up ในโหมด production) สามารถติ๊ก **Dry-run** เพื่อทดสอบเงื่อนไขความปลอดภัยโดยไม่ส่งคำสั่งไปที่เครื่องจักรจริง

---

### 3.7 การเชื่อมต่อ AI Client ผ่าน Universal MCP Server

ดูรายละเอียดเต็มและตัวอย่าง config ใน [mcp-server/README.md](../mcp-server/README.md)

1. ตั้งค่า environment variables:
   - `VISSOINTAN_URL` (เช่น `http://localhost:5199` หรือ `https://console.example.com` — บังคับ `http://` หรือ `https://` เท่านั้น)
   - `VISSOINTAN_TOKEN` (Scoped API Key จากหน้า `/admin/keys` หรือ `demo-operator` สำหรับเดโม)
2. รัน `python mcp-server/server.py` ผ่าน MCP client (Claude Desktop, Cursor, Antigravity, Windsurf, VS Code) จะได้ 6 เครื่องมือพร้อมใช้:
   - `factory_health`, `list_tags`, `read_live_values`, `list_alarms`, `list_insights`, และ `dry_run_plc_command` (ทดสอบเงื่อนไขความปลอดภัยเท่านั้น ไม่เขียนลง PLC จริง)

---

## 4. การแก้ปัญหาเบื้องต้น (Troubleshooting Playbook)

| อาการที่พบ | สาเหตุที่เป็นไปได้ | วิธีแก้ไข |
| --- | --- | --- |
| มุมขวาบนขึ้น `◌ Reconnecting` หรือ `▲ Offline` | เน็ตหลุด, Backend รีสตาร์ต หรือ Token หมดอายุ | รอระบบต่อใหม่อัตโนมัติ หากขึ้น `Session expired` ให้รีเฟรชและลงชื่อเข้าใช้ใหม่ |
| หน้า 3D Twin หน่วงบนเครื่องสเปกต่ำ | เปิด `Run mechanics` ที่ `4x` หรือเปิดหลายแท็บพร้อมกัน | ปิด `Run mechanics` เมื่อไม่ได้สาธิต, ใช้โหมด `Studio` และเปิด **Calm motion** ในเมนูผู้ใช้ |
| กด `Reset` บน Network Map หรือ 3D Builder แล้วอยากล้างค่าที่แต่งไว้ | ค่าที่ผู้ใช้แต่งเก็บใน `localStorage` ของเบราว์เซอร์ | กดปุ่ม **Reset** บนหน้า Network Map หรือกดปุ่มถังขยะลบชิ้นส่วนใน 3D Builder |
| แจ้งเตือน "ไม่สามารถสั่งงาน PLC ได้" | สิทธิ์เป็น `Viewer`, อยู่นอกพื้นที่รับผิดชอบ, หรือยังไม่ยืนยัน MFA ภายใน 15 นาที | ตรวจสอบบทบาทใน `/admin/users` หรือลงชื่อเข้าใช้ด้วย MFA ใหม่ |
| ไม่เห็นเมนู IT-APM (Traces, Logs, Errors) | บัญชีเป็นบทบาท `Operator` หรือ `Viewer` | เป็นการออกแบบตามสิทธิ์ (RBAC) ใช้บัญชี `Admin` หรือ `Owner` เพื่อเข้าถึงเครื่องมือ IT-APM |
