import { useTranslation } from '@/i18n';

/**
 * Welcome screen.
 *
 * First run. Explains in one sentence what Cuadra does and offers a single action. No sign-up wall.
 *
 * Owner: [J]. Screens read and write exclusively through \src/features/api\.
 * Importing Firebase here is a review blocker. See .kiro/steering/architecture.md.
 */
export default function Welcome() {
  const { t } = useTranslation();

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-4 p-4">
      <h1 className="text-2xl font-semibold text-ink">{t('welcome.title')}</h1>
      <p className="text-base text-muted">{t('common.placeholder')}</p>
      {/* TODO(Welcome): implement against .kiro/specs. Keep this file free of data access. */}
    </main>
  );
}