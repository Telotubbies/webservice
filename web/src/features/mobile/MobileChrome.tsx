// Phone chrome: bottom navigation (Overview · Alarms · Trends · More), the
// offline banner and the install hint. All three only exist below md.

import { NavLink } from 'react-router';
import { useTranslation } from 'react-i18next';
import { WifiOff } from 'lucide-react';
import { useAlarms } from '../alarms/alarms';
import { DdIcon } from '../../shared/ui/DdIcon';
import type { DdIconName } from '../../shared/ui/ddicons';
import { dismissInstall, isIOS, promptInstall, useInstallOffer, useOnline, canPromptInstall } from '../../lib/pwa';
import './i18n';

const TABS: { to: string; key: string; icon: DdIconName; end?: boolean; badge?: boolean }[] = [
  // phones get the light KPI summary; the 3D twin (/) stays one tap away in More
  { to: '/overview', key: 'nav.overview', icon: 'home', end: true },
  { to: '/alarms', key: 'nav.alarms', icon: 'attention-circled', badge: true },
  { to: '/production/stops', key: 'nav.stops', icon: 'pause' },
  { to: '/trends', key: 'nav.trends', icon: 'graph-line' },
];

/** Fixed bottom bar; every target is at least 56 px tall. */
export function MobileNav({ onMore, moreOpen }: { onMore: () => void; moreOpen: boolean }) {
  const { t } = useTranslation();
  const { active } = useAlarms();
  const base = 'relative flex min-h-14 min-w-11 flex-1 flex-col items-center justify-center gap-0.5 px-1 text-[11px] transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--color-focus-dark)]';
  const activeTab = 'bg-[var(--color-chrome-active-bg)] font-semibold text-[var(--color-chrome-active-ink)] shadow-[inset_0_2px_0_var(--color-blue-nav)]';
  const idleTab = 'text-[var(--color-chrome-ink-2)] hover:text-[var(--color-chrome-ink)]';
  return (
    <nav aria-label={t('mob.navLabel')} className="chrome fixed inset-x-0 bottom-0 z-30 flex border-t border-[var(--color-chrome-line)] bg-rail pb-[env(safe-area-inset-bottom)] md:hidden">
      {TABS.map((tab) => (
        <NavLink key={tab.to} to={tab.to} end={tab.end}
          className={({ isActive }) => `${base} ${isActive ? activeTab : idleTab}`}>
          <span className="relative">
            <DdIcon name={tab.icon} size={20} />
            {tab.badge && active.length > 0 && (
              <span className="absolute -right-2.5 -top-1.5 min-w-4 rounded-full bg-danger-bright px-1 text-center text-[10px] font-bold leading-4 text-white"
                aria-label={t('mob.activeAlarms', { count: active.length })}>{active.length > 99 ? '99+' : active.length}</span>
            )}
          </span>
          <span className="max-w-full truncate">{t(tab.key)}</span>
        </NavLink>
      ))}
      <button type="button" onClick={onMore} aria-expanded={moreOpen} aria-controls="nav-drawer"
        className={`${base} ${moreOpen ? activeTab : idleTab}`}>
        <DdIcon name="indented-list" size={20} />
        <span className="max-w-full truncate">{t('mob.more')}</span>
      </button>
    </nav>
  );
}

/** Says out loud that what is on screen may not be current. */
export function OfflineBanner() {
  const { t } = useTranslation();
  if (useOnline()) return null;
  return (
    <div role="status" className="fixed inset-x-0 top-10 z-30 flex items-center gap-2 bg-[var(--color-warn)] px-4 py-2 text-[13px] font-semibold text-[var(--color-sev-ink)]">
      <WifiOff size={15} className="shrink-0" aria-hidden /> {t('mob.offline')}
    </div>
  );
}

/** Quiet nudge, from the third visit on a phone: installing is what makes
 *  alarm notifications possible on iOS, and more reliable elsewhere. */
export function InstallHint() {
  const { t } = useTranslation();
  const offer = useInstallOffer();
  if (!offer) return null;
  return (
    <div className="fixed inset-x-2 bottom-[calc(3.5rem+env(safe-area-inset-bottom)+0.5rem)] z-30 rounded-[5px] border border-line bg-paper p-3 text-[13px] shadow-flyout md:hidden" role="region" aria-label={t('mob.installTitle')}>
      <p className="font-semibold">{t('mob.install')}</p>
      {!canPromptInstall() && isIOS() && <p className="mt-1 text-ink-68">{t('mob.installIos')}</p>}
      <div className="mt-2 flex justify-end gap-2">
        <button type="button" className="btn btn-ghost min-h-11 min-w-11 px-3" onClick={dismissInstall}>{t('mob.notNow')}</button>
        {canPromptInstall() && <button type="button" className="btn min-h-11 min-w-11 px-3" onClick={() => void promptInstall()}>{t('mob.add')}</button>}
      </div>
    </div>
  );
}
