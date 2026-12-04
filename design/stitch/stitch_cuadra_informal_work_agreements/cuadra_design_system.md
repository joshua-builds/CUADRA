---
name: "Cuadra Liquid Glass Design System"
description: "Mobile-first Liquid Glass design system in light and dark modes for Cuadra, a friendly Spanish 'constancia' PWA for informal work."
---

## Overview

Cuadra helps two people record what they agreed on for informal work such as construction and remodeling—creating a clear **constancia** (not a legal contract). The visual language is **Liquid Glass**: a deep navy-teal gradient mesh (dark mode default) with glowing teal, emerald, and soft amber orbs behind multi-layered frosted glass cards (`white 6–10%` in dark mode), glowing semantic status pills, a circular **Sello de Confianza** brand seal, and glossy pill-shaped primary buttons. Built for Android (`390x844`) with **dark mode** as default and a **light mode** toggle at top right, keeping WCAG AA contrast and 5th-grade Spanish clarity.

## Colors

Light mode uses luminous mist surfaces over a soft teal-emerald-amber gradient mesh; dark mode uses deep navy-teal surfaces (`#061A20`) with glowing orbs. Primary actions use glossy deep teal/emerald (`#005A5B` / `#0D7A6F`). Semantic colors remain strict: **green** for yes/approved/ready, **amber** for waiting/demo/needs review, and **red** used sparingly for no/alert.

```yaml
colors:
  primary: "#005A5B"
  on-primary: "#FFFFFF"
  primary-container: "#0D7A6F"
  on-primary-container: "#D9FFF8"
  success: "#15803D"
  on-success: "#FFFFFF"
  success-container: "#DCFCE7"
  on-success-container: "#14532D"
  warning: "#B45309"
  on-warning: "#FFFFFF"
  warning-container: "#FEF3C7"
  on-warning-container: "#78350F"
  error: "#B91C1C"
  on-error: "#FFFFFF"
  error-container: "#FEE2E2"
  on-error-container: "#7F1D1D"
  light:
    surface: "#E8F5F3"
    on-surface: "#0F2426"
    on-surface-variant: "#2C474A"
    glass-fill: "#FFFFFF"
    outline: "#4A6B6E"
    outline-variant: "#B8D4D2"
  dark:
    surface: "#06181E"
    on-surface: "#F0FDFB"
    on-surface-variant: "#B8DAD6"
    glass-fill: "#0E2A33"
    outline: "#6FA3A0"
    outline-variant: "#1E454E"
```

## Typography

**Plus Jakarta Sans** provides rounded, friendly geometric clarity for all headings, body copy, and button labels, paired with **Source Code Pro** for verification hash chips. Headings run `28px–34px` bold, body copy is at least `17px`, and all monetary amounts use `tabular-nums` bold.

```yaml
typography:
  display-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 34px
    fontWeight: 800
    lineHeight: 40px
    letterSpacing: -0.3px
  display-lg-mobile:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 30px
    fontWeight: 800
    lineHeight: 36px
    letterSpacing: -0.25px
  headline-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 28px
    fontWeight: 800
    lineHeight: 34px
    letterSpacing: -0.2px
  headline-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 22px
    fontWeight: 700
    lineHeight: 28px
    letterSpacing: -0.1px
  title-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 19px
    fontWeight: 700
    lineHeight: 25px
    letterSpacing: 0px
  title-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 17px
    fontWeight: 700
    lineHeight: 23px
    letterSpacing: 0px
  body-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 18px
    fontWeight: 500
    lineHeight: 26px
    letterSpacing: 0px
  body-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 17px
    fontWeight: 500
    lineHeight: 25px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 18px
    fontWeight: 800
    lineHeight: 22px
    letterSpacing: 0.1px
  label-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 15px
    fontWeight: 700
    lineHeight: 20px
    letterSpacing: 0.1px
  label-sm:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 13px
    fontWeight: 700
    lineHeight: 18px
    letterSpacing: 0.2px
  mono-sm:
    fontFamily: "Source Code Pro"
    fontSize: 13px
    fontWeight: 600
    lineHeight: 18px
    letterSpacing: 0.3px
```

## Layout & Spacing

Mobile-first single-column layout (`390x844`) with 2–3 depth layers of frosted glass floating over the gradient mesh. Primary actions sit in a floating glass bottom dock with `min-h-[64px]` pill buttons.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 32px
  page-margin: 20px
```

## Elevation & Depth

Every card, bar, chip, and dock is **frosted glass** (`backdrop-filter: blur(28px)`), with a 1px inner highlight border (bright top-left fading to subtle bottom-right) and soft colored ambient shadows. Never use flat white cards, hard gray borders, or plain solid backgrounds.

## Shapes

Generous liquid-glass radii (`24px–32px`) for cards and docks, paired with `full` pill shapes for all primary/secondary buttons, status chips, and circular glass speaker/theme controls.

```yaml
rounded:
  sm: 12px
  DEFAULT: 16px
  md: 20px
  lg: 24px
  xl: 28px
  2xl: 32px
  full: 9999px
```

## Motion & Micro-interaction

Calm, fluid motion for glass ripples, shimmering AI badges, and glowing status paths. Strictly honours `prefers-reduced-motion: reduce`, making orbs, ripples, and shimmers static.

```yaml
motion:
  state-change:
    duration: 150ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 280ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  pulse-gentle:
    duration: 2000ms
    delay: 0ms
    timingFunction: ease-in-out
```

## Voice & Content Strategy

- **Tone:** Warm, plain-spoken, 5th-grade Spanish.
- **Required terms:** `Etapa`, `Acuerdo` / `Constancia`, `Confirmar con tu huella`.
- **Accessibility:** Round glass speaker button (`Escuchar`) + theme toggle at top right of every screen. `"Modo demostración"` frosted amber glass strip on payment screens. Quiet, low-emphasis styling for `"No quiero confirmar"` and destructive actions.
- **Brand Motif:** Circular glass **Sello de Confianza** (handshake + checkmark + faint hash ring) used as logo, confirmed stamp, and PDF watermark.

## Components

- **Banner** → `@components/banner.html` — `banner-info`, `banner-with-action`, `banner-dismissible`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Chip** → `@components/chip.html` — `chip-action`, `chip-input`, `chip-with-icon`
- **Tabs** → `@components/tabs.html` — `tabs-horizontal`, `tabs-with-icon`
