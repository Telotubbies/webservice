// Landing — vissointan public page (World 1 Apple Studio Daylight).
// 6 focused Multi-Factory SaaS sections: Hero + live 3D twin, standard industrial
// protocols, capability showcase with studio hardware photography, multi-industry
// use cases & architecture, 4-step plant onboarding + CTA, and FAQ/footer.

import { Component, Fragment, lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { signIn } from '../../app/session';
import { api, setSessionToken } from '../../lib/api';
import { setLang } from '../../lib/i18n';
import { authConfig } from '../auth/oidc';
import { HeroVector } from './HeroVector';
import { LandingShowcase } from './LandingShowcase';
import './landing.css';
import './vz.css';

const HeroLine3D = lazy(() => import('./HeroLine3D'));

class TwinBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? null : this.props.children; }
}

const I = {
  chevron: 'M4.50001 5.79289L7.50001 8.79289L10.5 5.79289L11.2071 6.5L7.50001 10.2071L3.79291 6.5L4.50001 5.79289Z',
  arrowTR: 'M11.4986 3.49866L11.9992 3.49866L11.9985 2.99873L11.4986 2.99803L11.4986 3.49866ZM10.9979 3.49866L10.9972 9L11.9985 9L11.9992 3.49866L10.9979 3.49866ZM11.4986 2.99803L5.99941 2.99888V4.00014L11.4986 3.99929L11.4986 2.99803ZM11.145 3.14511L2.30618 11.9839L3.01328 12.691L11.8521 3.85221L11.145 3.14511Z',
  eye: 'M7.5 3C4 3 1.6 5.6 1 7.5 1.6 9.4 4 12 7.5 12s5.9-2.6 6.5-4.5C13.4 5.6 11 3 7.5 3Zm0 8C4.9 11 3 9.2 2.1 7.5 3 5.8 4.9 4 7.5 4s4.5 1.8 5.4 3.5C12 9.2 10.1 11 7.5 11Zm0-6a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Zm0 4a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3Z',
  plug: 'M5 1h1v3h3V1h1v3h1v3a3.5 3.5 0 0 1-3 3.46V14H7v-3.54A3.5 3.5 0 0 1 4 7V4h1V1Zm0 4v2a2.5 2.5 0 0 0 5 0V5H5Z',
  cube: 'M7.5 1 13 4v7l-5.5 3L2 11V4l5.5-3Zm0 1.15L3.4 4.4l4.1 2.25 4.1-2.25L7.5 2.15ZM3 5.25v5.15l4 2.2V7.45l-4-2.2Zm5 7.35 4-2.2V5.25l-4 2.2v5.15Z',
  shield: 'M7.5 1 13 3v4c0 3.4-2.3 5.9-5.5 7C4.3 12.9 2 10.4 2 7V3l5.5-2ZM3 3.7V7c0 2.8 1.8 4.9 4.5 5.9C10.2 11.9 12 9.8 12 7V3.7L7.5 2.06 3 3.7Z',
  gauge: 'M7.5 2a6 6 0 0 0-6 6v1h1V8a5 5 0 0 1 10 0v1h1V8a6 6 0 0 0-6-6Zm2.65 3.15-2.5 2.5a1 1 0 1 0 .7.7l2.5-2.5-.7-.7Z',
  bolt: 'M8.5 1 3 8.5h4L6 14l6-8H8l.5-5Zm-1 3.4L7.2 7H10L7.8 9.9l.4-2.4H5L7.5 4.4Z',
};

function HxIcon({ d, size = 15, className = '' }: { d: string; size?: number; className?: string }) {
  return (
    <svg className={className} height={size} viewBox="0 0 15 15" width={size} aria-hidden>
      <path clipRule="evenodd" d={d} fill="currentColor" fillRule="evenodd" />
    </svg>
  );
}

const phrases = (text: string) =>
  text.split(' ').map((w, i) => <Fragment key={i}>{i > 0 && ' '}<span style={{ whiteSpace: 'nowrap' }}>{w}</span></Fragment>);

type Copy = {
  nav: { label: string; href: string }[];
  login: string; start: string;
  h1a: string; h1b: string;
  sub: string;
  ctaPrimary: string; ctaSecondary: string;
  twin: { title: string; motor: string; vision: string; gravel: string; sand: string; counted: string; hint: string };
  protoLabel: string;
  ucH: string; ucEm: string;
  uc: { t: string; d: string; ic: keyof typeof I }[];
  ethos: { tag: string; h: string; p: string; list: string[] }[];
  connectH: string; connectEm: string; connectP: string;
  steps: { n: string; t: string; d: string; where: string }[];
  startH: string; startP: string; startBtn: string; startGhost: string;
  tokenPh: string; tokenPhDev: string; tokenEnter: string; tokenBusy: string; tokenErr: string;
  startR: string;
  faqH: string; faq: { q: string; a: string }[];
  foot: { h: string; links: { t: string; href: string }[] }[];
  made: string; rights: string; tz: string;
};

const EN: Copy = {
  nav: [
    { label: 'Capabilities', href: '#capabilities' },
    { label: 'Industries', href: '#use-cases' },
    { label: 'Connect', href: '#connect' },
    { label: 'FAQ', href: '#faq' },
  ],
  login: 'Sign in', start: 'Open console',
  h1a: 'One operations console',
  h1b: 'for every production line',
  sub: 'Connect Modbus TCP, Siemens S7, and OPC UA equipment to live 3D twins, ISA-18.2 alarms, OEE, Vision AI, and MFA-guarded PLC commands in one daylight workspace.',
  ctaPrimary: 'Sign in to console', ctaSecondary: 'How it connects',
  twin: {
    title: 'Interactive production line 3D twin: motor, conveyor, vision gantry, and vessels',
    motor: 'DRIVE · 58 Hz', vision: 'VISION AI', gravel: 'BIN A', sand: 'BIN B',
    counted: 'items processed', hint: 'Move pointer to orbit',
  },
  protoLabel: 'Connects directly to standard plant-floor protocols',
  ucH: 'Built for', ucEm: 'multiple factory types',
  uc: [
    { t: 'Batching, mixing & bulk material lines', d: 'Silos, aggregate hoppers, twin-shaft mixers, belt conveyors, and Vision AI material sorting with recipe batch tracking.', ic: 'cube' },
    { t: 'CNC machining & discrete manufacturing', d: 'OPC UA spindle load, RPM, coolant temperature, cycle counts, and OEE downtime tracking across multi-cell floors.', ic: 'gauge' },
    { t: 'Packaging, bottling & food processing', d: 'High-speed conveyor throughput, sealer temperature, pneumatic pressure, reject counters, and shift handovers.', ic: 'bolt' },
    { t: 'Utilities, boilers, chillers & water stations', d: '24/7 pressure, flow, sump level, and energy meter monitoring across remote sites with Web Push & LINE alerts.', ic: 'plug' },
  ],
  ethos: [
    {
      tag: 'Open protocols',
      h: 'No vendor lock-in, your data in PostgreSQL',
      p: 'One edge gateway speaks Modbus TCP, Siemens S7, and OPC UA. Upload any factory .glb 3D model or start immediately with starter templates.',
      list: ['6 built-in industry PLC templates + CSV/OPC UA browser', 'Self-hosted with Docker Compose or managed multi-site cloud', 'Full REST API and scoped API keys'],
    },
    {
      tag: 'IEC 62443 · Zero-Trust OT',
      h: 'Safe from plant floor to browser',
      p: 'Every gateway enrolls with its own TLS identity and per-device ACL. PLC writes require RBAC, range checks, MFA step-up, and hash-chained audit logs.',
      list: ['Outbound MQTT over WSS :443 — zero inbound plant firewall ports', 'PostgreSQL FORCE-RLS multi-tenant isolation per organization', 'Separate SCADA view for operators and IT-APM tools for admins'],
    },
  ],
  connectH: 'Go live on your plant floor', connectEm: 'in four steps',
  connectP: 'Start with a starter industry template or browse your PLC directly. Overview panels adapt automatically to the tags your site publishes.',
  steps: [
    { n: '01', t: 'Sign in to your organization', d: 'Use company SSO, Google, Microsoft, or an admin-issued account. Each organization is isolated at the database level.', where: '/signin' },
    { n: '02', t: 'Enroll an edge gateway', d: 'Generate a one-time enrollment token under Connectivity and run the lightweight edge-bridge next to your PLCs.', where: 'Connectivity → Gateways' },
    { n: '03', t: 'Pick a template or browse PLC', d: 'Choose from 6 industry templates (Sorting, CNC, Packaging, HVAC, Water, Energy), paste CSV, or browse OPC UA nodes.', where: 'Connectivity → Data sources' },
    { n: '04', t: 'Monitor, alarm, and supervise', d: 'Live Moving Analog Indicators, trends, alarm rules, shift handovers, and guarded PLC commands start working immediately.', where: 'Overview' },
  ],
  startH: 'Ready to run your lines from one console?',
  startP: 'Sign in to inspect the live demo plant or enroll your first edge gateway.',
  startBtn: 'Sign in', startGhost: 'View connection steps',
  tokenPh: 'Access token', tokenPhDev: 'demo-operator · demo-viewer · demo-admin',
  tokenEnter: 'Enter', tokenBusy: 'Signing in…', tokenErr: 'That token did not work — check it and try again.',
  startR: 'Developer stack? Paste a dev token to jump straight into the console.',
  faqH: 'Frequently asked questions',
  faq: [
    { q: 'Does it only work for concrete or sorting plants?', a: 'No. The backend, edge gateway, and 3D/2D twin engine are industry-agnostic. You can upload any factory .glb model, pick from 6 built-in industry templates (CNC, Packaging, Utilities, Water, Energy, Sorting), or import custom PLC tags — Overview adapts automatically.' },
    { q: 'Which PLCs and protocols are supported?', a: 'Modbus TCP, Siemens S7 (S7-1200/1500), and OPC UA through a single edge gateway, plus Factory I/O and a built-in simulator for training.' },
    { q: 'How are PLC write commands protected?', a: 'Writable tags must be explicitly marked, gated by per-area RBAC, bounded by min/max range and rate limits, confirmed with an operator reason (and optional MFA), and recorded in a tamper-evident SHA-256 audit log.' },
    { q: 'Can we run it on-premise or across multiple factories?', a: 'Both. Deploy on a local plant server with Docker Compose for offline operation, or host centrally with outbound Cloudflare WSS tunnels and PostgreSQL FORCE-RLS per organization.' },
  ],
  foot: [
    { h: 'Platform', links: [{ t: 'Capabilities', href: '#capabilities' }, { t: 'Industries', href: '#use-cases' }, { t: 'Architecture', href: '#ethos' }] },
    { h: 'Onboarding', links: [{ t: '4-Step Connect', href: '#connect' }, { t: 'FAQ', href: '#faq' }, { t: 'System Status', href: '/status' }] },
    { h: 'Access', links: [{ t: 'Sign in', href: '/signin' }, { t: 'Status page', href: '/status' }] },
  ],
  made: 'Industrial operations platform', rights: 'vissointan · Multi-Factory SCADA & Digital Twin', tz: 'Bangkok time',
};

const TH: Copy = {
  ...EN,
  nav: [
    { label: 'ความสามารถ', href: '#capabilities' },
    { label: 'กลุ่มโรงงาน', href: '#use-cases' },
    { label: 'เชื่อมต่อระบบ', href: '#connect' },
    { label: 'คำถามที่พบบ่อย', href: '#faq' },
  ],
  login: 'เข้าสู่ระบบ', start: 'เปิดคอนโซล',
  h1a: 'คอนโซลควบคุมการผลิตเดียว',
  h1b: 'รองรับทุกไลน์ผลิตในโรงงาน',
  sub: 'เชื่อมต่อ PLC ผ่าน Modbus TCP, Siemens S7 และ OPC UA เข้าสู่ดิจิทัลทวิน 3 มิติ สัญญาณเตือน ISA-18.2 ค่า OEE ระบบ Vision AI และการสั่งงานที่มี MFA ในหน้าจอ Daylight ที่ออกแบบมาให้ใช้งานได้ตลอดกะ',
  ctaPrimary: 'เข้าสู่คอนโซล', ctaSecondary: 'ดูวิธีเชื่อมต่อ',
  twin: {
    title: 'ดิจิทัลทวิน 3 มิติของไลน์ผลิต: มอเตอร์ สายพาน กล้อง Vision และถังวัตถุดิบ',
    motor: 'มอเตอร์ · 58 Hz', vision: 'VISION AI', gravel: 'ถัง A', sand: 'ถัง B',
    counted: 'รายการที่คัดแยกแล้ว', hint: 'ขยับเมาส์เพื่อหมุนมุมมอง',
  },
  protoLabel: 'เชื่อมต่อได้โดยตรงกับโปรโตคอลมาตรฐานในโรงงาน',
  ucH: 'ออกแบบมาเพื่อ', ucEm: 'โรงงานหลากหลายอุตสาหกรรม',
  uc: [
    { t: 'โรงงานผสม ไซโล และคัดแยกวัสดุ', d: 'ติดตามระดับไซโล ถังวัตถุดิบ โม่ผสม สายพานลำเลียง และ Vision AI แยกวัสดุพร้อมบันทึกสูตรแบตช์', ic: 'cube' },
    { t: 'งานกลึง CNC และสายการผลิตชิ้นส่วน', d: 'อ่านค่า OPC UA รอบสปินเดิล โหลดมอเตอร์ อุณหภูมิน้ำหล่อเย็น จำนวนชิ้นงาน และ OEE แยกตามเครื่อง', ic: 'gauge' },
    { t: 'สายบรรจุภัณฑ์ เครื่องดื่ม และอาหาร', d: 'คุมความเร็วสายพาน อุณหภูมิหัวซีล แรงดันลม จำนวนของเสีย และบันทึกสมุดส่งกะในระบบเดียว', ic: 'bolt' },
    { t: 'ระบบสาธารณูปโภค บอยเลอร์ ชิลเลอร์ และสถานีสูบน้ำ', d: 'เฝ้าระวังความดัน อัตราการไหล ระดับบ่อ และมิเตอร์ไฟฟ้าข้ามหลายไซต์ พร้อมแจ้งเตือนผ่าน LINE และมือถือ', ic: 'plug' },
  ],
  ethos: [
    {
      tag: 'โปรโตคอลเปิด',
      h: 'ไม่ผูกขาดยี่ห้อ ข้อมูลเป็นของคุณใน PostgreSQL',
      p: 'เกตเวย์ตัวเดียวรองรับ Modbus TCP, Siemens S7 และ OPC UA อัปโหลดไฟล์โมเดล 3D .glb ของโรงงานคุณเอง หรือเริ่มจากเทมเพลตสำเร็จรูปได้ทันที',
      list: ['เทมเพลต 6 กลุ่มอุตสาหกรรม + นำเข้า CSV / สแกน OPC UA', 'ติดตั้งเองด้วย Docker Compose หรือรันแบบ Multi-Site Cloud', 'มี REST API และ API Key ที่จำกัดสิทธิ์รายองค์กร'],
    },
    {
      tag: 'IEC 62443 · Zero-Trust OT',
      h: 'ปลอดภัยตั้งแต่หน้าเครื่องถึงเบราว์เซอร์',
      p: 'ทุกเกตเวย์มีตัวตน TLS และสิทธิ์เฉพาะอุปกรณ์ ทุกการเขียนค่าลง PLC ผ่านการตรวจสิทธิ์ RBAC ช่วงค่า ยืนยัน MFA และบันทึก Audit แบบ SHA-256',
      list: ['ส่งข้อมูลผ่าน MQTT over WSS :443 ไม่ต้องเปิดพอร์ตขาเข้าโรงงาน', 'แยกข้อมูลหลายองค์กรระดับฐานข้อมูลด้วย PostgreSQL FORCE-RLS', 'แยกหน้าจอ SCADA เรียบง่ายให้ผู้ควบคุม และเครื่องมือ IT-APM ให้ผู้ดูแล'],
    },
  ],
  connectH: 'เริ่มใช้งานบนหน้างานจริง', connectEm: 'ใน 4 ขั้นตอน',
  connectP: 'เลือกเทมเพลตอุตสาหกรรมหรือสแกนแท็กจาก PLC โดยตรง หน้าภาพรวมจะปรับแผงข้อมูลตามแท็กจริงของโรงงานคุณโดยอัตโนมัติ',
  steps: [
    { n: '01', t: 'เข้าสู่ระบบองค์กรของคุณ', d: 'ใช้ SSO ของบริษัท Google, Microsoft หรือบัญชีที่ผู้ดูแลออกให้ โดยแยกข้อมูลแต่ละองค์กรระดับฐานข้อมูล', where: '/signin' },
    { n: '02', t: 'ลงทะเบียน Edge Gateway', d: 'สร้างรหัสลงทะเบียนแบบใช้ครั้งเดียวในหน้าการเชื่อมต่อ แล้วรัน edge-bridge ข้าง PLC ของคุณ', where: 'การเชื่อมต่อ → เกตเวย์' },
    { n: '03', t: 'เลือกเทมเพลตหรือสแกนแท็ก PLC', d: 'เลือกจาก 6 เทมเพลตอุตสาหกรรม (คัดแยก, CNC, บรรจุภัณฑ์, ชิลเลอร์/บอยเลอร์, ปั๊มน้ำ, พลังงาน) วาง CSV หรือสแกน OPC UA', where: 'การเชื่อมต่อ → แหล่งข้อมูล' },
    { n: '04', t: 'เฝ้าระวัง แจ้งเตือน และสั่งงาน', d: 'แถบ Moving Analog Indicators เทรนด์ กฎแจ้งเตือน สมุดส่งกะ และการสั่งงาน PLC พร้อมทำงานทันที', where: 'ภาพรวม' },
  ],
  startH: 'พร้อมรวมทุกไลน์ผลิตไว้ในคอนโซลเดียวหรือยัง',
  startP: 'เข้าสู่ระบบเพื่อดูไลน์เดโมแบบสด หรือเริ่มเชื่อมต่อเกตเวย์ตัวแรกของโรงงานคุณ',
  startBtn: 'เข้าสู่ระบบ', startGhost: 'ดูขั้นตอนเชื่อมต่อ',
  tokenPh: 'Access token', tokenEnter: 'เข้าสู่ระบบ', tokenBusy: 'กำลังเข้าสู่ระบบ…', tokenErr: 'โทเคนไม่ถูกต้อง กรุณาตรวจสอบแล้วลองใหม่',
  startR: 'สำหรับนักพัฒนา: วาง dev token เพื่อเข้าคอนโซลได้ทันที',
  faqH: 'คำถามที่พบบ่อย',
  faq: [
    { q: 'ใช้ได้เฉพาะโรงงานปูนหรือโรงคัดแยกเท่านั้นหรือเปล่า', a: 'ไม่ใช่ครับ ระบบหลังบ้าน เกตเวย์ และเอนจิน 3D/2D ออกแบบให้รองรับหลายอุตสาหกรรม อัปโหลดไฟล์ .glb ของโรงงานไหนก็ได้ เลือกเทมเพลต 6 อุตสาหกรรม หรือนำเข้าแท็ก PLC เองได้ โดยหน้าภาพรวมจะปรับตามแท็กจริงอัตโนมัติ' },
    { q: 'รองรับ PLC และโปรโตคอลอะไรบ้าง', a: 'รองรับ Modbus TCP, Siemens S7 (S7-1200/1500) และ OPC UA ผ่านเกตเวย์ตัวเดียว รวมถึง Factory I/O และตัวจำลองสำหรับการฝึกอบรม' },
    { q: 'การสั่งเขียนค่าลง PLC ปลอดภัยแค่ไหน', a: 'ต้องกำหนดแท็กเป็นแบบเขียนได้ ตรวจสิทธิ์ตามพื้นที่ ตรวจช่วงค่า min/max และ rate limit ให้ผู้ควบคุมยืนยันเหตุผล (และ MFA เมื่อเปิดใช้) แล้วบันทึกในประวัติ Audit แบบ SHA-256' },
    { q: 'ติดตั้งแบบ On-Premise ในโรงงานหรือรันหลายสาขาได้ไหม', a: 'ได้ทั้งคู่ครับ รันออฟไลน์บนเครื่องในโรงงานด้วย Docker Compose หรือรันศูนย์กลางข้ามหลายโรงงานผ่าน Cloudflare WSS โดยไม่ต้องเปิดพอร์ตขาเข้า' },
  ],
  foot: [
    { h: 'แพลตฟอร์ม', links: [{ t: 'ความสามารถ', href: '#capabilities' }, { t: 'กลุ่มโรงงาน', href: '#use-cases' }, { t: 'สถาปัตยกรรม', href: '#ethos' }] },
    { h: 'การเริ่มต้น', links: [{ t: 'เชื่อมต่อ 4 ขั้นตอน', href: '#connect' }, { t: 'คำถามที่พบบ่อย', href: '#faq' }, { t: 'สถานะระบบ', href: '/status' }] },
    { h: 'เข้าใช้งาน', links: [{ t: 'เข้าสู่ระบบ', href: '/signin' }, { t: 'สถานะบริการ', href: '/status' }] },
  ],
  made: 'แพลตฟอร์มควบคุมการผลิตสำหรับโรงงานอุตสาหกรรม', rights: 'vissointan · Multi-Factory SCADA & Digital Twin', tz: 'เวลากรุงเทพฯ',
};

const PROTOCOLS = ['Modbus TCP', 'Siemens S7', 'OPC UA', 'MQTT · TLS', 'Factory I/O', 'WebSocket'];

function HxLink({ children, variant, className = '', to, ...rest }:
  React.AnchorHTMLAttributes<HTMLAnchorElement> & { variant?: 'lg' | 'ghost' | 'sm'; to?: string }) {
  const cls = `cs-btn ${variant ? `cs-btn-${variant}` : ''} ${className}`;
  return to ? <Link to={to} className={cls}>{children}</Link> : <a {...rest} className={cls}>{children}</a>;
}

function Go({ href, className, children, onClick }: { href: string; className?: string; children: React.ReactNode; onClick?: () => void }) {
  return href.startsWith('#')
    ? <a href={href} className={className} onClick={onClick}>{children}</a>
    : <Link to={href} className={className} onClick={onClick}>{children}</Link>;
}

function hasWebGL(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

export function Landing() {
  const navigate = useNavigate();
  const { i18n } = useTranslation();
  const th = i18n.language === 'th';
  const c = th ? TH : EN;
  const cfg = authConfig();
  const showToken = import.meta.env.DEV && !!cfg?.dev_tokens;
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [menu, setMenu] = useState(false);
  const [faq, setFaq] = useState<number | null>(0);
  const [gl] = useState(hasWebGL);
  const [counts, setCounts] = useState<[number, number]>([0, 0]);
  const [clock, setClock] = useState('');

  useEffect(() => {
    const f = () => setClock(new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
    }).format(new Date()));
    f();
    const id = window.setInterval(f, 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const els = Array.from(document.querySelectorAll('[data-reveal]'));
    if (!('IntersectionObserver' in window)) {
      els.forEach((el) => el.classList.add('cs-in'));
      return;
    }
    const io = new IntersectionObserver((ents) => {
      ents.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('cs-in'); io.unobserve(e.target); } });
    }, { threshold: 0.12 });
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [th]);

  const enter = async () => {
    const tok = token.trim();
    if (!tok || busy) return;
    setBusy(true);
    setSessionToken(tok);
    try {
      await api.me();
      signIn(tok);
      navigate('/');
    } catch {
      setSessionToken('');
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  const langToggle = (
    <span className="vz-lang" role="group" aria-label="Language">
      <button type="button" lang="en" aria-pressed={!th} onClick={() => setLang('en')}>EN</button>
      <button type="button" lang="th" aria-pressed={th} onClick={() => setLang('th')}>TH</button>
    </span>
  );

  return (
    <div className="landing-root" lang={th ? 'th' : 'en'}>
      {/* ---------- clean sticky nav ---------- */}
      <nav className="cs-nav" aria-label="Main">
        <div className="cs-nav-inner">
          <Link to="/" className="cs-logo vz-logo"><img src="/logo-192.png" alt="" />vissointan</Link>
          <div className="cs-nav-l">
            {c.nav.map((item) => (
              <a key={item.href} href={item.href} className="cs-navlink">{item.label}</a>
            ))}
          </div>
          <div className="cs-nav-r">
            {langToggle}
            <Link to="/signin" className="cs-login">{c.login}</Link>
            <HxLink to="/signin" variant="sm" className="cs-nav-cta">{c.start}</HxLink>
            <button type="button" className="cs-burger" aria-label="Menu" aria-expanded={menu} onClick={() => setMenu(!menu)}>
              <span /><span />
            </button>
          </div>
        </div>
      </nav>

      {menu && (
        <div className="cs-mnav" role="dialog" aria-modal="true">
          <div className="cs-mnav-head">
            <span className="cs-logo vz-logo"><img src="/logo-192.png" alt="" />vissointan</span>
            <button type="button" className="cs-burger is-x" aria-label="Close" onClick={() => setMenu(false)}>✕</button>
          </div>
          <div className="cs-mnav-scroll">
            <div className="cs-mnav-group">
              {c.nav.map((item) => (
                <a key={item.href} href={item.href} className="cs-mnav-item" onClick={() => setMenu(false)}>{item.label}</a>
              ))}
            </div>
            <div className="cs-mnav-group">
              {langToggle}
              <Link to="/signin" className="cs-mnav-item" onClick={() => setMenu(false)}>{c.login}</Link>
            </div>
          </div>
        </div>
      )}

      {/* ---------- 1. hero + live 3D twin ---------- */}
      <header className="hx-hero">
        <div className="hx-hero-inner">
          <h1 className="hx-h1" data-reveal>
            {c.h1a}<br />
            <em>{c.h1b}</em>
          </h1>
          <p className="hx-hero-sub" data-reveal>{c.sub}</p>
          <div className="hx-hero-cta" data-reveal>
            <HxLink to="/signin">{c.ctaPrimary}</HxLink>
            <HxLink href="#connect" variant="ghost">{c.ctaSecondary}</HxLink>
          </div>

          <figure className="vz-stage" data-reveal>
            <div className="vz-stage-art">
              <HeroVector title={c.twin.title} />
              {gl && (
                <TwinBoundary>
                  <Suspense fallback={null}>
                    <HeroLine3D
                      key="day"
                      labels={{ motor: c.twin.motor, vision: c.twin.vision, gravel: c.twin.gravel, sand: c.twin.sand }}
                      onCount={(g, s) => setCounts([g, s])}
                    />
                  </Suspense>
                </TwinBoundary>
              )}
            </div>
            <figcaption className="vz-stage-bar mono">
              <span className="vz-live"><i aria-hidden />LIVE · DEMO TWIN</span>
              <span>{c.twin.gravel}: <b>{counts[0]}</b></span>
              <span>{c.twin.sand}: <b>{counts[1]}</b></span>
              <span className="vz-stage-hint">{gl ? c.twin.hint : c.twin.counted}</span>
            </figcaption>
          </figure>
        </div>
      </header>

      {/* ---------- 2. industrial protocols strip ---------- */}
      <section className="cs-trust" data-reveal>
        <p className="cs-trust-label mono">{c.protoLabel}</p>
        <div className="vz-proto">
          {PROTOCOLS.map((name) => (
            <div key={name} className="vz-proto-cell">
              <span className="mono">{name}</span>
            </div>
          ))}
        </div>
      </section>

      {/* ---------- 3. interactive capability showcase ---------- */}
      <div id="capabilities">
        <LandingShowcase lang={th ? 'th' : 'en'} />
      </div>

      {/* ---------- 4. multi-factory use cases + open/zero-trust ethos ---------- */}
      <section className="cs-sec hx-uc" id="use-cases">
        <div className="hx-uc-inner" data-reveal>
          <div className="hx-uc-head">
            <h2 className="hx-uc-h2"><span>{c.ucH}</span><em>{c.ucEm}</em></h2>
          </div>
          <div className="hx-uc-rows">
            {c.uc.map((u) => (
              <a key={u.t} href="#connect" className="hx-uc-row">
                <i className="hx-uc-ic" aria-hidden><HxIcon d={I[u.ic]} size={20} /></i>
                <div className="hx-uc-txt">
                  <h3>{u.t}</h3>
                  <p>{u.d}</p>
                </div>
                <HxIcon d={I.arrowTR} size={15} className="hx-uc-arrow" />
              </a>
            ))}
          </div>
        </div>
      </section>

      <section className="cs-sec hx-ethos" id="ethos">
        <div className="hx-ethos-grid">
          {c.ethos.map((e, i) => (
            <div key={e.tag} className="hx-ethos-card" data-reveal>
              <span className="hx-tag mono">{e.tag}</span>
              <i className="vz-ethos-ic" aria-hidden><HxIcon d={i === 0 ? I.plug : I.shield} size={24} /></i>
              <h3>{e.h}</h3>
              <p>{e.p}</p>
              <ul>{e.list.map((li) => <li key={li}>{li}</li>)}</ul>
            </div>
          ))}
        </div>
      </section>

      {/* ---------- 5. 4-step connect + get started ---------- */}
      <section className="cs-sec vz-connect" id="connect">
        <h2 className="cs-h2" data-reveal>{phrases(c.connectH)}<br /><em>{c.connectEm}</em></h2>
        <p className="cs-sub2" data-reveal>{c.connectP}</p>
        <ol className="vz-steps" data-reveal>
          {c.steps.map((s) => (
            <li key={s.n} className="vz-step">
              <span className="vz-step-n mono">{s.n}</span>
              <h3>{s.t}</h3>
              <p>{s.d}</p>
              <span className="vz-step-where mono">{s.where}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className="hx-start" id="enter">
        <div className={`hx-start-row${showToken ? '' : ' is-solo'}`} data-reveal>
          <div className="hx-start-l">
            <h3>{c.startH}</h3>
            <p>{c.startP}</p>
            <div className="hx-start-btns">
              <HxLink to="/signin">{c.startBtn}</HxLink>
              <HxLink href="#connect" variant="ghost">{c.startGhost}</HxLink>
            </div>
          </div>
          {showToken && (
            <div className="hx-start-r">
              <p>{c.startR}</p>
              <form className="cs-token" onSubmit={(e) => { e.preventDefault(); void enter(); }}>
                <input
                  value={token}
                  onChange={(e) => { setToken(e.target.value); setFailed(false); }}
                  placeholder={c.tokenPhDev}
                  aria-label={c.tokenPh}
                  autoComplete="off"
                  spellCheck={false}
                />
                <button type="submit" className="cs-btn cs-btn-sm" disabled={!token.trim() || busy}>
                  {busy ? c.tokenBusy : c.tokenEnter}
                </button>
              </form>
              {failed && <p className="cs-token-err" role="alert">{c.tokenErr}</p>}
            </div>
          )}
        </div>
      </section>

      {/* ---------- 6. FAQ + footer ---------- */}
      <section className="cs-sec cs-faq" id="faq">
        <h2 className="cs-h2" data-reveal>{phrases(c.faqH)}</h2>
        <div className="cs-faq-list" data-reveal>
          {c.faq.map((f, i) => (
            <div key={f.q} className={`cs-faq-item${faq === i ? ' is-open' : ''}`}>
              <h3>
                <button type="button" aria-expanded={faq === i} onClick={() => setFaq(faq === i ? null : i)}>
                  <span>{f.q}</span>
                  <HxIcon d={I.chevron} size={15} className="cs-faq-chev" />
                </button>
              </h3>
              {faq === i && <div className="cs-faq-a"><p>{f.a}</p></div>}
            </div>
          ))}
        </div>
      </section>

      <footer className="cs-foot">
        <div className="cs-foot-inner">
          <div className="cs-foot-brand">
            <span className="cs-logo vz-logo"><img src="/logo-192.png" alt="" />vissointan</span>
            <span className="cs-foot-made">{c.made}</span>
            <span className="hx-clock mono" aria-label={c.tz}>{clock} ICT</span>
          </div>
          {c.foot.map((col) => (
            <div key={col.h} className="cs-foot-col">
              <h4 className="mono">{col.h}</h4>
              {col.links.map((l) => <Go key={l.t} href={l.href}>{l.t}</Go>)}
            </div>
          ))}
        </div>
        <div className="cs-foot-bottom">
          <span>{c.rights}</span>
          <div>
            <Link to="/status">Status</Link>
            <Link to="/signin">{c.login}</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
