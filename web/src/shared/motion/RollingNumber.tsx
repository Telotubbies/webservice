import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, type ReactNode } from 'react';
import { DUR, EASE } from '../../theme/motion';
import { useMotionOk } from './gate';

export interface RollingNumberProps {
  value: string;
  className?: string;
}

const isDigit = (ch: string) => ch >= '0' && ch <= '9';

/**
 * Displays a formatted numeric string with tabular-nums.
 * Digits 0-9 roll vertically on change; punctuation and units stay stationary.
 */
export function RollingNumber({ value, className }: RollingNumberProps) {
  const ok = useMotionOk();
  if (!ok) {
    return <span className={`tabular-nums ${className ?? ''}`}>{value}</span>;
  }

  const chars = Array.from(value);
  return (
    <span className={`inline-flex items-baseline tabular-nums ${className ?? ''}`}>
      <span className="sr-only">{value}</span>
      <span aria-hidden="true" className="inline-flex items-baseline">
        {chars.map((ch, idx) => {
          const slotKey = `r${chars.length - 1 - idx}`;
          if (!isDigit(ch)) {
            return (
              <span key={slotKey} className="inline-block whitespace-pre">
                {ch}
              </span>
            );
          }
          return (
            <span key={slotKey} className="relative inline-block overflow-hidden align-baseline">
              <span className="invisible select-none">0</span>
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.span
                  key={ch}
                  initial={{ y: '65%', opacity: 0 }}
                  animate={{ y: '0%', opacity: 1 }}
                  exit={{ y: '-65%', opacity: 0 }}
                  transition={{ duration: DUR.base, ease: EASE.standard }}
                  className="absolute inset-0 inline-flex items-baseline justify-center"
                >
                  {ch}
                </motion.span>
              </AnimatePresence>
            </span>
          );
        })}
      </span>
    </span>
  );
}

export type ValueFlashTone = 'neutral' | 'warn' | 'alarm';

export interface ValueFlashProps {
  trigger: string | number | null | undefined;
  tone?: ValueFlashTone;
  className?: string;
  children?: ReactNode;
}

const TONE_BG: Record<ValueFlashTone, string> = {
  neutral: 'bg-[var(--color-blue)]',
  warn: 'bg-[var(--color-caution)]',
  alarm: 'bg-[var(--color-danger)]',
};

/**
 * Flashes a brief 320ms subtle tint overlay whenever `trigger` changes after initial mount.
 * No flash on initial mount; no flash when motion is off.
 */
export function ValueFlash({ trigger, tone = 'neutral', className, children }: ValueFlashProps) {
  const ok = useMotionOk();
  const mounted = useRef(false);
  const prev = useRef(trigger);
  const overlayRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      prev.current = trigger;
      return;
    }
    if (Object.is(prev.current, trigger)) return;
    prev.current = trigger;
    if (!ok) return;
    overlayRef.current?.animate(
      [{ opacity: 0.24 }, { opacity: 0 }],
      { duration: 320, easing: 'cubic-bezier(0.2, 0, 0, 1)', fill: 'forwards' },
    );
  }, [trigger, ok]);

  return (
    <span className={`relative inline-block overflow-hidden rounded ${className ?? ''}`}>
      {children}
      <span
        ref={overlayRef}
        aria-hidden="true"
        style={{ opacity: 0 }}
        className={`pointer-events-none absolute inset-0 ${TONE_BG[tone]}`}
      />
    </span>
  );
}
