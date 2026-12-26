// Modular 3D equipment kit + per-site persistence for customizing / extending
// the 3D Digital Twin yard ("ปั้นเพิ่มหรือแต่งได้") without touching the base .glb.

export type PropAnim = 'none' | 'spin' | 'oscillate' | 'piston' | 'vibrate' | 'pulse';

export interface KitItem {
  id: string;
  label: string;
  labelTh: string;
  file: string;
  defaultAnim: PropAnim;
  defaultScale: number;
  category: 'robotics' | 'conveying' | 'process' | 'vision';
}

export const KIT_CATALOG: readonly KitItem[] = [
  { id: 'robot-arm-a', label: '6-Axis Robot Arm', labelTh: 'แขนกล 6 แกน', file: '/models/kit/robot-arm-a.glb', defaultAnim: 'oscillate', defaultScale: 1.8, category: 'robotics' },
  { id: 'conveyor-long', label: 'Belt Conveyor', labelTh: 'สายพานลำเลียง', file: '/models/kit/conveyor-long.glb', defaultAnim: 'pulse', defaultScale: 2.0, category: 'conveying' },
  { id: 'hopper-high-round', label: 'Material Silo / Hopper', labelTh: 'ไซโล / ถังวัตถุดิบ', file: '/models/kit/hopper-high-round.glb', defaultAnim: 'none', defaultScale: 2.0, category: 'process' },
  { id: 'scanner-high', label: 'Vision AI Gantry', labelTh: 'ซุ้มกล้อง Vision AI', file: '/models/kit/scanner-high.glb', defaultAnim: 'pulse', defaultScale: 1.9, category: 'vision' },
  { id: 'piston-round', label: 'Hydraulic Piston', labelTh: 'กระบอกไฮดรอลิก', file: '/models/kit/piston-round.glb', defaultAnim: 'piston', defaultScale: 1.8, category: 'process' },
  { id: 'pipe-large-valve', label: 'Process Control Valve', labelTh: 'วาล์วควบคุมท่อ', file: '/models/kit/pipe-large-valve.glb', defaultAnim: 'spin', defaultScale: 1.8, category: 'process' },
  { id: 'machine-window', label: 'CNC / Machine Cell', labelTh: 'ตู้เครื่องจักร CNC', file: '/models/kit/machine-window.glb', defaultAnim: 'vibrate', defaultScale: 2.0, category: 'process' },
  { id: 'crane-magnet', label: 'Overhead Crane', labelTh: 'เครนยกวัตถุดิบ', file: '/models/kit/crane-magnet.glb', defaultAnim: 'oscillate', defaultScale: 2.1, category: 'conveying' },
  { id: 'warning-orange', label: 'Andon Beacon', labelTh: 'ไฟสัญญาณ Andon', file: '/models/kit/warning-orange.glb', defaultAnim: 'spin', defaultScale: 1.6, category: 'vision' },
];

export interface CustomProp {
  id: string;
  kitId: string;
  label: string;
  x: number;
  y: number;
  z: number;
  rotY: number;   // degrees 0..360
  scale: number;  // 0.4..5
  anim: PropAnim;
  speed: number;  // 0.25..4
  tag?: string;
}

const KEY_PREFIX = 'wds.twin.props.v1:';

export function makeProp(kitId: string, existingCount: number): CustomProp {
  const item = KIT_CATALOG.find((k) => k.id === kitId) ?? KIT_CATALOG[0];
  // Place new props cleanly on the front-center concrete apron visible in the default isometric camera
  const col = existingCount % 4;
  const row = Math.floor(existingCount / 4);
  return {
    id: `prop-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    kitId: item.id,
    label: `${item.label} ${existingCount + 1}`,
    x: Number((-2.5 + col * 2.6).toFixed(1)),
    y: 0,
    z: Number((4.8 + row * 2.4).toFixed(1)),
    rotY: 0,
    scale: item.defaultScale,
    anim: item.defaultAnim,
    speed: 1,
  };
}

export function loadCustomProps(siteKey: string): CustomProp[] {
  try {
    const raw = localStorage.getItem(`${KEY_PREFIX}${siteKey || 'default'}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => x && typeof x.id === 'string' && typeof x.kitId === 'string') : [];
  } catch {
    return [];
  }
}

export function saveCustomProps(siteKey: string, props: CustomProp[]): void {
  try {
    localStorage.setItem(`${KEY_PREFIX}${siteKey || 'default'}`, JSON.stringify(props));
  } catch {
    /* quota/private mode */
  }
}
