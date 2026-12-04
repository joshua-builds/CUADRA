/**
 * The microphone button. Four states that differ by colour, shape, icon, text and motion,
 * never by colour alone (ux-accessibility.md). 96 px, above the 64 px floor.
 *
 * Owner: [J]. Motion only with `motion-safe:`, so "reduce motion" turns it into a still glow.
 */
import { useTranslation } from '@/i18n';

export type MicState = 'listening' | 'processing' | 'speaking' | 'paused';

const STYLE: Record<MicState, { ring: string; body: string; shape: string; icon: string }> = {
  listening: {
    ring: 'shadow-[0_0_0_10px_rgb(22_128_85/0.25),0_0_36px_8px_rgb(22_128_85/0.55)] motion-safe:animate-pulse',
    body: 'bg-ok text-white',
    shape: 'rounded-full',
    icon: '🎤',
  },
  processing: {
    ring: 'shadow-[0_0_0_10px_rgb(217_119_6/0.25),0_0_30px_6px_rgb(217_119_6/0.5)]',
    body: 'bg-amber-600 text-white',
    shape: 'rounded-3xl',
    icon: '⋯',
  },
  speaking: {
    ring: 'shadow-[0_0_0_10px_rgb(13_122_111/0.25),0_0_30px_6px_rgb(13_122_111/0.55)]',
    body: 'bg-brand text-white',
    shape: 'rounded-full',
    icon: '🔊',
  },
  paused: {
    ring: 'ring-4 ring-black/20',
    body: 'bg-white text-ink',
    shape: 'rounded-2xl',
    icon: '⏸',
  },
};

interface MicButtonProps {
  state: MicState;
  level?: number;
  onPress(): void;
}

export default function MicButton({ state, level = 0, onPress }: MicButtonProps) {
  const { t } = useTranslation();
  const s = STYLE[state];
  const label = t(`cuadrito.state.${state}`);
  const bars = [0.4, 0.7, 1, 0.7, 0.4];
  return (
    <div className="flex flex-col items-center gap-3">
      <button
        type="button"
        onClick={onPress}
        aria-label={label}
        aria-live="polite"
        data-state={state}
        className={['grid h-24 w-24 place-items-center text-4xl transition-all', s.shape, s.body, s.ring].join(' ')}
      >
        <span aria-hidden="true">{s.icon}</span>
      </button>
      <div className="flex h-8 items-end gap-1" aria-hidden="true">
        {bars.map((b, i) => (
          <span
            key={i}
            className={['w-2 rounded-full', state === 'listening' ? 'bg-ok' : 'bg-black/15'].join(' ')}
            style={{ height: `${Math.max(4, Math.round((state === 'listening' ? Math.max(level, 0.15) : 0.1) * b * 32))}px` }}
          />
        ))}
      </div>
      <p className="text-xl font-semibold">{label}</p>
    </div>
  );
}
