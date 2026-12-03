import type { Money } from '@/shared/types';
import { formatMoney, moneyInWords } from '@/shared/money';

interface MoneyBadgeProps {
  value: Money;
  /** Renders the amount spelled out underneath. Required on Review and Confirm. */
  withWords?: boolean;
  size?: 'sm' | 'lg';
}

/**
 * Displays an amount. Money is always an integer of minor units plus a currency,
 * never a float: see src/shared/types.ts.
 *
 * On any screen where the user is about to commit, the spelled-out form is shown
 * too. A misread digit is the single most expensive error in this product.
 */
export default function MoneyBadge({ value, withWords = false, size = 'sm' }: MoneyBadgeProps) {
  return (
    <span className="inline-flex flex-col items-end">
      <span
        className={[
          'font-semibold tabular-nums text-ink',
          size === 'lg' ? 'text-2xl' : 'text-lg',
        ].join(' ')}
      >
        {formatMoney(value)}
      </span>
      {withWords ? (
        <span className="text-base text-muted">{moneyInWords(value)}</span>
      ) : null}
    </span>
  );
}