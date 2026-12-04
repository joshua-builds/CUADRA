import { Link } from 'react-router-dom';
import Cuadrito from '@/components/Cuadrito';
import { useTranslation } from '@/i18n';

/**
 * About screen.
 *
 * What Cuadra is and what it is not, in plain words, including the real limits of this
 * demonstration. Required by product-rules.md.
 *
 * Owner: [J].
 */
export default function About() {
  const { t } = useTranslation();
  const lines = ['demo.about.l1', 'demo.about.l2', 'demo.about.l3', 'demo.about.l4', 'demo.about.l5'] as const;

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-4 p-4">
      <div className="flex items-center gap-3">
        <Cuadrito size={64} />
        <h1 className="text-2xl font-semibold text-ink">{t('about.title')}</h1>
      </div>
      <ul className="flex flex-col gap-3">
        {lines.map((key) => (
          <li key={key} className="rounded-xl2 bg-white p-4 text-lg text-ink ring-1 ring-inset ring-black/5">
            {t(key)}
          </li>
        ))}
      </ul>
      <Link to="/" className="py-3 text-center text-lg font-medium text-brand underline">
        {t('demo.about.back')}
      </Link>
    </main>
  );
}
