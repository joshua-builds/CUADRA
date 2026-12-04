/**
 * Minimal translation access.
 *
 * Spanish is the source of truth: it is the language of the users and of the
 * legal text. English exists for the judges and for documentation parity.
 * A missing key is a loud failure in development and a readable fallback in
 * production, never a blank screen.
 *
 * Owner: [J]. See .kiro/steering/i18n-voice.md.
 */
import demoEn from './demo.en.json';
import demoEs from './demo.es.json';
import en from './en.json';
import es from './es.json';

export type Locale = 'es' | 'en';

// The demo screens keep their own strings in demo.*.json so they never collide with the
// conversation strings in es.json and en.json.
const BUNDLES: Record<Locale, Record<string, string>> = {
  es: { ...es, ...demoEs },
  en: { ...en, ...demoEn },
};

let active: Locale = 'es';

export function setLocale(locale: Locale): void {
  active = locale;
  document.documentElement.lang = locale;
}

export function getLocale(): Locale {
  return active;
}

export function translate(key: string, vars?: Record<string, string | number>): string {
  const raw = BUNDLES[active][key] ?? BUNDLES.es[key];

  if (raw === undefined) {
    if (import.meta.env.DEV) throw new Error(`Missing translation key: ${key}`);
    return key;
  }

  if (!vars) return raw;
  return raw.replace(/\{(\w+)\}/g, (match, name: string) => String(vars[name] ?? match));
}

export function useTranslation(): {
  t: typeof translate;
  locale: Locale;
  setLocale: typeof setLocale;
} {
  return { t: translate, locale: active, setLocale };
}