// Plant Status Hero Strip — operational status pill, authoritative severity
// filter tiles, auto-adapting ISA-101 Moving Analog Indicators over live tags,
// quick shift links (/production/handovers, /decisions), and open alarms.

import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { AlertOctagon, AlertTriangle, ClipboardList, GitBranch, Info, type LucideIcon } from 'lucide-react';
import { live } from '../../lib/live';
import { useStore } from '../../lib/hooks';
import { fmtAge } from '../../lib/format';
import { shortName } from '../../lib/plant';
import { normSeverity, type Severity } from '../../shared/ui/severity';
import { evaluateMai, MovingAnalogBar } from '../../shared/ui/MovingAnalogBar';
import type { Limit } from '../trends/viz';
import { isConcreteSite } from './model';

const SEVS: { sev: Severity; icon: LucideIcon; color: string; key: string }[] = [
  { sev: 'critical', icon: AlertOctagon, color: 'var(--hm-crit)', key: 'sevCritical' },
  { sev: 'warning', icon: AlertTriangle, color: 'var(--color-caution-ink)', key: 'sevWarning' },
  { sev: 'info', icon: Info, color: 'var(--hm-accent-ink)', key: 'sevInfo' },
];
const TOP_N = 3;
const RANK: Record<Severity, number> = { critical: 0, warning: 1, info: 2 };

// Demo concrete-batching plant tags aligned strictly with backend/alarm_rules.yaml
// (idle 0 A / 0 bar and full 100% bins are normal operating states — zero nuisance WARN!)
const CONCRETE_MAI = [
  { key: 'maiMixer', tag: 'plant1.batch.mix.mixer1.current_a', unit: 'A', decimals: 1, min: 0, max: 140, normalMin: 0, normalMax: 95, critHigh: 105 },
  { key: 'maiSilo', tag: 'plant1.batch.cem.silo1.level_pct', unit: '%', decimals: 0, min: 0, max: 100, normalMin: 20, normalMax: 100, critLow: 10 },
  { key: 'maiBin', tag: 'plant1.batch.agg.bin1.level_pct', unit: '%', decimals: 0, min: 0, max: 100, normalMin: 20, normalMax: 100, critLow: 15 },
  { key: 'maiBlower', tag: 'plant1.batch.air.blower1.pressure_bar', unit: 'bar', decimals: 2, min: 0, max: 1.4, normalMin: 0, normalMax: 0.85, critHigh: 1.0 },
  { key: 'maiRate', tag: 'plant1.batch.plant.production.rate_m3h', unit: 'm³/h', decimals: 1, min: 0, max: 120, normalMin: 0, normalMax: 110 },
] as const;

interface ResolvedMai {
  label: string;
  tag: string;
  unit: string;
  decimals: number;
  value: number | null;
  min: number;
  max: number;
  normalMin: number;
  normalMax: number;
  critLow?: number;
  critHigh?: number;
}

function buildGenericMais(limits?: Map<string, Limit[]>): ResolvedMai[] {
  const candidates = live.tags
    .map((info) => {
      const tv = live.latest.get(info.name);
      const num = tv && tv.q !== 'bad' && tv.q !== 'stale' && typeof tv.v === 'number' ? tv.v : null;
      return { info, num, hasLimits: (limits?.get(info.name)?.length ?? 0) > 0 };
    })
    .filter((x) => x.num !== null || x.hasLimits)
    .sort((a, b) => Number(b.hasLimits) - Number(a.hasLimits) || Number(b.num !== null) - Number(a.num !== null))
    .slice(0, 5);

  return candidates.map(({ info, num }) => {
    const tagLimits = limits?.get(info.name) ?? [];
    const hiCrit = tagLimits.find((l) => l.severity === 'critical' && (l.kind === 'hi' || l.kind === 'hihi'))?.v;
    const hiWarn = tagLimits.find((l) => l.severity === 'warning' && (l.kind === 'hi' || l.kind === 'hihi'))?.v;
    const loCrit = tagLimits.find((l) => l.severity === 'critical' && (l.kind === 'lo' || l.kind === 'lolo'))?.v;
    const loWarn = tagLimits.find((l) => l.severity === 'warning' && (l.kind === 'lo' || l.kind === 'lolo'))?.v;
    const isPct = info.unit === '%';
    const refMax = Math.max(hiCrit ?? 0, hiWarn ?? 0, num ?? 0, isPct ? 100 : 10);
    const min = isPct ? 0 : Math.min(0, loCrit ?? 0, loWarn ?? 0, num ?? 0);
    const max = isPct ? 100 : Math.ceil(refMax * 1.25);
    const normalMin = loWarn ?? loCrit ?? (isPct ? 15 : min);
    const normalMax = hiWarn ?? (hiCrit != null ? Number((hiCrit * 0.9).toFixed(1)) : isPct ? 90 : Number((max * 0.85).toFixed(1)));
    return {
      label: shortName(info.name),
      tag: info.name,
      unit: info.unit ?? '',
      decimals: isPct ? 0 : 1,
      value: num,
      min,
      max,
      normalMin,
      normalMax,
      critLow: loCrit,
      critHigh: hiCrit,
    };
  });
}

export function Attention({
  sev, onSev, abnormalOnly = false, limits,
}: {
  sev: string; onSev: (s: string) => void; abnormalOnly?: boolean; limits?: Map<string, Limit[]>;
}) {
  const { t } = useTranslation();
  useStore(() => live.alarmRev);
  useStore(() => live.version);
  useStore(() => live.tagRev);
  const open = live.alarms.filter((a) => a.state !== 'cleared');
  const count = (s: Severity) => open.filter((a) => normSeverity(a.severity) === s).length;
  const critCount = count('critical');
  const warnCount = count('warning');
  const top = [...open]
    .sort((a, b) => RANK[normSeverity(a.severity)] - RANK[normSeverity(b.severity)] || Date.parse(b.ts) - Date.parse(a.ts))
    .slice(0, TOP_N);

  const statusTone = open.length === 0 ? 'is-ok' : critCount > 0 ? 'is-crit' : warnCount > 0 ? 'is-warn' : 'is-info';
  const StatusIcon = critCount > 0 ? AlertOctagon : warnCount > 0 ? AlertTriangle : Info;

  const baseMai: ResolvedMai[] = isConcreteSite(live.tags)
    ? CONCRETE_MAI.map((m) => {
        const tv = live.latest.get(m.tag);
        const num = tv && tv.q !== 'bad' && tv.q !== 'stale' && typeof tv.v === 'number' ? tv.v : null;
        return {
          label: t(`home.${m.key}`),
          tag: m.tag,
          unit: m.unit,
          decimals: m.decimals,
          value: num,
          min: m.min,
          max: m.max,
          normalMin: m.normalMin,
          normalMax: m.normalMax,
          critLow: 'critLow' in m ? m.critLow : undefined,
          critHigh: 'critHigh' in m ? m.critHigh : undefined,
        };
      })
    : buildGenericMais(limits);

  const maiItems = baseMai.map((m) => ({ ...m, state: evaluateMai(m).state }));
  const shownMai = abnormalOnly ? maiItems.filter((m) => m.state === 'warning' || m.state === 'critical') : maiItems;

  return (
    <section className="hm-attn" aria-label={t('home.attention')}>
      <div className="hm-attn-row">
        <div className="hm-hero-lead">
          <span className={`hm-status-pill ${statusTone}`} role="status">
            {open.length === 0 ? (
              <>
                <span className="hm-hb-dot" aria-hidden="true" />
                <span>{t('home.allClear')}</span>
              </>
            ) : (
              <>
                <StatusIcon size={15} aria-hidden="true" />
                <span>{t('shell.alarmsButton', { count: open.length })}</span>
              </>
            )}
          </span>

          <div className="hm-tiles" role="group" aria-label={t('home.lineHealth')}>
            {SEVS.map(({ sev: s, icon: I, color, key }) => {
              const n = count(s);
              return (
                <button
                  key={s}
                  type="button"
                  className={`hm-tile ${n > 0 ? 'has-count' : ''}`}
                  aria-pressed={sev === s}
                  onClick={() => onSev(sev === s ? 'all' : s)}
                  style={{ '--tc': n > 0 ? color : 'var(--hm-ink3)' } as React.CSSProperties}
                >
                  <I size={15} aria-hidden="true" />
                  <span className="hm-tile-n">{n}</span>
                  <span className="hm-tile-l">{t(`home.${key}`)}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="hm-shift-links">
          <Link to="/decisions" className="hm-btn sm">
            <GitBranch size={14} aria-hidden="true" />{t('home.decisionsLink')}
          </Link>
          <Link to="/production/handovers" className="hm-btn sm">
            <ClipboardList size={14} aria-hidden="true" />{t('home.handoversLink')}
          </Link>
        </div>

        {top.length > 0 && (
          <ul className="hm-needs" aria-label={t('home.needsFirst')}>
            {top.map((a) => {
              const s = normSeverity(a.severity);
              return (
                <li key={a.id}>
                  <Link to={`/alarms/${encodeURIComponent(String(a.id))}`} className="hm-need">
                    <span className={`hm-need-dot is-${s}`} aria-hidden="true" />
                    <span className="hm-need-r">{a.rule}</span>
                    <span className="hm-need-t">{a.tag} · {fmtAge(a.ts)}</span>
                    <span className="hm-need-go">{t('home.review')}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {shownMai.length > 0 ? (
        <div className="hm-mai-grid" aria-label={t('home.grpReadings')}>
          {shownMai.map((m) => (
            <MovingAnalogBar
              key={m.tag}
              label={m.label}
              tag={m.tag}
              unit={m.unit}
              decimals={m.decimals}
              value={m.value}
              min={m.min}
              max={m.max}
              normalMin={m.normalMin}
              normalMax={m.normalMax}
              critLow={m.critLow}
              critHigh={m.critHigh}
              to={`/trends?tag=${encodeURIComponent(m.tag)}`}
            />
          ))}
        </div>
      ) : (
        <p className="hm-mai-clear" role="status">{t('home.abnormalClear')}</p>
      )}
    </section>
  );
}
