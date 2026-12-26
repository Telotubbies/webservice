import { AnimatePresence, motion } from 'motion/react';
import { Check, Copy } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { DUR, EASE, SPRING } from '../../theme/motion';
import { useMotionOk } from './gate';

export interface CopyButtonProps {
  text: string;
  label?: string;
  copiedLabel?: string;
  className?: string;
  size?: number;
}

const COPIED_MS = 1400;

/**
 * Copies text to clipboard, morphs Copy -> Check with spring scale,
 * and shows a brief floating pill above the button.
 */
export function CopyButton({
  text,
  label = 'Copy',
  copiedLabel = 'Copied',
  className,
  size = 14,
}: CopyButtonProps) {
  const ok = useMotionOk();
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timer.current != null) clearTimeout(timer.current);
  }, []);

  const handleCopy = () => {
    navigator.clipboard?.writeText(text).catch(() => {});
    if (timer.current != null) clearTimeout(timer.current);
    setCopied(true);
    timer.current = setTimeout(() => {
      setCopied(false);
      timer.current = null;
    }, COPIED_MS);
  };

  return (
    <span className="relative inline-flex items-center">
      <button
        type="button"
        onClick={handleCopy}
        aria-label={copied ? copiedLabel : label}
        className={`inline-flex items-center justify-center gap-1 rounded border border-line bg-panel px-2 py-1 text-[13px] text-ink hover:bg-panel-2 ${className ?? ''}`}
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={copied ? 'check' : 'copy'}
            initial={ok ? { scale: 0.65, opacity: 0 } : false}
            animate={{ scale: 1, opacity: 1 }}
            exit={ok ? { scale: 0.65, opacity: 0 } : undefined}
            transition={ok ? SPRING.snappy : { duration: 0 }}
            className="inline-flex items-center"
          >
            {copied ? (
              <Check size={size} aria-hidden="true" className="text-[var(--color-ok)]" />
            ) : (
              <Copy size={size} aria-hidden="true" />
            )}
          </motion.span>
        </AnimatePresence>
      </button>

      <AnimatePresence>
        {copied && (
          <motion.span
            aria-hidden="true"
            initial={ok ? { opacity: 0, y: 4, scale: 0.94 } : false}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={ok ? { opacity: 0, y: -2, scale: 0.96 } : undefined}
            transition={{ duration: ok ? DUR.fast : 0, ease: EASE.standard }}
            className="pointer-events-none absolute -top-7 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-chrome px-2 py-0.5 text-[11px] font-medium text-white shadow-card"
          >
            {copiedLabel}
          </motion.span>
        )}
      </AnimatePresence>

      <span className="sr-only" role="status" aria-live="polite">
        {copied ? copiedLabel : ''}
      </span>
    </span>
  );
}
