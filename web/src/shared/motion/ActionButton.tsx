import { AnimatePresence, motion } from 'motion/react';
import { CircleAlert, Loader2 } from 'lucide-react';
import { DUR, EASE } from '../../theme/motion';
import { useMotionOk } from './gate';

export type ActionButtonState = 'idle' | 'busy' | 'ok' | 'err';

export interface ActionButtonProps {
  state: ActionButtonState;
  idleLabel: string;
  busyLabel?: string;
  okLabel?: string;
  errLabel?: string;
  className?: string;
  onClick?: () => void;
  disabled?: boolean;
  type?: 'button' | 'submit' | 'reset';
}

const STATE_CLASS: Record<ActionButtonState, string> = {
  idle: 'border-line bg-panel text-ink hover:bg-panel-2',
  busy: 'border-line bg-panel-2 text-ink-2',
  ok: 'border-[var(--color-ok)] bg-[var(--color-ok-soft)] text-[var(--color-ok)]',
  err: 'border-[var(--color-danger)] bg-[var(--color-danger-soft)] text-[var(--color-danger)]',
};

/**
 * Multi-state action button that morphs icon + label inside one stable footprint.
 */
export function ActionButton({
  state,
  idleLabel,
  busyLabel = 'Working…',
  okLabel = 'Done',
  errLabel = 'Failed',
  className,
  onClick,
  disabled,
  type = 'button',
}: ActionButtonProps) {
  const ok = useMotionOk();
  const label =
    state === 'busy' ? busyLabel : state === 'ok' ? okLabel : state === 'err' ? errLabel : idleLabel;

  const isDisabled = Boolean(disabled) || state === 'busy';

  return (
    <motion.button
      type={type}
      disabled={isDisabled}
      aria-busy={state === 'busy' || undefined}
      onClick={onClick}
      animate={ok && state === 'err' ? { x: [-3, 3, -2, 0] } : { x: 0 }}
      transition={ok && state === 'err' ? { duration: 0.18, ease: EASE.standard } : { duration: 0 }}
      className={`inline-flex min-w-[7.5rem] items-center justify-center gap-1.5 rounded border px-3 py-1.5 text-[13px] font-medium transition-colors disabled:opacity-60 ${STATE_CLASS[state]} ${className ?? ''}`}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={state}
          initial={ok ? { opacity: 0, y: 4 } : false}
          animate={{ opacity: 1, y: 0 }}
          exit={ok ? { opacity: 0, y: -4 } : undefined}
          transition={{ duration: ok ? DUR.fast : 0, ease: EASE.standard }}
          className="inline-flex items-center gap-1.5"
        >
          {state === 'busy' && (
            <Loader2 size={14} aria-hidden="true" className={ok ? 'animate-spin' : undefined} />
          )}
          {state === 'ok' && (
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <motion.path
                d="M3.25 8.5 L6.5 11.75 L12.75 4.75"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                initial={{ pathLength: ok ? 0 : 1 }}
                animate={{ pathLength: 1 }}
                transition={{ duration: ok ? DUR.base : 0, ease: EASE.enter }}
              />
            </svg>
          )}
          {state === 'err' && <CircleAlert size={14} aria-hidden="true" />}
          <span>{label}</span>
        </motion.span>
      </AnimatePresence>
    </motion.button>
  );
}
