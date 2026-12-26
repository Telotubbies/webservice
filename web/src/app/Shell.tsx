// Shell — the app chrome: a dark sidebar (200 px, collapsible to 56 px icons),
// a flyout per group, a 40 px topbar (scope / search / alarm summary / live /
// theme / bell / user), and an alarm banner under the bar. The nav model is shared with the palette via ./nav.

import { ScopePicker } from './ScopePicker';
import { ConsentBanner } from '../features/onboarding/ConsentBanner';
import { StartHere } from '../features/onboarding/StartHere';
import { OPEN_EVENT as START_OPEN } from '../features/onboarding/start';
import { ShiftBadge } from '../features/production/ShiftBadge';
import { getScope } from '../lib/scope';
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import '../features/guide/i18n';
import { InstallHint, MobileNav, OfflineBanner } from '../features/mobile/MobileChrome';
import { loadOrgPolicy } from '../lib/policy';
import { CLUSTER_LABEL, activeGroup, isItAdmin, navForRole, type NavGroup, type NavItem, type NavSection } from './nav';
import { enabled } from '../lib/features';
import { normSeverity } from '../shared/ui/Status';
import { Palette } from './Palette';
import { Toaster } from '../ui/Toaster';
import { Drawer } from '../ui/Drawer';
import { Menu } from '../ui/Popover';
import { AlarmCard } from '../features/alarms/AlarmRow';
import { summarizeAlarms } from './alarmSummary';
import { applyTheme, readThemePref, type ThemePref } from '../theme/theme';
import { switchTheme, useMotionOk } from '../shared/motion';
import { DUR, EASE, SPRING, readMotionPref, setMotionPref } from '../theme/motion';
import { AnimatePresence, motion } from 'motion/react';
import { signOut, useRole } from './session';
import { live } from '../lib/live';
import { reconnectWS } from '../lib/ws';
import { useNow, useStore } from '../lib/hooks';
import { setLang } from '../lib/i18n';
import { Icon } from '../shared/ui/Icon';
import { DdIcon } from '../shared/ui/DdIcon';
import { useAdminOrg, useOperateAnyOrg } from '../features/admin/admin';
import { journalIcon, journalTone, markJournalRead, isUnread } from '../features/notify/journal';
import { useAlarms } from '../features/alarms/alarms';

// ── Helpers ──────────────────────────────────────────────────────────────────

/** Closes a popover on Escape (each popover owns its own layer). */
function useEscape(open: boolean, close: () => void) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open, close]);
}

// ── Overlays ─────────────────────────────────────────────────────────────────

/** `?` overlay — the keyboard-shortcuts help panel. */
function ShortcutOverlay({ onClose }: { onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const th = i18n.language.startsWith('th');
  const rows: [string, string][] = [
    ['Ctrl K / /', t('shortcuts.palette')],
    ['1 – 6', th ? 'สลับหน้าหลัก (3D Twin · ภาพรวม · อลาร์ม · เทรนด์ · สั่งงาน · ส่งกะ)' : 'Switch shift views (Twin · Overview · Alarms · Trends · Commands · Handovers)'],
    ['↑ ↓', t('shortcuts.nav')],
    ['Enter', t('shortcuts.select')],
    ['Esc', t('shortcuts.close')],
    ['?', t('shortcuts.help')],
  ];
  return (
    <div className="backdrop-enter fixed inset-0 z-50 grid place-items-center bg-black/45" onClick={onClose} role="dialog" aria-modal="true" aria-label={t('shortcuts.title')}>
      <div className="modal-enter w-[380px] rounded-[10px] border border-line bg-paper/95 p-4 backdrop-blur-md shadow-[var(--shadow-glass)]" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-[15px] font-semibold">{t('shortcuts.title')}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close')}
            className="grid h-8 w-8 place-items-center rounded-[6px] text-ink-68 hover:bg-subtle hover:text-ink focus-visible:outline-2 focus-visible:outline-blue"
          >
            <DdIcon name="cancel" size={14} />
          </button>
        </div>
        <dl className="space-y-2">
          {rows.map(([k, d]) => (
            <div key={k} className="flex items-center justify-between text-[13px]">
              <dt className="text-ink-68">{d}</dt>
              <dd><kbd className="rounded-[5px] border border-line-hard bg-subtle px-1.5 py-0.5 font-mono text-[11px] font-semibold text-ink shadow-[0_1px_0_var(--color-line-hard)]">{k}</kbd></dd>
            </div>
          ))}
        </dl>
        <NavLink to="/guide" onClick={onClose} className="mt-4 inline-flex items-center gap-1 text-[13px] text-blue hover:underline focus-visible:outline-2 focus-visible:outline-blue">
          {t('manual.open')} <span aria-hidden>→</span>
        </NavLink>
      </div>
    </div>
  );
}

// ── Topbar pieces ────────────────────────────────────────────────────────────

function LivePill() {
  const { t } = useTranslation();
  const ws = useStore(() => live.ws);
  const motionOk = useMotionOk();
  const label = ws === 'open' ? t('shell.live')
    : ws === 'auth_expired' ? t('shell.sessionExpired')
    : ws === 'closed' ? t('shell.offline') : t('shell.reconnecting');
  return (
    /* .live-pill + data-ws are the UAT hook and drive the tinted not-live styles (index.css). */
    <motion.span
      layout={motionOk}
      transition={motionOk ? SPRING.snappy : { duration: 0 }}
      className="live-pill flex h-6 shrink-0 items-center gap-1.5 rounded-full bg-transparent px-2.5 text-[11.5px] font-semibold text-[var(--color-chrome-ink)] sm:rounded-l-none sm:border-l sm:border-[var(--color-chrome-line)]"
      data-ws={ws} role="status" aria-live="polite" aria-label={label} title={label}
    >
      <span className="relative inline-flex items-center justify-center">
        {ws === 'open' && motionOk && (
          <motion.span
            aria-hidden
            className="pointer-events-none absolute inset-0 rounded-full bg-[var(--color-ok)]/40"
            initial={{ scale: 1, opacity: 0.55 }}
            animate={{ scale: [1, 2.2, 2.2], opacity: [0.55, 0, 0] }}
            transition={{ duration: 2.4, times: [0, 0.45, 1], repeat: Infinity, ease: 'easeOut' }}
          />
        )}
        <span className="livedot relative" data-ws={ws} aria-hidden />
      </span>
      {/* phones keep the tinted dot; the word needs ≥sm room */}
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={ws}
          initial={motionOk ? { opacity: 0, y: -3 } : false}
          animate={{ opacity: 1, y: 0 }}
          exit={motionOk ? { opacity: 0, y: 3 } : { opacity: 0, transition: { duration: 0 } }}
          transition={motionOk ? { duration: DUR.fast, ease: EASE.standard } : { duration: 0 }}
          className="hidden max-w-[9rem] truncate sm:inline"
        >
          {label}
        </motion.span>
      </AnimatePresence>
    </motion.span>
  );
}

/** Plant clock (HH:MM) — operators log events against wall time all shift. */
function TopClock() {
  const { t, i18n } = useTranslation();
  const now = useNow(1000);
  const d = new Date(now);
  return (
    <time
      className="top-clock hidden pl-2.5 pr-2 font-mono text-[12px] font-medium tabular-nums text-[var(--color-chrome-ink)] sm:block"
      dateTime={d.toISOString()} title={`${t('ui.clock')} ${d.toLocaleString(i18n.language)}`}
    >
      {d.toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit', hour12: false })}
    </time>
  );
}

/** Always-visible alarm summary (ISA-18.2): ▲ critical and ◆ warning counts
 *  over alarms that still need someone (summarizeAlarms: cleared and shelved
 *  are out). A priority keeps its solid fill while any of its alarms is
 *  unacknowledged — critical also blinks at 1 Hz until acked (ISA-101 M2;
 *  reduced motion makes it steady). Opens a drawer of the open alarms. */
function AlarmSummaryChip() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const now = useNow(5000);
  const { open } = useAlarms();
  const [drawer, setDrawer] = useState(false);
  const live_ = open.filter((a) => !a.shelved_until || Date.parse(a.shelved_until) <= now);
  const sum = summarizeAlarms(open, now);
  const critUnacked = live_.some((a) => a.state === 'active' && normSeverity(a.severity) === 'critical');
  const warnUnacked = live_.some((a) => a.state === 'active' && normSeverity(a.severity) === 'warning');
  if (!sum.critical && !sum.warning && !drawer) return null;
  const seg = 'flex h-full items-center gap-1 px-2 tabular-nums';
  return (
    <>
      <button
        type="button" aria-haspopup="dialog" aria-expanded={drawer} onClick={() => setDrawer(true)}
        className="alarm-chip flex h-10 shrink-0 md:h-6 items-stretch overflow-hidden rounded-[6px] text-[11.5px] font-bold ring-1 ring-[var(--color-chrome-line)] hover:ring-[var(--color-line-strong)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--color-focus-dark)]"
        aria-label={t('shell.alarmSummary', { crit: sum.critical, warn: sum.warning })}
      >
        {sum.critical > 0 && (
          <span data-motion-data={critUnacked || undefined}
            className={`${seg} ${critUnacked ? 'chip-blink bg-[var(--color-danger-bright)] text-white' : 'text-crit-on-dark'}`}>
            <span aria-hidden className="text-[9px]">▲</span>{sum.critical}
          </span>
        )}
        {sum.warning > 0 && (
          <span className={`${seg} ${warnUnacked ? 'bg-[var(--color-warn)] text-[var(--color-sev-ink)]' : 'text-warn-on-dark'}`}>
            <span aria-hidden className="text-[9px]">◆</span>{sum.warning}
          </span>
        )}
      </button>
      <Drawer
        open={drawer} onClose={() => setDrawer(false)} title={t('shell.alarmDrawer')}
        footer={<button type="button" className="btn btn-sm" onClick={() => { setDrawer(false); navigate('/alarms'); }}>{t('shell.alarmConsole')}</button>}
      >
        {live_.length === 0 ? (
          <p className="p-4 text-[13px] text-ink-3">{t('shell.alarmsNone')}</p>
        ) : (
          <ul className="divide-y divide-line">
            {live_.map((a) => (
              <li key={a.id}><AlarmCard alarm={a} now={now} onOpen={() => { setDrawer(false); navigate(`/alarms/${a.id}`); }} /></li>
            ))}
          </ul>
        )}
      </Drawer>
    </>
  );
}

/** Theme: light / dark / match system — one switch for the whole console. */
function ThemeMenu() {
  const { t } = useTranslation();
  const [pref, setPref] = useState<ThemePref>(() => readThemePref());
  const [calm, setCalm] = useState(() => readMotionPref() === 'calm');
  // "Match system" keeps following the OS while it is the choice.
  useEffect(() => {
    if (pref !== 'system' || typeof matchMedia !== 'function') return;
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const h = () => applyTheme('system');
    mq.addEventListener('change', h);
    return () => mq.removeEventListener('change', h);
  }, [pref]);
  const choose = (p: ThemePref) => { switchTheme(p); setPref(p); };
  const icon = pref === 'light' ? 'sun' : pref === 'dark' ? 'moon' : 'theme-system';
  return (
    <Menu.Root>
      <Menu.Trigger className={TOP_BTN} aria-label={`${t('shell.theme')}: ${t(`shell.theme${pref === 'system' ? 'System' : pref === 'dark' ? 'Dark' : 'Light'}`)}`}>
        <DdIcon name={icon} size={15} />
      </Menu.Trigger>
      <Menu.List label={t('shell.theme')}>
        <Menu.Item checked={pref === 'light'} onSelect={() => choose('light')}>{t('shell.themeLight')}</Menu.Item>
        <Menu.Item checked={pref === 'dark'} onSelect={() => choose('dark')}>{t('shell.themeDark')}</Menu.Item>
        <Menu.Item checked={pref === 'system'} onSelect={() => choose('system')}>{t('shell.themeSystem')}</Menu.Item>
        <Menu.Item checked={calm} onSelect={() => { const next = !calm; setCalm(next); setMotionPref(next ? 'calm' : 'full'); }}>{t('shell.motionCalm')}</Menu.Item>
      </Menu.List>
    </Menu.Root>
  );
}

/** Data-link strip — shown when the live feed has been down > 5 s, so
 *  values on screen can't be mistaken for live ones. */
function LinkStrip() {
  const { t } = useTranslation();
  const ws = useStore(() => live.ws);
  const rev = useStore(() => live.wsRev);
  // The strip appears once the *current* ws state has lasted 5 s — brief
  // blips and the first connect never flash it.
  const [shownRev, setShownRev] = useState(-1);
  useEffect(() => {
    if (ws === 'open') return;
    const id = setTimeout(() => setShownRev(rev), 5000);
    return () => clearTimeout(id);
  }, [ws, rev]);
  if (ws === 'open' || shownRev !== rev) return null;
  const msg = ws === 'auth_expired' ? t('ui.linkExpired')
    : ws === 'forbidden' ? t('ui.linkForbidden')
    : ws === 'closed' ? t('ui.linkOffline') : t('ui.linkReconnecting');
  return (
    <div className="link-strip" data-ws={ws} role="status">
      <span aria-hidden className="text-[10px]">{ws === 'closed' || ws === 'auth_expired' || ws === 'forbidden' ? '▲' : '◌'}</span>
      {msg}
      {(ws === 'forbidden' || ws === 'closed') && (
        <button
          type="button"
          className="ml-2 rounded px-1.5 py-0.5 font-semibold underline hover:bg-black/10 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-current"
          onClick={() => reconnectWS()}
        >
          {t('common.retry')}
        </button>
      )}
    </div>
  );
}

function NotifyBell() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const journal = useStore(() => live.journal);
  const entries = useMemo(() => journal.slice(0, 20), [journal]);
  const [readAt, setReadAt] = useState(() => Date.now());
  const unread = useMemo(
    () => journal.filter((e) => isUnread(e, readAt)).length,
    [journal, readAt],
  );
  const closeBell = useCallback(() => setOpen(false), []);
  useEscape(open, closeBell);
  return (
    <div className="relative">
      {/* Hover lifts like every other topbar control — the blue accent is
          kept for the unread badge, not a hover flood. */}
      <button
        className={`relative ${TOP_BTN}`}
        aria-label={`${t('nav.activity')} (${unread})`}
        aria-expanded={open} aria-haspopup="dialog"
        onClick={() => { setOpen((o) => !o); if (!open) setReadAt(markJournalRead(live.journal)); }}
      >
        <DdIcon name="bell" size={17} />
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 grid min-w-4 place-items-center rounded-full bg-blue px-1 text-[9px] font-bold text-on-accent">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>
      {open && (
        <>
          <button className="fixed inset-0 z-40 cursor-default" onClick={() => setOpen(false)} aria-hidden />
          <div className="absolute right-0 top-10 z-50 w-[340px] overflow-hidden rounded-[10px] border border-line bg-paper/95 text-ink backdrop-blur-md shadow-[var(--shadow-glass)]">
            <div className="border-b border-line px-3 py-2 text-[12px] font-semibold">
              {t('nav.activity')}
            </div>
            <ul className="max-h-[320px] overflow-y-auto">
              {entries.length === 0 && (
                <li className="px-3 py-6 text-center text-[12px] text-[var(--color-muted-pill)]">{t('alarms.empty')}</li>
              )}
              {entries.map((ev) => (
                <li key={ev.id}>
                  <NavLink
                    to={ev.href ?? '/alarms'}
                    onClick={() => setOpen(false)}
                    className="flex items-start gap-2.5 px-3 py-2 hover:bg-subtle"
                  >
                    <span className={`mt-0.5 ${journalTone(ev) === 'critical' ? 'text-[var(--color-danger-bright)]' : journalTone(ev) === 'warning' ? 'text-[var(--color-warn)]' : 'text-ink-muted'}`}>
                      <Icon name={journalIcon(ev)} size={15} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12.5px] text-ink">{t(ev.title, ev.params)}</span>
                      <span className="block text-[11px] text-[var(--color-muted-pill)]">
                        {ev.tag && <span className="font-mono">{ev.tag.split('.').slice(-1)[0]} · </span>}
                        {new Date(ev.ts).toLocaleTimeString()}
                      </span>
                    </span>
                  </NavLink>
                </li>
              ))}
            </ul>
            <NavLink
              to="/activity"
              onClick={() => setOpen(false)}
              className="flex h-8 items-center justify-center border-t border-line text-[12px] font-semibold text-blue hover:bg-subtle"
            >
              {t('insights.viewAll')}
            </NavLink>
          </div>
        </>
      )}
    </div>
  );
}

function UserMenu() {
  const { t, i18n } = useTranslation();
  const role = useRole();
  const [open, setOpen] = useState(false);
  const closeMenu = useCallback(() => setOpen(false), []);
  useEscape(open, closeMenu);
  return (
    <div className="relative">
      {/* The hit area is the full TOP_BTN box; the 24px avatar disc sits inside it. */}
      <button
        className="user-btn group/user grid h-10 w-10 shrink-0 place-items-center rounded-[6px] md:h-7 md:w-7"
        onClick={() => setOpen((o) => !o)}
        aria-label={`${t('ui.userMenu')}: ${t('roles.' + role, { defaultValue: role })}`}
        title={`${t('ui.userMenu')}: ${t('roles.' + role, { defaultValue: role })}`}
        aria-expanded={open} aria-haspopup="dialog"
      >
        <span className="grid h-6 w-6 place-items-center rounded-full bg-[var(--color-chrome-surface)] text-[var(--color-chrome-ink-2)] group-hover/user:bg-[var(--color-chrome-hover)] group-hover/user:text-[var(--color-chrome-ink)]">
          <DdIcon name="user" size={16} />
        </span>
      </button>
      {open && (
        <>
          <button className="fixed inset-0 z-40 cursor-default" onClick={() => setOpen(false)} aria-hidden tabIndex={-1} />
          <div className="absolute right-0 top-10 z-50 w-52 overflow-hidden rounded-[10px] border border-line bg-paper/95 py-1 text-ink backdrop-blur-md shadow-[var(--shadow-glass)]">
            <div className="border-b border-line px-3 py-2">
              <div className="overline">{t('roles.' + role, { defaultValue: role })}</div>
            </div>
            <NavLink
              to="/settings"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2 px-3 py-1.5 text-[12.5px] hover:bg-subtle"
            >
              <DdIcon name="cog" size={14} /> {t('nav.settings')}
            </NavLink>
            <button
              className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[12.5px] hover:bg-subtle"
              onClick={() => { setOpen(false); window.dispatchEvent(new Event(START_OPEN)); }}
            >
              <DdIcon name="signpost" size={14} /> {t('start.menuItem')}
            </button>
            <button
              className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[12.5px] hover:bg-subtle"
              /* setLang persists the choice and updates <html lang> — Thai
                 line-breaking and the :lang(th) type rules depend on it. */
              onClick={() => setLang(i18n.language === 'th' ? 'en' : 'th')}
            >
              <DdIcon name="globe" size={14} /> {t('shell.language')}: {i18n.language.toUpperCase()}
            </button>
            {/* Sign-out is not an abnormal action — ink, not red (ISA-101 colour discipline). */}
            <button
              className="flex w-full items-center gap-2 border-t border-line px-3 py-1.5 text-left text-[12.5px] hover:bg-subtle"
              onClick={() => { setOpen(false); signOut(); }}
            >
              <Icon name="logout" size={14} /> {t('shell.signOut')}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

// ── Alarm banner ─────────────────────────────────────────────────────────────

/** Critical alarm line under the topbar. Solid red only while a critical
 *  alarm is still unacknowledged (ISA-18.2: unacked is the state that needs
 *  a person); once every critical is acked it steps down to a tinted strip,
 *  so a known, handled alarm stops shouting over the whole console. */
function AlarmBanner() {
  const { t } = useTranslation();
  const { critical, active } = useAlarms();
  if (!critical.length) return null;
  const unacked = critical.filter((a) => a.state === 'active');
  const latest = unacked[0] ?? critical[0];
  return (
    <div role="alert">
      <NavLink
        to="/alarms"
        data-unacked={unacked.length > 0}
        /* min-h + py let a long Thai rule name wrap on mobile instead of
           spilling out of a fixed 32px bar. */
        className={`alarm-banner flex min-h-8 max-md:min-h-11 items-center gap-2 px-4 py-1 text-[12px] font-semibold leading-snug focus-visible:outline-2 focus-visible:-outline-offset-2 ${
          unacked.length
            ? 'bg-[var(--color-danger-bright)] text-white hover:bg-[var(--color-danger)] focus-visible:outline-white'
            : 'border-b border-[color-mix(in_srgb,var(--color-danger)_25%,transparent)] bg-danger-soft text-[var(--color-danger)] hover:bg-[color-mix(in_srgb,var(--color-danger)_12%,white)] focus-visible:outline-[var(--color-danger)]'
        }`}
      >
        <span aria-hidden className="shrink-0 text-[10px]">▲</span>
        <span className="min-w-0">{t('shell.criticalActive', { count: critical.length, what: latest.rule || latest.tag })}</span>
        <span className={`ml-auto shrink-0 whitespace-nowrap font-normal ${unacked.length ? 'text-white' : 'text-[var(--color-danger)]'}`}>
          {active.length} {t('alarms.active').toLowerCase()}
        </span>
      </NavLink>
    </div>
  );
}

// ── Nav pieces ───────────────────────────────────────────────────────────────

/** Nav leaf row — shared by the group flyout and the mobile drawer. */
function NavItemLink({ item, onNavigate }: { item: NavItem; onNavigate: () => void }) {
  const { t } = useTranslation();
  return (
    <NavLink
      to={item.to} onClick={onNavigate}
      className={({ isActive }) =>
        `mx-1 flex min-h-11 items-center gap-2.5 rounded-[6px] px-2.5 py-2 text-[13px] ${
          isActive ? 'bg-[var(--color-chrome-active-bg)] font-semibold text-[var(--color-chrome-active-ink)] shadow-[inset_3px_0_0_var(--color-blue-nav)]' : 'text-[var(--color-chrome-ink-2)] hover:bg-[var(--color-chrome-hover)] hover:text-[var(--color-chrome-ink)]'
        }`
      }
    >
      <DdIcon name={item.icon} size={14} />
      <span className="min-w-0 flex-1 truncate">{t(item.key)}</span>
      {item.adminOnly && (
        <span className="shrink-0 rounded border border-[var(--color-chrome-line)] bg-[var(--color-chrome-surface)] px-1 py-px text-[10px] font-semibold text-[var(--color-chrome-ink-2)]">{t('nav.apm')}</span>
      )}
    </NavLink>
  );
}

/** Drawer group — same header as the rail row; items render inline-expanded
 *  (no flyout) so the overlay nav works on touch. */
function DrawerGroup({ group, active, onNavigate }: { group: NavGroup; active: boolean; onNavigate: () => void }) {
  const { t } = useTranslation();
  return (
    <div>
      <div className={`flex h-[31px] items-center gap-2.5 px-2.5 text-[13px] leading-tight ${active ? 'text-[var(--color-chrome-ink)]' : 'text-[var(--color-chrome-ink-2)]'}`}>
        <DdIcon name={group.icon} size={15} />
        <span className="rail-label truncate font-semibold">{t(group.group)}</span>
      </div>
      {group.items.map((i) => (
        <NavItemLink key={i.to} item={i} onNavigate={onNavigate} />
      ))}
    </div>
  );
}

// ── Flyout ───────────────────────────────────────────────────────────────────

/** Flyout leaf — a mega-menu item. It rests dim; only the row under the
 *  pointer (or keyboard focus) brightens, gains a trailing arrow, and lights
 *  its own segment of the column guide line. */
function FlyoutItem({ item, onNavigate }: { item: NavItem; onNavigate: () => void }) {
  const { t } = useTranslation();
  return (
    <NavLink
      to={item.to} onClick={onNavigate}
      className={({ isActive }) =>
        `group/item -ml-px flex h-[30px] items-center gap-1.5 border-l pl-3.5 pr-2 text-[14px] outline-none motion-safe:transition-colors motion-safe:duration-150 ${
          isActive
            ? 'border-[var(--color-blue-nav)] font-semibold text-[var(--color-chrome-active-ink)]'
            : 'border-transparent text-[var(--color-chrome-ink-2)] hover:border-[var(--color-blue-nav)] hover:bg-[var(--color-chrome-hover)] hover:text-[var(--color-nav-flyout-hi)] focus-visible:border-[var(--color-blue-nav)] focus-visible:bg-[var(--color-chrome-hover)] focus-visible:text-[var(--color-nav-flyout-hi)]'
        }`
      }
    >
      <span className="truncate">{t(item.key)}</span>
      {item.adminOnly && (
        <span className="shrink-0 rounded border border-[var(--color-chrome-line)] bg-[var(--color-chrome-surface)] px-1 py-px text-[10px] font-semibold text-[var(--color-chrome-ink-2)]">{t('nav.apm')}</span>
      )}
      {item.badge === 'new' && (
        <span className="text-[10px] font-bold uppercase tracking-wider text-nav-badge">{t('nav.newBadge')}</span>
      )}
      <DdIcon
        name="arrow-right" size={11} aria-hidden
        className="shrink-0 opacity-0 motion-safe:-translate-x-1 motion-safe:transition-[opacity,transform] motion-safe:duration-150 group-hover/item:translate-x-0 group-hover/item:opacity-100 group-focus-visible/item:translate-x-0 group-focus-visible/item:opacity-100"
      />
    </NavLink>
  );
}

/** "+ New …" row — a blue plus sits on the column guide line. */
function FlyoutAction({ action, onNavigate }: { action: { to: string; key: string }; onNavigate: () => void }) {
  const { t } = useTranslation();
  return (
    <Link
      to={action.to} onClick={onNavigate}
      className="group/act relative -ml-px flex h-[30px] items-center border-l border-transparent pl-3.5 pr-2 text-[14px] text-[var(--color-chrome-ink-2)] outline-none motion-safe:transition-colors hover:bg-[var(--color-chrome-hover)] hover:text-[var(--color-nav-flyout-hi)] focus-visible:bg-[var(--color-chrome-hover)] focus-visible:text-[var(--color-nav-flyout-hi)]"
    >
      <DdIcon name="plus" size={11} aria-hidden className="absolute -left-[6px] top-1/2 -translate-y-1/2 bg-flyout py-px text-blue-nav" />
      <span className="truncate">{t(action.key)}</span>
    </Link>
  );
}

/** A column of flyout items hanging off a faint vertical guide line; the line
 *  firms up while the pointer is anywhere in the column. */
function FlyoutColumn({ items, onNavigate, className = '', action }: { items: NavItem[]; onNavigate: () => void; className?: string; action?: { to: string; key: string } }) {
  return (
    <div className={`group/col min-w-0 border-l border-[var(--color-chrome-line)] motion-safe:transition-colors motion-safe:duration-200 hover:border-[var(--color-line-strong)] focus-within:border-[var(--color-line-strong)] ${className}`}>
      {items.map((i) => <FlyoutItem key={i.to} item={i} onNavigate={onNavigate} />)}
      {action && <FlyoutAction action={action} onNavigate={onNavigate} />}
    </div>
  );
}

/** One flyout section — optional sub-title (NEW badge), left items + optional
 *  right secondary column. the "+ New …" action is the last row of the left column. */
function FlyoutSection({ sec, onNavigate }: { sec: NavSection; onNavigate: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="px-4 pb-2">
      {sec.title && (
        <p className="flex items-center gap-1.5 pb-1.5 pt-2 text-[13px] font-semibold text-[var(--color-chrome-ink)]">
          {t(sec.title)}
          {sec.badge === 'new' && (
            <span className="text-[10px] font-bold uppercase tracking-wider text-nav-badge">{t('nav.newBadge')}</span>
          )}
        </p>
      )}
      <div className="flex gap-5">
        <FlyoutColumn items={sec.items} onNavigate={onNavigate} className="flex-1" action={sec.action} />
        {sec.secondary && sec.secondary.length > 0 && (
          <FlyoutColumn items={sec.secondary} onNavigate={onNavigate} className="w-40 shrink-0" />
        )}
      </div>
    </div>
  );
}

// ── Rail row ─────────────────────────────────────────────────────────────────

const RAIL_ROW = 'relative flex min-h-[32px] w-full items-center gap-2 rounded-[6px] px-2.5 py-1 text-left text-[13px] leading-[16px] transition-colors';
const RAIL_ACTIVE = 'bg-[var(--color-chrome-active-bg)] font-semibold text-[var(--color-chrome-active-ink)]';
const RAIL_IDLE = 'text-[var(--color-chrome-ink-2)] hover:bg-[var(--color-chrome-hover)] hover:text-[var(--color-chrome-ink)]';
const HOVER_MS = 120;
const FOOT_LINK = 'flex flex-1 flex-col items-center gap-0.5 rounded-[6px] py-1 text-[var(--color-chrome-ink-2)] hover:bg-[var(--color-chrome-hover)] hover:text-[var(--color-chrome-ink)]';
/* Topbar icon buttons: 40×40 below md (the bar's full height, so a thumb
   has a real target), 28×28 on desktop where a pointer is precise. */
const TOP_BTN = 'grid h-10 w-10 shrink-0 place-items-center rounded-[6px] text-[var(--color-chrome-ink-2)] hover:bg-[var(--color-chrome-hover)] hover:text-[var(--color-chrome-ink)] md:h-7 md:w-7';

/** ↑ / ↓ move focus between rail rows (Home / End jump to the ends); Tab
 *  still walks them in order. */
function railArrows(e: React.KeyboardEvent<HTMLElement>) {
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
  const rows = [...e.currentTarget.querySelectorAll<HTMLElement>('[data-rail-row]')];
  const i = rows.indexOf(e.target as HTMLElement);
  if (i < 0) return;
  e.preventDefault();
  const next = e.key === 'Home' ? 0 : e.key === 'End' ? rows.length - 1
    : (i + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length;
  rows[next].focus();
}

/* Sidebar row — icon + label; opens the group's flyout on hover/focus.
 * A one-page group is a plain link: a flyout holding a single item is a
 * detour. `active` = this group owns the current route (see activeGroup). */
function SideRow({ group, active, openId, setOpenId }: {
  group: NavGroup; active: boolean; openId: string | null;
  setOpenId: React.Dispatch<React.SetStateAction<string | null>>;
}) {
  const { t, i18n } = useTranslation();
  const motionOk = useMotionOk();
  const open = openId === group.group;
  const sections = group.sections ?? [{ items: group.items, action: group.action }];
  const flat = !group.sections && group.items.length >= 4;
  /* The rail's overflow-y-auto clips absolutely positioned children, so the
     flyout must be position:fixed, anchored to this row's rect. */
  const [anchor, setAnchor] = useState<{ x: number; y: number } | null>(null);
  const place = (el: Element) => {
    const r = el.getBoundingClientRect();
    const rail = el.closest('nav')?.getBoundingClientRect();
    setAnchor({ x: rail ? rail.right : r.right, y: r.top });
    /* anchor.y is the row's top, so the panel's top edge lines up with the
       highlighted row; the layout effect below clamps it by the panel's
       *measured* height. */
    setOpenId(group.group);
  };
  const close = () => setOpenId((id) => id === group.group ? null : id);
  const panelRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  /* Hover intent: open and close both wait HOVER_MS, so a diagonal move from
     a row toward a low item in its panel can cross the next rows without
     swapping the flyout (re-entering this row or its panel cancels the close). */
  const timer = useRef<number | undefined>(undefined);
  const clearTimer = () => { window.clearTimeout(timer.current); timer.current = undefined; };
  useEffect(() => clearTimer, []);
  const onEnter = (e: React.MouseEvent) => {
    clearTimer();
    if (open) return;
    const el = e.currentTarget;
    timer.current = window.setTimeout(() => place(el), HOVER_MS);
  };
  const onLeave = () => {
    clearTimer();
    if (open) timer.current = window.setTimeout(close, HOVER_MS);
  };
  /* Keyboard: the flyout never opens on focus (that put every flyout link in
     the Tab order). Enter / Space / → open it and move focus to its first
     link; Esc or ← closes it and hands focus back to the row; tabbing out of
     the panel closes it. */
  const focusFirst = useRef(false);
  const focusPanel = () => panelRef.current?.querySelector<HTMLElement>('a[href]')?.focus();
  useEffect(() => {
    if (open && focusFirst.current) { focusFirst.current = false; focusPanel(); }
  }, [open]);
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape' || (e.key === 'ArrowLeft' && open)) {
      if (!open) return;
      e.preventDefault(); e.stopPropagation();
      close(); btnRef.current?.focus();
    } else if (e.target === btnRef.current && e.key === 'ArrowRight') {
      e.preventDefault();
      if (open) focusPanel(); else { focusFirst.current = true; place(e.currentTarget); }
    }
  };
  /* Enter / Space arrive as a click with detail 0 — keyboard-opened panels
     take focus, pointer-opened ones leave it where it is. */
  const onClick = (e: React.MouseEvent) => {
    clearTimer();
    if (open) { setOpenId(null); return; }
    focusFirst.current = e.detail === 0;
    place(e.currentTarget);
  };
  const onBlur = (e: React.FocusEvent) => {
    if (open && !e.currentTarget.contains(e.relatedTarget as Node | null)) close();
  };
  /* Near the bottom edge, the panel shifts up just enough to fit — it never
     detaches from the row (a fixed-height guess once left short panels
     floating far above their row). */
  useLayoutEffect(() => {
    const el = panelRef.current;
    if (!open || !anchor || !el) return;
    const top = Math.max(8, Math.min(anchor.y, window.innerHeight - el.offsetHeight - 8));
    el.style.top = `${top}px`;
  }, [open, anchor]);
  const activeBar = active ? (
    <motion.span
      layoutId={motionOk ? 'rail-active-bar' : undefined}
      aria-hidden
      transition={motionOk ? SPRING.snappy : { duration: 0 }}
      className="pointer-events-none absolute inset-y-1 left-0 w-[3px] rounded-r-full bg-[var(--color-blue-nav)]"
    />
  ) : null;
  if (group.items.length === 1) {
    const only = group.items[0];
    return (
      <NavLink to={only.to} end={only.to === '/'} data-rail-row title={t(group.group)} className={`${RAIL_ROW} ${active ? RAIL_ACTIVE : RAIL_IDLE}`} aria-current={active ? 'page' : undefined}>
        {activeBar}
        <DdIcon name={group.icon} size={15} />
        <span className="rail-label rail-text line-clamp-2 min-w-0 tracking-[-0.02em]">{t(group.group)}</span>
      </NavLink>
    );
  }
  return (
    <div className="relative" onMouseEnter={onEnter} onMouseLeave={onLeave} onKeyDown={onKeyDown} onBlur={onBlur}>
      <button
        ref={btnRef}
        data-rail-row
        title={t(group.group)}
        className={`${RAIL_ROW} ${open ? `relative z-[51] bg-flyout text-[var(--color-chrome-ink)]${active ? ' font-semibold' : ''}` : active ? RAIL_ACTIVE : RAIL_IDLE}`}
        /* The inset bar marks the group of the current page — "where am I" at a glance. */
        aria-current={active ? 'true' : undefined}
        aria-expanded={open}
        aria-haspopup="true"
        onClick={onClick}
      >
        {activeBar}
        <DdIcon name={group.icon} size={15} />
        {/* Wrap at word boundaries (max 2 lines) instead of ellipsis; the
            tight tracking lets the longest single word ("Infrastructure")
            fit the 160px rail. */}
        <span className="rail-label rail-text line-clamp-2 min-w-0 tracking-[-0.02em]">{t(group.group)}</span>
        {group.items.length > 1 && (
          <DdIcon name="caret-right" size={10} className={`rail-hide ml-auto opacity-50 transition-transform duration-150 ${open ? 'rotate-90' : ''}`} />
        )}
      </button>
      {open && anchor && (
        /* Flush against the row (no gap) and the same colour as the open row,
           so row + panel read as one connected tab. */
        <div ref={panelRef} className="fixed z-50" style={{ left: anchor.x, top: anchor.y }}>
          <div className="flyout-in ml-1 w-[400px] rounded-[10px] border border-[var(--color-chrome-line)] bg-flyout/95 pb-2 backdrop-blur-md shadow-[var(--shadow-flyout)]">
            {/* The group title is larger than the rail label so the panel
                reads as its own surface. */}
            {/* The title links to the group's own landing page: it lights up
                with an arrow on hover/focus. */}
            <div className="px-2 pt-2">
              <NavLink
                to={group.href ?? group.items[0]?.to ?? '/'} onClick={() => setOpenId(null)}
                className="group/title flex h-9 items-center gap-2 rounded-[6px] px-2 text-[17px] font-bold leading-6 text-[var(--color-chrome-ink)] outline-none motion-safe:transition-colors hover:bg-nav-action focus-visible:bg-nav-action"
              >
                {t(group.group)}
                <DdIcon name="arrow-right" size={15} className="opacity-0 motion-safe:transition-opacity group-hover/title:opacity-100 group-focus-visible/title:opacity-100" />
              </NavLink>
              {/* What the group is for, in one line — new users meet
                  "Connectivity" or "Platform tools" without a manual. */}
              {i18n.exists(`navDesc.${group.group.replace(/^nav\./, '')}`) && (
                <p className="mt-1 px-2 pb-1 text-[12px] leading-4 text-[var(--color-chrome-ink-2)]">{t(`navDesc.${group.group.replace(/^nav\./, '')}`)}</p>
              )}
            </div>
            {flat ? (
              /* Groups with ≥4 flat items split into two guide-lined columns. */
              <div className="flex gap-5 px-4 pb-1 pt-1">
                <FlyoutColumn items={group.items.slice(0, Math.ceil(group.items.length / 2))} onNavigate={() => setOpenId(null)} className="flex-1" />
                <FlyoutColumn items={group.items.slice(Math.ceil(group.items.length / 2))} onNavigate={() => setOpenId(null)} className="flex-1" />
              </div>
            ) : (
              sections.map((sec, si) => (
                <FlyoutSection key={si} sec={sec} onNavigate={() => setOpenId(null)} />
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Shell ────────────────────────────────────────────────────────────────────

export function Shell() {
  const { t } = useTranslation();
  const motionOk = useMotionOk();
  const showAdmin = useOperateAnyOrg();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [openId, setOpenId] = useState<string | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [navOpenPath, setNavOpenPath] = useState<string | null>(null);
  const navOpen = navOpenPath === pathname;
  const setNavOpen = useCallback((v: boolean | ((o: boolean) => boolean)) => {
    setNavOpenPath((p) => {
      const next = typeof v === 'function' ? v(p === pathname) : v;
      return next ? pathname : null;
    });
  }, [pathname]);
  const drawerRef = useRef<HTMLElement>(null);
  // Rail: 200 px with labels, or 56 px icons — remembered per browser.
  const [collapsed, setCollapsed] = useState(() => { try { return localStorage.getItem('wds.rail') === 'collapsed'; } catch { return false; } });
  // Sync --rail-w on :root so portalled surfaces (e.g. StartHere) align beside the rail.
  useLayoutEffect(() => {
    document.documentElement.style.setProperty('--rail-w', collapsed ? '56px' : '200px');
    return () => { document.documentElement.style.removeProperty('--rail-w'); };
  }, [collapsed]);
  const toggleRail = () => setCollapsed((c) => {
    try { localStorage.setItem('wds.rail', c ? 'expanded' : 'collapsed'); } catch { /* session-only */ }
    return !c;
  });
  const role = useRole();
  const groups = navForRole(role, showAdmin);
  const current = activeGroup(pathname, groups);
  const { orgId } = useAdminOrg();
  useEffect(() => { if (orgId) void loadOrgPolicy(orgId); }, [orgId]);

  // 8-hour shift keyboard shortcuts (0 ms navigation, safely gated off text inputs):
  // `?` opens shortcuts help, `/` opens palette, `1–6` switch core shift views, Esc closes overlays.
  useEffect(() => {
    const SHIFT_ROUTES: Record<string, string> = {
      '1': '/',
      '2': '/overview',
      '3': '/alarms',
      '4': '/trends',
      '5': '/commands',
      '6': '/production/handovers',
    };
    const isEditable = (el: EventTarget | null) =>
      el instanceof HTMLInputElement
      || el instanceof HTMLTextAreaElement
      || el instanceof HTMLSelectElement
      || (el instanceof HTMLElement && el.isContentEditable);
    const h = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setHelpOpen(false); setNavOpenPath(null); setOpenId(null); return; }
      if (e.ctrlKey || e.metaKey || e.altKey || isEditable(e.target)) return;
      if (e.key === '?') { setHelpOpen(true); return; }
      if (e.key === '/') {
        e.preventDefault();
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }));
        return;
      }
      const route = SHIFT_ROUTES[e.key];
      if (route) {
        e.preventDefault();
        setHelpOpen(false);
        setOpenId(null);
        navigate(route);
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [navigate]);

  // Focus the drawer on open; close it on route change (back/forward).
  // On close, focus goes back to the More tab instead of falling to <body>.
  // Layout effect: it must run before the browser's focus fixup blurs the
  // now-inert drawer.
  useLayoutEffect(() => {
    if (navOpen) drawerRef.current?.focus();
    else if (drawerRef.current?.contains(document.activeElement)) {
      document.querySelector<HTMLElement>('button[aria-controls="nav-drawer"]')?.focus();
    }
  }, [navOpen]);
  return (
    /* .app-shell scopes the reduced-motion override; .chrome marks dark
       surfaces so focus rings switch to the light variant (index.css). */
    <div className="app-shell min-h-svh bg-ground text-ink" style={{ '--rail-w': collapsed ? '56px' : '200px' } as React.CSSProperties}>
      <a
        href="#main"
        onClick={() => document.getElementById('main')?.focus()}
        className="skip-link sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-1.5 focus:z-[200] focus:rounded focus:bg-paper focus:px-3 focus:py-1.5 focus:text-[13px] focus:font-semibold focus:text-blue focus:shadow-pop focus:outline-2 focus:outline-offset-2 focus:outline-blue"
      >
        {t('ui.skipToContent')}
      </a>
      {/* Sidebar — a full-height dark rail (200 px, or 56 px icons when
          collapsed): wordmark, Plant / Engineering clusters with labels,
          Platform and Admin below a rule, footer shortcuts. Below md it
          becomes a slide-over drawer. */}
      <nav data-collapsed={collapsed} className="side-nav chrome fixed bottom-0 left-0 top-0 z-30 hidden w-[var(--rail-w)] flex-col border-r border-[var(--color-chrome-line)] bg-rail px-1.5 transition-[width] duration-200 md:flex" aria-label={t('ui.mainNav')}>
        <NavLink to="/" className="flex h-14 items-center gap-2 px-1.5 text-[var(--color-chrome-ink)]">
          <motion.span
            className="brand-mark"
            style={{ width: 28, height: 28 }}
            whileHover={motionOk ? { rotate: -6, scale: 1.06 } : undefined}
            transition={motionOk ? SPRING.snappy : { duration: 0 }}
          >
            <img src="/logo-192.png" alt="" />
          </motion.span>
          <span className="rail-hide flex flex-col gap-0.5 leading-none">
            <span className="text-[13px] font-bold tracking-tight">vissointan</span>
            <span className="overline !text-[10.5px] !text-[var(--color-chrome-ink-3)]">{t('shell.product')}</span>
          </span>
        </NavLink>
        <div className="flex flex-1 flex-col gap-0.5 overflow-y-auto pb-2" onKeyDown={railArrows}>
          {groups.map((g, i) => {
            const starts = i === 0 || groups[i - 1].cluster !== g.cluster;
            const label = CLUSTER_LABEL[g.cluster];
            return (
              <Fragment key={g.group}>
                {starts && (label
                  ? <p className="rail-cluster overline px-2.5 pb-1 pt-3 !text-[var(--color-chrome-ink-3)]" aria-hidden>{t(label)}</p>
                  : <hr className="mx-2 my-2 border-0 border-t border-[var(--color-chrome-line)]" aria-hidden />)}
                <SideRow group={g} active={current === g.group} openId={openId} setOpenId={setOpenId} />
              </Fragment>
            );
          })}
        </div>
        <button type="button" data-rail-btn onClick={toggleRail} aria-pressed={collapsed}
          className="mb-1 flex h-8 items-center gap-2 rounded-[6px] px-2.5 text-[12px] text-[var(--color-chrome-ink-2)] hover:bg-[var(--color-chrome-hover)] hover:text-[var(--color-chrome-ink)]"
          aria-label={collapsed ? t('shell.railExpand') : t('shell.railCollapse')} title={collapsed ? t('shell.railExpand') : t('shell.railCollapse')}>
          <DdIcon name={collapsed ? 'rail-expand' : 'rail-collapse'} size={15} aria-hidden />
          <span className="rail-text">{t('shell.railCollapse')}</span>
        </button>
        <StartHere />
        {/* Footer — invite / health / help. The visible word is the
            accessible name (WCAG 2.5.3); the title carries the longer form.
            Invite follows the same gate as the Admin group. */}
        <div className="rail-foot flex items-stretch border-t border-[var(--color-chrome-line)] py-1.5">
          {showAdmin && (
            <NavLink to="/admin/users" className={FOOT_LINK} title={t('nav.adminUsers')}>
              <DdIcon name="users" size={15} aria-hidden />
              <span className="rail-text text-[11px] font-medium">{t('nav.invite')}</span>
            </NavLink>
          )}
          <NavLink to="/connect/health" className={FOOT_LINK} title={t('nav.health')}>
            <DdIcon name="heartbeat" size={15} aria-hidden />
            <span className="rail-text text-[11px] font-medium">{t('nav.healthShort')}</span>
          </NavLink>
          <NavLink to="/guide" className={FOOT_LINK} title={t('manual.open')}>
            <DdIcon name="help" size={15} aria-hidden />
            <span className="rail-text text-[11px] font-medium">{t('nav.help')}</span>
          </NavLink>
        </div>
      </nav>

      {/* Mobile nav drawer — a slide-over reusing the rail rows; items render
          inline-expanded (no flyout) so it works on touch. */}
      <div
        className={`fixed inset-0 z-40 bg-black/45 transition-opacity md:hidden ${navOpen ? 'opacity-100' : 'pointer-events-none opacity-0'}`}
        onClick={() => setNavOpen(false)}
        aria-hidden
      />
      <aside
        id="nav-drawer"
        ref={drawerRef}
        tabIndex={-1}
        inert={!navOpen}
        aria-label={t('ui.mainNav')}
        className={`chrome fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-[var(--color-chrome-line)] bg-rail px-1.5 outline-none transition-transform duration-200 ease-out md:hidden ${navOpen ? 'translate-x-0' : '-translate-x-full'}`}
      >
        <div className="flex h-16 items-center gap-2 px-1.5 text-[var(--color-chrome-ink)]">
          <span className="brand-mark" style={{ width: 30, height: 30 }}>
            <img src="/logo-192.png" alt="" />
          </span>
          {/* Same tagline treatment as the desktop rail */}
          <span className="flex flex-col gap-0.5 leading-none">
            <span className="text-[13px] font-bold tracking-tight">vissointan</span>
            <span className="overline !text-[10.5px] !text-[var(--color-chrome-ink-3)]">{t('shell.product')}</span>
          </span>
          <button
            className="ml-auto grid h-11 w-11 place-items-center rounded text-[var(--color-chrome-ink-2)] hover:bg-[var(--color-chrome-hover)] hover:text-[var(--color-chrome-ink)] focus-visible:outline-2 focus-visible:outline-[var(--color-focus-dark)]"
            aria-label={t('common.close')}
            onClick={() => setNavOpen(false)}
          >
            <DdIcon name="cancel" size={16} />
          </button>
        </div>
        <div className="flex flex-1 flex-col gap-0.5 overflow-y-auto py-2">
          {groups.map((g, i) => {
            const starts = i === 0 || groups[i - 1].cluster !== g.cluster;
            const label = CLUSTER_LABEL[g.cluster];
            return (
              <Fragment key={g.group}>
                {starts && (label
                  ? <p className="overline px-2.5 pb-1 pt-2.5 !text-[var(--color-chrome-ink-3)]" aria-hidden>{t(label)}</p>
                  : i > 0 && <hr className="mx-2.5 my-1.5 border-0 border-t border-[var(--color-chrome-line)]" aria-hidden />)}
                <DrawerGroup group={g} active={current === g.group} onNavigate={() => setNavOpen(false)} />
              </Fragment>
            );
          })}
        </div>
      </aside>

      {/* Top bar — 40px World 1 matte studio bar, starting after the sidebar */}
      <header inert={navOpen} className="topbar chrome fixed left-0 right-0 top-0 z-20 flex h-10 items-center gap-1 border-b border-[var(--color-chrome-line)] bg-[color-mix(in_srgb,var(--color-topbar)_94%,transparent)] pl-3 pr-1 backdrop-blur-md transition-[left] duration-200 md:left-[var(--rail-w)] md:gap-2 md:pr-3">
        <button
          className="mx-auto hidden h-7 w-[560px] max-w-[44%] items-center gap-2 rounded-[6px] border border-[var(--color-chrome-line)] bg-[var(--color-chrome-surface)] px-2.5 text-[12px] text-[var(--color-chrome-ink-2)] transition-colors hover:border-[var(--color-line-strong)] hover:bg-[var(--color-chrome-hover)] hover:text-[var(--color-chrome-ink)] md:flex"
          onClick={() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }))}
        >
          <DdIcon name="search" size={13} /> {t('palette.open')}
          <kbd className="ml-auto hidden rounded-[4px] border border-[var(--color-chrome-line)] bg-[var(--color-panel)] px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-[var(--color-chrome-ink-2)] lg:inline">Ctrl K</kbd>
        </button>
        <div className="ml-auto flex min-w-0 items-center gap-2 md:ml-0">
          <ScopePicker />
          <ShiftBadge orgId={getScope()?.orgId ?? null} siteId={getScope()?.siteId ?? null} />
          <AlarmSummaryChip />
          <motion.div
            layout={motionOk}
            transition={motionOk ? SPRING.snappy : { duration: 0 }}
            className="inline-flex h-6 shrink-0 items-center overflow-hidden rounded-full border border-[var(--color-chrome-line)] bg-[var(--color-chrome-surface)]"
          >
            <TopClock />
            <LivePill />
          </motion.div>
          {enabled('assistant') && isItAdmin(role) && (
            <NavLink
              to="/assistant"
              className={({ isActive }) => `hidden h-10 w-10 shrink-0 place-items-center rounded-[6px] hover:bg-[var(--color-chrome-hover)] hover:text-[var(--color-chrome-ink)] sm:grid md:h-7 md:w-7 ${isActive ? 'bg-[var(--color-chrome-active-bg)] text-[var(--color-chrome-active-ink)]' : 'text-[var(--color-chrome-ink-2)]'}`}
              aria-label={t('shell.assistant')} title={t('shell.assistant')}
            >
              <DdIcon name="ai-search" size={15} />
            </NavLink>
          )}
          {/* The search pill is hidden below md — this icon keeps the palette
              reachable on touch. */}
          <button
            className={`${TOP_BTN} md:hidden`}
            aria-label={t('ui.search')}
            onClick={() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }))}
          >
            <DdIcon name="search" size={15} />
          </button>
          <ThemeMenu />
          <NotifyBell />
          <UserMenu />
        </div>
      </header>

      {/* Content */}
      <div inert={navOpen} className="pb-[calc(3.5rem+env(safe-area-inset-bottom))] pt-10 transition-[padding] duration-200 md:pb-0 md:pl-[var(--rail-w)]">
        <LinkStrip />
        <AlarmBanner />
        {/* No footer strip: health and audit live in the rail and the palette. */}
        <main id="main" tabIndex={-1} className="min-h-[calc(100svh-var(--h-topbar))] outline-none">
          <ConsentBanner />
          <div key={pathname} className="route-enter">
            <Outlet />
          </div>
        </main>
      </div>
      <OfflineBanner />
      <InstallHint />
      <div inert={navOpen}><MobileNav moreOpen={navOpen} onMore={() => setNavOpen((o) => !o)} /></div>
      <Palette />
      <Toaster />
      {helpOpen && <ShortcutOverlay onClose={() => setHelpOpen(false)} />}
    </div>
  );
}
