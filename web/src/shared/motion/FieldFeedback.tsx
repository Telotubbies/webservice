import { useEffect, useRef } from 'react';
import { Check, CircleAlert } from 'lucide-react';
import { motionOkNow } from './gate';

/** valid: null = untouched. Bump `shakeKey` on an invalid submit to shake once. */
export function FieldFeedback({ valid, message, shakeKey = 0 }: { valid: boolean | null; message: string; shakeKey?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!shakeKey || valid !== false || !motionOkNow()) return;
    ref.current?.animate({ transform: ['translateX(0)', 'translateX(-4px)', 'translateX(4px)', 'translateX(-2px)', 'translateX(0)'] }, { duration: 280, easing: 'ease-out' });
  }, [shakeKey, valid]);
  if (valid === null) return null;
  const Icon = valid ? Check : CircleAlert;
  return (
    <div ref={ref} role={valid ? 'status' : 'alert'} className={`mt-1 flex items-center gap-1 text-[13px] ${valid ? 'text-[var(--color-ok)]' : 'text-[var(--color-danger)]'}`}>
      <Icon size={14} aria-hidden /> <span>{message}</span>
    </div>
  );
}
