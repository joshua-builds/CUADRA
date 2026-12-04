/**
 * Page frame: title, a "listen" button that reads the screen's main words, the language
 * switch, and the demo banner when payments appear.
 *
 * Owner: [J].
 */
import { useEffect, useState, type ReactNode } from 'react';
import { speak, stopSpeaking, isSpeechAvailable } from '@/lib/speak';
import { useTranslation } from '@/i18n';

interface ScreenProps {
  title: string;
  /** Exactly what the listen button reads. Same words as on screen. */
  listenText: string;
  demoBanner?: boolean;
  children: ReactNode;
  footer?: ReactNode;
}

export function ListenButton({ text }: { text: string }) {
  const { t, locale } = useTranslation();
  const [on, setOn] = useState(false);
  useEffect(() => () => stopSpeaking(), []);
  if (!isSpeechAvailable()) return null;
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={async () => {
        if (on) {
          stopSpeaking();
          setOn(false);
          return;
        }
        setOn(true);
        try {
          await speak(text, locale === 'en' ? 'en-US' : 'es-PE');
        } finally {
          setOn(false);
        }
      }}
      className="inline-flex min-h-tap min-w-tap items-center justify-center gap-2 field rounded-xl2 px-4 text-lg font-semibold text-brand ring-2 ring-inset ring-brand/40"
    >
      <span aria-hidden="true">{on ? '⏹' : '🔈'}</span>
      {on ? t('common.stop') : t('common.listen')}
    </button>
  );
}

export function DemoBanner() {
  const { t } = useTranslation();
  return (
    <p role="note" className="rounded-xl2 border-2 border-dashed border-amber-600 bg-amber-50 p-3 text-lg font-semibold text-amber-900">
      {t('constancia.demo')}
    </p>
  );
}

export default function Screen({ title, listenText, demoBanner = false, children, footer }: ScreenProps) {
  const { t, locale, setLocale } = useTranslation();
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-4 p-4">
      <header className="flex items-center justify-between gap-2">
        <ListenButton text={listenText} />
        <button
          type="button"
          onClick={() => setLocale(locale === 'es' ? 'en' : 'es')}
          className="min-h-tap rounded-xl2 px-4 text-lg font-medium text-muted ring-1 ring-inset ring-black/10"
        >
          {t('app.lang.switch')}
        </button>
      </header>
      <h1 className="text-2xl font-bold">{title}</h1>
      {demoBanner ? <DemoBanner /> : null}
      <div className="flex flex-1 flex-col gap-4">{children}</div>
      {footer ? <footer className="sticky bottom-0 flex flex-col gap-3 bg-surface pb-2 pt-2">{footer}</footer> : null}
    </main>
  );
}

/** A big action button, 64 px or more. */
export function Action({
  children,
  onClick,
  variant = 'primary',
  disabled,
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: 'primary' | 'secondary' | 'quiet';
  disabled?: boolean;
}) {
  const cls = {
    primary: 'bg-brand text-white active:bg-brand-ink',
    secondary: 'bg-white text-ink ring-2 ring-inset ring-black/10 active:bg-black/5',
    quiet: 'bg-transparent text-muted underline',
  }[variant];
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={['min-h-tap w-full rounded-xl2 px-5 py-4 text-xl font-semibold disabled:opacity-50', cls].join(' ')}
    >
      {children}
    </button>
  );
}
