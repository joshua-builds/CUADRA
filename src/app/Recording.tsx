import { useTranslation } from '@/i18n';

/**
 * Recording screen.
 *
 * Audio note plus up to three compressed photos. No mandatory video: see .kiro/specs/consent-and-recording.
 *
 * Owner: [R]. Screens read and write exclusively through \src/features/api\.
 * Importing Firebase here is a review blocker. See .kiro/steering/architecture.md.
 */
export default function Recording() {
  const { t } = useTranslation();

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-4 p-4">
      <h1 className="text-2xl font-semibold text-ink">{t('recording.title')}</h1>
      <p className="text-base text-muted">{t('common.placeholder')}</p>
      {/* TODO(Recording): implement against .kiro/specs. Keep this file free of data access. */}
    </main>
  );
}