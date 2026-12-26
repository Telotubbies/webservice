import { motion } from 'motion/react';
import { DUR, EASE, SPRING } from '../../theme/motion';
import { useMotionOk } from './gate';

export type BirdMood = 'calm' | 'alert' | 'offline' | 'celebrate';

export interface BirdMascotProps {
  mood?: BirdMood;
  size?: number;
  className?: string;
}

const BODY_FILL: Record<BirdMood, string> = {
  calm: 'var(--color-blue)',
  alert: 'var(--color-caution)',
  offline: 'var(--color-ink)',
  celebrate: 'var(--color-ok)',
};

/**
 * Authored geometric vector bird mascot honoring the vissointan mark.
 * Decorative companion (`aria-hidden="true"`); static clean SVG when motion is off.
 */
export function BirdMascot({ mood = 'calm', size = 56, className }: BirdMascotProps) {
  const ok = useMotionOk();
  const offline = mood === 'offline';

  const bodyAnimate = !ok
    ? { y: 0, rotate: 0, scaleY: 1, opacity: offline ? 0.55 : 1 }
    : mood === 'calm'
      ? { y: [0, -2, 0], scaleY: [1, 1.02, 1], rotate: 0, opacity: 1 }
      : mood === 'alert'
        ? { y: [0, -2.5, -1.5], rotate: [0, -6, -4], scaleY: 1.02, opacity: 1 }
        : mood === 'celebrate'
          ? { y: [0, -7, 0, -3, 0], rotate: [0, -5, 3, 0], scaleY: [1, 1.04, 0.96, 1], opacity: 1 }
          : { y: 1.5, rotate: 2, scaleY: 0.98, opacity: 0.55 };

  const bodyTransition = !ok
    ? { duration: 0 }
    : mood === 'calm'
      ? { duration: 3.2, repeat: Infinity, ease: 'easeInOut' as const }
      : mood === 'alert'
        ? { duration: DUR.slow, ease: EASE.enter }
        : mood === 'celebrate'
          ? { duration: 0.62, repeat: 0, ease: EASE.standard }
          : { duration: DUR.base, ease: EASE.standard };

  const wingAnimate = !ok
    ? { rotate: 0, y: 0 }
    : mood === 'calm'
      ? { rotate: [0, -3, 0], y: [0, -0.8, 0] }
      : mood === 'alert'
        ? { rotate: -10, y: -1.5 }
        : mood === 'celebrate'
          ? { rotate: [0, -24, 4, -14, 0], y: [0, -3, 0, -1.5, 0] }
          : { rotate: 4, y: 1 };

  const wingTransition = !ok
    ? { duration: 0 }
    : mood === 'calm'
      ? { duration: 3.2, repeat: Infinity, ease: 'easeInOut' as const }
      : mood === 'celebrate'
        ? { duration: 0.62, repeat: 0, ease: EASE.standard }
        : SPRING.gentle;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      focusable="false"
      data-mood={mood}
      className={`shrink-0 overflow-visible ${className ?? ''}`}
    >
      {/* Minimal geometric perch */}
      <line
        x1="12"
        y1="54"
        x2="52"
        y2="54"
        stroke="var(--color-ink)"
        strokeOpacity="0.28"
        strokeWidth="1.75"
        strokeLinecap="round"
      />

      {/* Perched legs */}
      <path
        d="M29 45 L27 54 M36 45 L38 54"
        stroke="var(--color-ink)"
        strokeOpacity={offline ? 0.45 : 0.85}
        strokeWidth="1.75"
        strokeLinecap="round"
      />

      {/* Bird body group */}
      <motion.g
        style={{ transformOrigin: '32px 44px' }}
        initial={false}
        animate={bodyAnimate}
        transition={bodyTransition}
      >
        {/* Tail */}
        <path
          d="M19 37 L9 32 L14 42 Z"
          fill="var(--color-ink)"
          fillOpacity={offline ? 0.4 : 0.85}
          stroke="var(--color-ink)"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />

        {/* Main geometric torso + head */}
        <path
          d="M18 35 C18 24 26 16 36 16 C43 16 48 21 48 28 C48 39 40 46 29 46 C22 46 18 41 18 35 Z"
          fill={BODY_FILL[mood]}
          fillOpacity={offline ? 0.25 : 0.92}
          stroke="var(--color-ink)"
          strokeWidth="1.75"
          strokeLinejoin="round"
        />

        {/* Crest accent */}
        <path
          d="M34 16 L38 10 L41 17"
          stroke="var(--color-ink)"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Geometric beak */}
        <path
          d="M47 24 L56 26.5 L47.5 30 Z"
          fill={offline ? 'var(--color-ink)' : 'var(--color-caution)'}
          fillOpacity={offline ? 0.45 : 1}
          stroke="var(--color-ink)"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />

        {/* Wing (animated independently) */}
        <motion.g
          style={{ transformOrigin: '28px 31px' }}
          initial={false}
          animate={wingAnimate}
          transition={wingTransition}
        >
          <path
            d="M23 31 C27 27 36 27 39 33 C35 39 26 39 22 35 Z"
            fill="var(--color-ink)"
            fillOpacity={offline ? 0.2 : 0.18}
            stroke="var(--color-ink)"
            strokeWidth="1.75"
            strokeLinejoin="round"
          />
        </motion.g>

        {/* Eye: crisp dot when awake, calm horizontal line when offline */}
        {offline ? (
          <line
            x1="40"
            y1="24.5"
            x2="44"
            y2="24.5"
            stroke="var(--color-ink)"
            strokeWidth="1.75"
            strokeLinecap="round"
          />
        ) : (
          <circle cx="42" cy="24" r="2" fill="var(--color-ink)" />
        )}
      </motion.g>
    </svg>
  );
}
