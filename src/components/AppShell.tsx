import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from '@/i18n';

interface AppShellProps {
  children: ReactNode;
  /** Tighter or looser vertical rhythm. */
  gap?: 4 | 5;
}

const THEME_KEY = 'cuadra.theme';

function readTheme(): boolean {
  try {
    return window.localStorage.getItem(THEME_KEY) === 'dark';
  } catch {
    return false;
  }
}

/**
 * Page frame shared by the demo screens: soft colour orbs behind frosted glass, the brand
 * seal with the product name, a light/dark switch and the language switch.
 *
 * Owner: [J].
 */
export default function AppShell({ children, gap = 5 }: AppShellProps) {
  const { locale, setLocale } = useTranslation();
  const [dark, setDark] = useState(readTheme);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    try {
      window.localStorage.setItem(THEME_KEY, dark ? 'dark' : 'light');
    } catch {
      // Private mode: the theme just will not persist.
    }
  }, [dark]);

  return (
    <div className="relative mx-auto flex min-h-dvh w-full max-w-md flex-col overflow-hidden md:max-w-2xl lg:max-w-3xl">
      <div aria-hidden="true" className="print:hidden pointer-events-none absolute -left-16 -top-16 h-72 w-72 rounded-full bg-[#0d7a6f]/35 blur-3xl" />
      <div aria-hidden="true" className="print:hidden pointer-events-none absolute -right-20 top-64 h-72 w-72 rounded-full bg-ok/25 blur-3xl" />
      <div aria-hidden="true" className="print:hidden pointer-events-none absolute -left-12 bottom-12 h-64 w-64 rounded-full bg-amber-500/25 blur-3xl" />

      <header className="relative z-10 flex print:hidden items-center justify-between gap-2 px-5 pb-2 pt-5 md:px-10 md:pt-8">
        <div className="flex items-center gap-3">
          <div className="glass-panel flex h-12 w-12 shrink-0 items-center justify-center rounded-full">
            <svg viewBox="0 0 48 48" className="h-10 w-10 text-brand" aria-hidden="true">
              <circle cx="24" cy="24" r="20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="2.5 3" opacity="0.55" />
              <circle cx="24" cy="24" r="15" fill="currentColor" opacity="0.14" />
              <path d="M13 26c2-2 5-2 7 0l3 3 11-11" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
          <span className="text-2xl font-extrabold leading-none text-ink">Cuadra</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setLocale(locale === 'es' ? 'en' : 'es')}
            aria-label={locale === 'es' ? 'English' : 'Español'}
            className="glass-panel flex h-12 min-w-12 items-center justify-center rounded-full px-3 text-base font-bold text-ink"
          >
            {locale === 'es' ? 'EN' : 'ES'}
          </button>
          <button
            type="button"
            onClick={() => setDark((d) => !d)}
            aria-label={dark ? 'Modo claro' : 'Modo oscuro'}
            aria-pressed={dark}
            className="glass-panel flex h-12 w-12 items-center justify-center rounded-full text-xl text-ink"
          >
            <span aria-hidden="true">{dark ? '☀' : '☾'}</span>
          </button>
        </div>
      </header>

      <main className={`relative z-10 flex flex-1 flex-col gap-${gap} px-5 pb-6 pt-3 md:px-10 md:pb-10`}>{children}</main>
    </div>
  );
}
