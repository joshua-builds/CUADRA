import type { ReactNode } from 'react';

interface ActionCardProps {
  title: string;
  subtitle?: string;
  icon?: ReactNode;
  onClick?: () => void;
  /** Right-hand slot, usually a MoneyBadge or a RoleTag. */
  trailing?: ReactNode;
}

/**
 * Tappable card used for the agreement list and the home shortcuts.
 * Mirrors the card rhythm Peruvian users already know from wallet apps.
 */
export default function ActionCard({
  title,
  subtitle,
  icon,
  onClick,
  trailing,
}: ActionCardProps) {
  const interactive = typeof onClick === 'function';

  return (
    <div
      role={interactive ? 'button' : undefined}
      tabIndex={interactive ? 0 : undefined}
      onClick={onClick}
      onKeyDown={(e) => {
        if (!interactive) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onClick?.();
        }
      }}
      className={[
        'flex min-h-tap items-center gap-3 rounded-xl2 bg-white p-4',
        'ring-1 ring-inset ring-black/5',
        interactive ? 'cursor-pointer active:bg-black/5' : '',
      ].join(' ')}
    >
      {icon ? <div className="shrink-0 text-brand">{icon}</div> : null}
      <div className="min-w-0 flex-1">
        <p className="truncate text-lg font-medium text-ink">{title}</p>
        {subtitle ? <p className="truncate text-base text-muted">{subtitle}</p> : null}
      </div>
      {trailing ? <div className="shrink-0">{trailing}</div> : null}
    </div>
  );
}