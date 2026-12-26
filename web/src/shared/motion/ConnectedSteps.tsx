import { connectorFill } from './logic';
import { DUR } from '../../theme/motion';
import { tr, useMotionOk } from './gate';

export function ConnectedSteps({ steps, current }: { steps: string[]; current: number }) {
  const ok = useMotionOk();
  return (
    <ol className="flex items-center" aria-label="Progress">
      {steps.map((s, i) => (
        <li key={s} className="flex items-center" aria-current={i === current ? 'step' : undefined}>
          {i > 0 && (
            <span className="mx-2 h-0.5 w-10 overflow-hidden rounded bg-line" aria-hidden>
              <span className="block h-full w-full origin-left bg-[var(--color-blue)]"
                style={{ transform: `scaleX(${connectorFill(i, current)})`, transition: tr(ok, DUR.slow) }} />
            </span>
          )}
          <span className={`grid h-6 w-6 place-items-center rounded-full border text-[12px] ${i <= current ? 'border-[var(--color-blue)] bg-[var(--color-blue)] text-on-accent' : 'border-line text-ink-46'}`}>{i + 1}</span>
          <span className={`ml-1.5 text-[13px] ${i <= current ? 'text-ink' : 'text-ink-46'}`}>{s}</span>
        </li>
      ))}
    </ol>
  );
}
