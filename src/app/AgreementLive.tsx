import { useTranslation } from '@/i18n';

/**
 * AgreementLive screen.
 *
 * Live agreement: stage bar, simulated payments, event timeline. Read-mostly for both sides.
 *
 * Owner: [R]. Screens read and write exclusively through \src/features/api\.
 * Importing Firebase here is a review blocker. See .kiro/steering/architecture.md.
 */
export default function AgreementLive() {
  const { t } = useTranslation();

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-4 p-4">
      <h1 className="text-2xl font-semibold text-ink">{t('agreementLive.title')}</h1>
      <p className="text-base text-muted">{t('common.placeholder')}</p>
      {/* TODO(AgreementLive): implement against .kiro/specs. Keep this file free of data access. */}
    </main>
  );
}