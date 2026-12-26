// Multi-industry data-source templates: one-click recipes for common factory
// archetypes (sorting, CNC machining, packaging, HVAC/boiler, water pumping,
// and energy metering). Pure data resolved by apply.ts.

import type { SourceTemplate, TagDraft } from './logic';

const mk = (
  line: string,
  device: string,
  signal: string,
  address: string,
  over: Partial<TagDraft> = {},
): TagDraft => ({
  line, device, signal, address, type: 'number', unit: '', writable: false, min: null, max: null, scale: null, ...over,
});

export const factoryioSorting: SourceTemplate = {
  id: 'factoryioSorting',
  source: { name: 'Factory I/O - Sorting', protocol: 'modbus', connection: { host: 'host.docker.internal', port: 502, unit_id: 1 }, poll_ms: 1000 },
  tags: [
    mk('sort', 'motor1', 'running', '%QX0.0', { type: 'bool', writable: true }),
    mk('sort', 'motor1', 'speed_sp', '%QW2', { unit: 'Hz', writable: true, scale: 0.1, min: 0, max: 60 }),
    mk('sort', 'conv1', 'speed_mps', '%IW4', { unit: 'm/s', scale: 0.01 }),
    mk('sort', 'conv1', 'temp_c', '%IW6', { unit: 'degC', scale: 0.1 }),
    mk('sort', 'bin1', 'level_pct', '%IW8', { unit: '%' }),
    mk('sort', 'cam1', 'gravel_ratio', '%IW10', { scale: 0.001 }),
    mk('sort', 'pusher1', 'extend', '%QX0.1', { type: 'bool', writable: true }),
  ],
  dashboardTemplateId: 'processMetrics',
  rules: [
    { name: 'Belt temperature high', path: 'sort/conv1/temp_c', kind: 'hi', threshold: 75, severity: 'critical' },
    { name: 'Bin nearly full', path: 'sort/bin1/level_pct', kind: 'hi', threshold: 90, severity: 'warning' },
  ],
};

export const cncMachining: SourceTemplate = {
  id: 'cncMachining',
  source: { name: 'CNC Machining Cell (OPC UA)', protocol: 'opcua', connection: { endpoint: 'opc.tcp://192.168.1.50:4840', security: 'none', auth: 'anonymous' }, poll_ms: 1000 },
  tags: [
    mk('cnc', 'cell1', 'running', 'ns=2;s=CNC1.Running', { type: 'bool', writable: true }),
    mk('cnc', 'spindle1', 'rpm', 'ns=2;s=CNC1.SpindleRPM', { unit: 'rpm' }),
    mk('cnc', 'spindle1', 'load_pct', 'ns=2;s=CNC1.SpindleLoad', { unit: '%' }),
    mk('cnc', 'coolant1', 'temp_c', 'ns=2;s=CNC1.CoolantTemp', { unit: 'degC' }),
    mk('cnc', 'axis1', 'feed_mm_min', 'ns=2;s=CNC1.FeedRate', { unit: 'mm/min' }),
    mk('cnc', 'cell1', 'cycle_count', 'ns=2;s=CNC1.Cycles', { unit: 'pcs' }),
  ],
  dashboardTemplateId: 'processMetrics',
  rules: [
    { name: 'Spindle overload', path: 'cnc/spindle1/load_pct', kind: 'hi', threshold: 90, severity: 'critical' },
    { name: 'Coolant temperature high', path: 'cnc/coolant1/temp_c', kind: 'hi', threshold: 45, severity: 'warning' },
  ],
};

export const packagingLine: SourceTemplate = {
  id: 'packagingLine',
  source: { name: 'Packaging & Bottling Line', protocol: 'modbus', connection: { host: '192.168.1.60', port: 502, unit_id: 1 }, poll_ms: 1000 },
  tags: [
    mk('pack', 'line1', 'running', '%QX0.0', { type: 'bool', writable: true }),
    mk('pack', 'line1', 'speed_ppm', '40001', { unit: 'pcs/min', writable: true, min: 0, max: 120 }),
    mk('pack', 'sealer1', 'temp_c', '30001', { unit: 'degC', scale: 0.1 }),
    mk('pack', 'pneumatic1', 'pressure_bar', '30002', { unit: 'bar', scale: 0.01 }),
    mk('pack', 'line1', 'reject_count', '30003', { unit: 'pcs' }),
  ],
  dashboardTemplateId: 'processMetrics',
  rules: [
    { name: 'Sealer over-temperature', path: 'pack/sealer1/temp_c', kind: 'hi', threshold: 210, severity: 'critical' },
    { name: 'Air pressure low', path: 'pack/pneumatic1/pressure_bar', kind: 'lo', threshold: 4.5, severity: 'warning' },
  ],
};

export const hvacUtilities: SourceTemplate = {
  id: 'hvacUtilities',
  source: { name: 'Boiler & Chiller Utilities', protocol: 'modbus', connection: { host: '192.168.1.70', port: 502, unit_id: 1 }, poll_ms: 2000 },
  tags: [
    mk('util', 'chiller1', 'running', '%QX0.0', { type: 'bool', writable: true }),
    mk('util', 'chiller1', 'supply_c', '30001', { unit: 'degC', scale: 0.1 }),
    mk('util', 'chiller1', 'return_c', '30002', { unit: 'degC', scale: 0.1 }),
    mk('util', 'boiler1', 'pressure_bar', '30003', { unit: 'bar', scale: 0.01 }),
    mk('util', 'chiller1', 'flow_m3h', '30004', { unit: 'm3/h', scale: 0.1 }),
  ],
  dashboardTemplateId: 'processMetrics',
  rules: [
    { name: 'Boiler pressure high', path: 'util/boiler1/pressure_bar', kind: 'hi', threshold: 8.5, severity: 'critical' },
    { name: 'Chilled supply warm', path: 'util/chiller1/supply_c', kind: 'hi', threshold: 12, severity: 'warning' },
  ],
};

export const waterPumpStation: SourceTemplate = {
  id: 'waterPumpStation',
  source: { name: 'Water & Pump Station', protocol: 'modbus', connection: { host: '192.168.1.80', port: 502, unit_id: 1 }, poll_ms: 2000 },
  tags: [
    mk('water', 'pump1', 'running', '%QX0.0', { type: 'bool', writable: true }),
    mk('water', 'pump2', 'running', '%QX0.1', { type: 'bool', writable: true }),
    mk('water', 'sump1', 'level_pct', '30001', { unit: '%', scale: 0.1 }),
    mk('water', 'header1', 'pressure_bar', '30002', { unit: 'bar', scale: 0.01 }),
    mk('water', 'header1', 'flow_m3h', '30003', { unit: 'm3/h', scale: 0.1 }),
  ],
  dashboardTemplateId: 'processMetrics',
  rules: [
    { name: 'Sump high level', path: 'water/sump1/level_pct', kind: 'hi', threshold: 85, severity: 'critical' },
    { name: 'Discharge pressure low', path: 'water/header1/pressure_bar', kind: 'lo', threshold: 1.5, severity: 'warning' },
  ],
};

export const energySubstation: SourceTemplate = {
  id: 'energySubstation',
  source: { name: 'Substation & Energy Meter', protocol: 'modbus', connection: { host: '192.168.1.90', port: 502, unit_id: 1 }, poll_ms: 2000 },
  tags: [
    mk('power', 'meter1', 'active_kw', '30001', { unit: 'kW', scale: 0.1 }),
    mk('power', 'meter1', 'energy_kwh', '30002', { unit: 'kWh' }),
    mk('power', 'meter1', 'power_factor', '30003', { scale: 0.001 }),
    mk('power', 'meter1', 'voltage_v', '30004', { unit: 'V', scale: 0.1 }),
    mk('power', 'meter1', 'current_a', '30005', { unit: 'A', scale: 0.1 }),
  ],
  dashboardTemplateId: 'processMetrics',
  rules: [
    { name: 'Peak demand high', path: 'power/meter1/active_kw', kind: 'hi', threshold: 450, severity: 'warning' },
    { name: 'Power factor low', path: 'power/meter1/power_factor', kind: 'lo', threshold: 0.85, severity: 'warning' },
  ],
};

export const TEMPLATES: SourceTemplate[] = [
  factoryioSorting,
  cncMachining,
  packagingLine,
  hvacUtilities,
  waterPumpStation,
  energySubstation,
];
