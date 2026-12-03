import { useTranslation } from '@/i18n';

/**
 * Consent screen.
 *
 * Plain-language consent with an audio playback option. Must be given before any capture starts.
 *
 * Owner: [R]. Screens read and write exclusively through \src/features/api\.
 * Importing Firebase here is a review blocker. See .kiro/steering/architecture.md.
 */
export default function Consent() {
  const { t } = useTranslation();

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-4 p-4">
      <h1 className="text-2xl font-semibold text-ink">{t('consent.title')}</h1>
      <p className="text-base text-muted">{t('common.placeholder')}</p>
      {/* TODO(Consent): implement against .kiro/specs. Keep this file free of data access. */}
    </main>
  );
}