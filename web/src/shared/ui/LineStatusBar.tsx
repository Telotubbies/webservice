// Line status header — the one answer to "is the line running?". Computed
// from feed state and sample age, never asserted: a dead feed or an old
// sample reads as "data not current", not as the last known value.

import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { live, STALE_MS } from '../../lib/live';
import { useNow, useStore } from '../../lib/hooks';
import { T } from '../../lib/plant';
import { fmtAge } from '../../lib/format';
import { useAlarms } from '../../features/alarms/alarms';
import { Icon } from './Icon';
import { VERDICT_GLYPH as GLYPH, VERDICT_TONE as TONE, lineVerdict } from './lineVerdict';

export function LineStatusBar() {
  const { t } = useTranslation();
  const now = useNow();
  useStore(() => live.version);
  const ws = useStore(() => live.ws);
  const { active, critical } = useAlarms();
  const tv = live.latest.get(T.running);

  const fresh = !!tv && now - Date.parse(tv.ts) <= STALE_MS && tv.q !== 'stale' && tv.q !== 'bad';
  const verdict = lineVerdict({ hasSample: !!tv, fresh, wsOpen: ws === 'open', running: !!tv?.v });
  const feedDown = ws !== 'open';

  return (
    <div role="status" aria-live="polite" className={`flex flex-wrap items-center gap-x-4 gap-y-1 rounded-[5px] px-4 py-3 ${TONE[verdict]}`}>
      <span className="flex items-center gap-2 text-[22px] font-bold leading-[1.3] md:text-[26px]">
        <span aria-hidden className="text-[16px] leading-none">{GLYPH[verdict]}</span>
        {t(`linestatus.${verdict}`)}
      </span>
      <span className="text-[13px] tabular-nums">
        {feedDown ? t('linestatus.feedDown')
          : tv ? t('state.updated', { age: fmtAge(tv.ts, now) }) : t('state.never')}
      </span>
      <span className="flex-1" />
      {feedDown || !tv ? (
        <span className="text-[13px] font-semibold">{t('linestatus.alarmsUnknown')}</span>
      ) : (
        <Link to="/alarms" className="flex min-h-11 items-center gap-1.5 rounded px-2 text-[14px] font-semibold tabular-nums hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue">
          {critical.length > 0 && <Icon name="warn" size={14} />}
          {critical.length > 0
            ? t('shell.criticalActive', { count: critical.length, what: critical[0].rule || critical[0].tag })
            : t('linestatus.alarmsCount', { count: active.length })}
        </Link>
      )}
    </div>
  );
}
