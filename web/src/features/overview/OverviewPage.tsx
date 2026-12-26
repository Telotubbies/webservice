// Overview (index route) — the Home summary (features/home) once the live
// store has its first seed; skeletons before that, never a fake "quiet"
// state, and a real retry when the boot fetch failed. Setup help sits under
// the live readouts, never above them.

import { useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { live } from '../../lib/live';
import { useStore } from '../../lib/hooks';
import { PageBar } from '../../shared/ui/Page';
import { PageSkeleton, ErrorState, StaleNotice } from '../../shared/ui/Feedback';
import { Icon } from '../../shared/ui/Icon';
import { OnboardingCard } from '../onboarding/OnboardingCard';
import { ConnectGuide } from '../onboarding/ConnectGuide';
import { useConnectGuide } from '../onboarding/useConnectGuide';
import { HomePage } from '../home/HomePage';

export function OverviewPage() {
  const { t } = useTranslation();
  // cold start: the revision counters also move on reset (sign-in), so gate on the flags
  const seeded = useStore(() => live.tagsSeeded);
  const seedError = useStore(() => live.seedError);
  const ws = useStore(() => live.ws);
  useStore(() => live.alarmRev);
  const qc = useQueryClient();
  const guide = useConnectGuide();

  const [retrying, setRetrying] = useState(false);

  const openAlarms = live.alarms.filter((a) => a.state !== 'cleared');
  const hasCritical = openAlarms.some((a) => a.severity === 'critical');

  /** Re-run the boot seed (mirrors useLiveBoot in App) so the error state
   *  offers a real retry with immediate feedback instead of a silent click. */
  const retrySeed = () => {
    if (retrying) return;
    setRetrying(true);
    void qc.invalidateQueries({ queryKey: ['tags'] });
    void Promise.allSettled([
      api.latestAll().then((rows) => rows.forEach((r) => live.pushTag(r.name, r.v, r.q, r.ts)))
        .catch(() => live.setSeedError()),
      api.alarms().then((a) => live.setAlarms(a)).catch(() => live.setSeedError()),
      api.insights({ state: 'open' }).then((a) => live.setInsights(a)).catch(() => live.setSeedError()),
    ]).finally(() => setRetrying(false));
  };

  if (seedError && !seeded && !retrying) return <><PageBar icon="home" title={t('home.title')} /><ErrorState onRetry={retrySeed} /></>;
  if (!seeded) return <><PageBar icon="home" title={t('home.title')} /><PageSkeleton /></>;

  const linkCls = 'inline-flex shrink-0 min-h-11 items-center gap-1.5 rounded border border-line bg-paper px-2.5 text-[12px] font-medium text-ink-68 hover:bg-info-soft hover:text-blue focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue md:min-h-7';

  return (
    <>
      {/* Quick plant-nav strip for mobile (desktop already has the left sidebar rail) */}
      <nav
        aria-label={t('nav.grpPlant')}
        className="flex items-center gap-2 overflow-x-auto whitespace-nowrap border-b border-line bg-subtle px-4 py-1.5 md:hidden"
      >
        <Link to="/" className={linkCls}>
          <Icon name="line3d" size={14} /> {t('nav.plantTwin')}
        </Link>
        <Link to="/live" className={linkCls}>
          <Icon name="line" size={14} /> {t('nav.live')}
        </Link>
        <Link to="/vision/events" className={linkCls}>
          <Icon name="sparkle" size={14} /> {t('nav.visionEvents')}
        </Link>
        <Link to="/alarms" className={linkCls}>
          <Icon name="alarm" size={14} /> {t('nav.alarms')}
          {openAlarms.length > 0 && (
            <span
              className={`rounded px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                hasCritical ? 'bg-danger-soft text-danger' : 'bg-caution-soft text-caution-ink'
              }`}
            >
              {openAlarms.length}
            </span>
          )}
        </Link>
      </nav>
      {(ws === 'closed' || ws === 'reconnecting') && (
        <div className="px-4 pt-3">
          <StaleNotice>
            <div className="flex flex-wrap items-center gap-2">
              <span>{ws === 'closed' ? t('ui.linkOffline') : t('ui.linkReconnecting')}</span>
              {ws === 'closed' && (
                <button
                  type="button"
                  className="btn btn-sm btn-ghost min-h-11 md:min-h-0"
                  disabled={retrying}
                  onClick={retrySeed}
                >
                  <Icon name="refresh" size={13} /> {t('common.retry')}
                </button>
              )}
            </div>
          </StaleNotice>
        </div>
      )}
      <HomePage
        footer={(
          <>
            <OnboardingCard />
            {!guide.hidden && <ConnectGuide onClose={guide.hide} />}
          </>
        )}
      />
    </>
  );
}
