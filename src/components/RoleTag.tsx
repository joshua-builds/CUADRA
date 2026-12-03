import type { Role } from '@/shared/types';

const COPY: Record<Role, { label: string; className: string }> = {
  provider: { label: 'Hace el trabajo', className: 'bg-brand/10 text-brand-ink' },
  client: { label: 'Paga el trabajo', className: 'bg-ok/10 text-ink' },
};

/**
 * Names a participant's side of the agreement in plain language.
 *
 * "Provider" and "client" are internal terms. The user sees what the person
 * actually does, which removes any guessing about who owes what.
 */
export default function RoleTag({ role }: { role: Role }) {
  const { label, className } = COPY[role];
  return (
    <span className={['rounded-full px-3 py-1 text-base font-medium', className].join(' ')}>
      {label}
    </span>
  );
}