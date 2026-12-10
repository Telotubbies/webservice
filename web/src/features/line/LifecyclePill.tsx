// Lifecycle pill — command status (issued → sent → acked → done/denied/
// failed/timeout) as a tinted badge. Shared by the line controls and the
// command log so both surfaces render identical lifecycle states.

import { useTranslation } from 'react-i18next';
import { Icon } from '../../shared/ui/Icon';
import { isTerminal } from './useCommand';
import './i18n';

const TONE: Record<string, string> = {
  issued: 'bg-subtle text-ink-68',
  sent: 'bg-[var(--color-blue-soft)] text-[var(--color-blue-hover)]',
  acked: 'bg-[var(--color-blue-soft)] text-[var(--color-blue-hover)]',
  done: 'bg-[var(--color-ok-soft)] text-[var(--color-ok-ink)]',
  acknowledged: 'bg-[var(--color-ok-soft)] text-[var(--color-ok-ink)]',
  denied: 'bg-[var(--color-caution-soft)] text-[var(--color-caution-ink)]',
  rejected: 'bg-[var(--color-caution-soft)] text-[var(--color-caution-ink)]',
  failed: 'bg-[var(--color-danger-soft)] text-[var(--color-danger)]',
  timeout: 'bg-[var(--color-danger-soft)] text-[var(--color-danger)]',
  unknown: 'bg-[var(--color-caution-soft)] text-[var(--color-caution-ink)]',
};

const ABNORMAL = new Set(['denied', 'rejected', 'failed', 'timeout', 'unknown']);

export function LifecyclePill({ status }: { status: string }) {
  const { t } = useTranslation();
  return (
    <span className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold ${TONE[status] ?? TONE.issued}`}>
      {!isTerminal(status) ? <Icon name="clock" size={10} /> : ABNORMAL.has(status) ? <Icon name="warn" size={10} /> : null}
      {t(`lifecycle.${status}`, { defaultValue: status })}
    </span>
  );
}
