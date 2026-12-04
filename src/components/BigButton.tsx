import type { ButtonHTMLAttributes, ReactNode } from 'react';

type Variant = 'primary' | 'secondary' | 'danger';

interface BigButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  children: ReactNode;
  variant?: Variant;
  /** Short helper line under the label. Keep it to a handful of words. */
  hint?: string;
  loading?: boolean;
}

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-gradient-to-b from-[#0d7a6f] to-brand text-white shadow-lg shadow-brand/30 active:brightness-90',
  secondary: 'glass-panel text-ink active:bg-white/90',
  danger: 'bg-danger text-white active:brightness-90',
};

/**
 * The product's main action affordance: full width, thumb-reachable, never small.
 *
 * Minimum height comes from the --cuadra-tap token rather than a literal value so
 * the floor is enforced in one place. See .kiro/steering/ux-accessibility.md.
 */
export default function BigButton({
  children,
  variant = 'primary',
  hint,
  loading = false,
  disabled,
  className = '',
  ...rest
}: BigButtonProps) {
  return (
    <button
      type="button"
      aria-busy={loading}
      disabled={disabled || loading}
      className={[
        'flex min-h-tap w-full flex-col items-center justify-center gap-0.5',
        'rounded-xl2 px-5 py-4 text-lg font-semibold',
        'transition-[filter,background-color] disabled:opacity-50',
        'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2',
        VARIANTS[variant],
        className,
      ].join(' ')}
      {...rest}
    >
      <span>{children}</span>
      {hint ? <span className="text-base font-normal opacity-80">{hint}</span> : null}
    </button>
  );
}