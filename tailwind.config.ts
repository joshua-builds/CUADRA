import type { Config } from 'tailwindcss';

// Design tokens live in src/styles/tokens.css as CSS custom properties so that
// Tailwind utilities and raw CSS stay in sync. See .kiro/steering/ux-accessibility.md.
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          DEFAULT: 'rgb(var(--cuadra-brand) / <alpha-value>)',
          ink: 'rgb(var(--cuadra-brand-ink) / <alpha-value>)',
        },
        surface: 'rgb(var(--cuadra-surface) / <alpha-value>)',
        ink: 'rgb(var(--cuadra-ink) / <alpha-value>)',
        muted: 'rgb(var(--cuadra-muted) / <alpha-value>)',
        danger: 'rgb(var(--cuadra-danger) / <alpha-value>)',
        ok: 'rgb(var(--cuadra-ok) / <alpha-value>)',
      },
      borderRadius: { xl2: 'var(--cuadra-radius)' },
      minHeight: { tap: 'var(--cuadra-tap)' },
      minWidth: { tap: 'var(--cuadra-tap)' },
      fontSize: {
        // Floor sizes: nothing in the product ships below 16px. See ux-accessibility.md.
        base: ['1rem', '1.55'],
        lg: ['1.125rem', '1.5'],
        xl: ['1.375rem', '1.35'],
        '2xl': ['1.75rem', '1.25'],
      },
    },
  },
  plugins: [],
} satisfies Config;