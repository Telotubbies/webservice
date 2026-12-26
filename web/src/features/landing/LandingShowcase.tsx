// LINE × Apple Studio Visual Showcase for the public Landing Page.
// Pairs LINE OpenChat's pill category switcher & monoline editorial cards
// with Apple studio-lit hardware banners and subtle magnetic hover parallax.

import { useState, type KeyboardEvent, type MouseEvent } from 'react';
import { Link } from 'react-router';

interface ShowcaseCat {
  id: string;
  label: { th: string; en: string };
  headline: { th: string; en: string };
  sub: { th: string; en: string };
  cta: { th: string; en: string };
  to: string;
  banner: string;
  highlights: { title: { th: string; en: string }; desc: { th: string; en: string }; tag: string }[];
}

const CATS: ShowcaseCat[] = [
  {
    id: 'twin',
    label: { th: 'ดิจิทัลทวินโรงงาน', en: '3D plant twin' },
    headline: { th: 'ดิจิทัลทวินโรงงานที่แสดงค่าสดจากเครื่องจริง', en: 'Live 3D plant twin driven by real telemetry' },
    sub: { th: 'เลือกสายพาน ไซโล หรือโม่ผสมบนไฟล์ .glb ของโรงงานคุณ เพื่อดูการเคลื่อนไหวจริง โหมด X-ray และแผนผัง 2D/HMI จากแหล่งข้อมูลเดียว', en: 'Click any conveyor, silo, or mixer on your plant .glb model with real motion, X-ray view, and derived 2D/HMI.' },
    cta: { th: 'ลองใช้ดิจิทัลทวิน', en: 'Try the 3D twin' },
    to: '/signin',
    banner: '/studio/twin-cad-studio.jpg',
    highlights: [
      { title: { th: 'สายพานเอียงและสกิปลิฟต์ตามจริง', en: 'True-slope conveyors and skip hoist' }, desc: { th: 'วัสดุเคลื่อนไปตามความชัน ความเร็ว และทิศทางจริงของสายพานทุกเส้น', en: 'Material travels along true belt inclination, speed, and direction.' }, tag: 'Three.js · glTF' },
      { title: { th: 'ผูกแท็กบนโมเดลด้วยการคลิก', en: 'Click-to-bind node mapping' }, desc: { th: 'อัปโหลดไฟล์ .glb ของโรงงาน แล้วจับคู่อุปกรณ์กับแท็ก PLC อัตโนมัติ', en: 'Upload your factory .glb and auto-map equipment to PLC tags.' }, tag: 'Auto-Detect' },
    ],
  },
  {
    id: 'plc',
    label: { th: 'PLC และการสั่งงาน', en: 'PLC and control' },
    headline: { th: 'เชื่อมต่อ PLC ด้วยโปรโตคอลมาตรฐาน', en: 'Open-protocol PLC control without lock‑in' },
    sub: { th: 'Modbus TCP, OPC-UA และ Siemens S7 ผ่าน Edge Gateway พร้อมระบบสั่งงานที่มีการตรวจสอบ และบันทึกทุกคำสั่ง', en: 'Modbus TCP, OPC-UA, and Siemens S7 via Edge Gateway with guarded commands and full audit.' },
    cta: { th: 'เริ่มเชื่อมต่อ PLC', en: 'Connect a PLC' },
    to: '/signin',
    banner: '/studio/plc-edge-hardware.jpg',
    highlights: [
      { title: { th: 'OpenPLC, CODESYS & Factory I/O', en: 'OpenPLC, CODESYS & Factory I/O' }, desc: { th: 'ทดสอบกับ SoftPLC และตัวจำลองได้ทันที พร้อมปุ่ม Test PLC', en: 'Validate against real SoftPLCs and simulators with inline Test PLC.' }, tag: 'Modbus · OPC-UA' },
      { title: { th: 'สั่งงานปลอดภัยด้วยการยืนยัน MFA', en: 'MFA step-up guarded writes' }, desc: { th: 'ตรวจสิทธิ์ตามพื้นที่ ตรวจนาฬิกา NTP และให้ผู้ควบคุมระบุเหตุผลก่อนเขียนค่าลง PLC', en: 'Per-area RBAC, NTP clock check, and operator reason before every write.' }, tag: 'IEC 62443' },
    ],
  },
  {
    id: 'security',
    label: { th: 'ความปลอดภัยและ Edge', en: 'Security and edge' },
    headline: { th: 'เชื่อมต่อโรงงานผ่าน Cloudflare WSS โดยไม่ต้องเปิดพอร์ต', en: 'Zero-port Cloudflare WSS and FORCE-RLS tenancy' },
    sub: { th: 'แยกข้อมูลหลายองค์กรที่ระดับฐานข้อมูลด้วย Postgres 16 FORCE-RLS พร้อมคิว RabbitMQ Quorum และบันทึก audit แบบ SHA-256 ที่ตรวจพบการแก้ไขได้', en: 'Postgres 16 FORCE-RLS multi-tenancy, RabbitMQ Quorum queues, and tamper-evident SHA-256 audit.' },
    cta: { th: 'เปิดคอนโซล', en: 'Open the console' },
    to: '/signin',
    banner: '/studio/plant-real-photo.jpg',
    highlights: [
      { title: { th: 'MQTT ผ่าน WSS :443 โดยไม่เปิดพอร์ต', en: 'Zero-port MQTT over WSS :443' }, desc: { th: 'เชื่อมต่อไซต์ระยะไกลผ่าน HTTPS/WSS ขาออก พร้อม ACL รายอุปกรณ์ Edge', en: 'Connect remote sites through outbound HTTPS/WSS with per-edge ACLs.' }, tag: 'Zero-Port OT' },
      { title: { th: 'แยก SCADA และ IT-APM ตามบทบาท', en: 'Role-gated SCADA and IT-APM' }, desc: { th: 'ผู้ควบคุมเห็นหน้างานที่เรียบง่าย ส่วนผู้ดูแลเห็น trace ข้อผิดพลาด และเหตุการณ์ครบถ้วน', en: 'Pure SCADA for operators; full traces, errors, and incidents for admins.' }, tag: 'FORCE-RLS' },
    ],
  },
];

const HERO_CARDS = [
  {
    id: 'op',
    img: '/studio/vision-belt-feed.jpg',
    title: { th: 'ออกแบบมาเพื่อผู้ควบคุมหน้างาน', en: 'Built for control-room operators' },
    desc: { th: 'ตัวอักษรไทยอ่านง่าย สถานะปกติดูสงบ ส่วนความผิดปกติเห็นได้ทันที', en: 'Thai-first typography, calm grey normal state, instant abnormal clarity.' },
  },
  {
    id: 'eng',
    img: '/studio/model-mixer.jpg',
    title: { th: 'คล่องตัวสำหรับวิศวกรโรงงาน', en: 'Fast for plant engineers' },
    desc: { th: 'อัปโหลดโมเดล 3D ต่อ PLC ตั้งกฎ และทดสอบ Vision AI สดได้ในเบราว์เซอร์', en: 'Upload 3D models, wire PLCs, configure rules, and test Vision AI live.' },
  },
  {
    id: 'edge',
    img: '/studio/model-silos.jpg',
    title: { th: 'เชื่อมต่อ Edge ด้วยคำสั่งเดียว', en: 'One-command edge enrollment' },
    desc: { th: 'ทำงานออฟไลน์ 100% บนพีซีในโรงงาน หรือเชื่อมต่อผ่าน Cloudflare Tunnel WSS', en: 'Runs 100% offline on local plant PC or via Cloudflare Tunnel WSS.' },
  },
];

export function LandingShowcase({ lang }: { lang: 'en' | 'th' }) {
  const [activeId, setActiveId] = useState<string>(CATS[0].id);
  const cat = CATS.find((c) => c.id === activeId) ?? CATS[0];

  // Parallax writes CSS vars on the element: no re-render per mousemove, and none under reduced motion.
  const onMove = (e: MouseEvent<HTMLDivElement>) => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const r = e.currentTarget.getBoundingClientRect();
    const nx = ((e.clientX - r.left) / Math.max(r.width, 1) - 0.5) * 2;
    const ny = ((e.clientY - r.top) / Math.max(r.height, 1) - 0.5) * 2;
    e.currentTarget.style.setProperty('--tx', `${nx * -7}px`);
    e.currentTarget.style.setProperty('--ty', `${ny * -4}px`);
  };
  const onLeave = (e: MouseEvent<HTMLDivElement>) => {
    e.currentTarget.style.setProperty('--tx', '0px');
    e.currentTarget.style.setProperty('--ty', '0px');
  };

  // WAI-ARIA tabs: arrows / Home / End move selection and focus
  const onTabKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = CATS.findIndex((c) => c.id === cat.id);
    const next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: CATS.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    const id = CATS[(next + CATS.length) % CATS.length].id;
    setActiveId(id);
    document.getElementById(`sc-tab-${id}`)?.focus();
  };

  return (
    <section className="cs-sec sc" aria-label={lang === 'th' ? 'รู้จักความสามารถของระบบ' : 'Interactive capability showcase'}>
      <div className="sc-head" data-reveal>
        <h2 className="cs-h2">
          {lang === 'th' ? <>รู้จัก Vissointan <em>ตามความสามารถ</em></> : <>Explore Vissointan <em>by capability</em></>}
        </h2>
        <p>
          {lang === 'th'
            ? 'เลือกหมวดด้านล่างเพื่อดูว่า Vissointan เชื่อม 3D Twin การสั่งงาน PLC และความปลอดภัย OT เข้าด้วยกันอย่างไร'
            : 'Pick a pillar to see how Vissointan connects the 3D twin, PLC control and OT security.'}
        </p>
      </div>
      <div className="sc-wrap" data-reveal>
        <div role="tablist" aria-label={lang === 'th' ? 'หมวดหมู่ฟีเจอร์' : 'Feature categories'} onKeyDown={onTabKey} className="sc-tabs">
          {CATS.map((c) => {
            const active = c.id === cat.id;
            return (
              <button
                key={c.id}
                id={`sc-tab-${c.id}`}
                type="button"
                role="tab"
                aria-selected={active}
                aria-controls="sc-panel"
                tabIndex={active ? 0 : -1}
                onClick={() => setActiveId(c.id)}
                className="sc-tab"
              >
                {c.label[lang]}
              </button>
            );
          })}
        </div>

        <div id="sc-panel" role="tabpanel" aria-labelledby={`sc-tab-${cat.id}`} className="sc-panel">
          <div key={cat.id} className="sc-panel-swap">
            <div
              onMouseMove={onMove}
              onMouseLeave={onLeave}
              data-cat={cat.id}
              className="sc-banner"
            >
              <img src={cat.banner} alt="" aria-hidden="true" />
              <div className="sc-banner-copy">
                <h3>{cat.headline[lang]}</h3>
                <p>{cat.sub[lang]}</p>
                <Link to={cat.to} className="sc-cta">{cat.cta[lang]} <span aria-hidden>›</span></Link>
              </div>
            </div>
            <div className="sc-hl">
              {cat.highlights.map((h) => (
                <div key={h.tag}>
                  <span className="sc-tag mono">{h.tag}</span>
                  <h4>{h.title[lang]}</h4>
                  <p>{h.desc[lang]}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="sc-cards">
          {HERO_CARDS.map((card) => (
            <div key={card.id} className="sc-card">
              <div className="sc-art-box">
                <img src={card.img} alt="" loading="lazy" className="sc-art" />
              </div>
              <h4>{card.title[lang]}</h4>
              <p>{card.desc[lang]}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
