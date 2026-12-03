import { useTranslation } from '@/i18n';

/**
 * Invite screen.
 *
 * Produces the single-use WhatsApp link for the counterpart. Shows the link state, never the counterpart personal data.
 *
 * Owner: [R]. Screens read and write exclusively through \src/features/api\.
 * Importing Firebase here is a review blocker. See .kiro/steering/architecture.md.
 */
export default function Invite() {
  const { t } = useTranslation();

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-4 p-4">
      <h1 className="text-2xl font-semibold text-ink">{t('invite.title')}</h1>
      <p className="text-base text-muted">{t('common.placeholder')}</p>
      {/* TODO(Invite): implement against .kiro/specs. Keep this file free of data access. */}
    </main>
  );
}