interface StepDotsProps {
  total: number;
  /** 1-based index of the current step. */
  current: number;
  label?: string;
}

/**
 * Progress indicator for the creator flow.
 *
 * The count is also exposed as text, because dots alone are not readable for
 * users with low vision or on a cracked screen in daylight.
 */
export default function StepDots({ total, current, label }: StepDotsProps) {
  return (
    <div className="flex items-center gap-2" aria-label={label}>
      <div className="flex gap-1.5" role="presentation">
        {Array.from({ length: total }, (_, i) => (
          <span
            key={i}
            className={[
              'h-2 rounded-full transition-all',
              i + 1 === current ? 'w-6 bg-brand' : 'w-2 bg-black/15',
            ].join(' ')}
          />
        ))}
      </div>
      <span className="text-base text-muted">
        {current}/{total}
      </span>
    </div>
  );
}