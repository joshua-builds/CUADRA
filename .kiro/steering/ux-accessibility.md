---
inclusion: always
---

# UX and accessibility

Context: standing outdoors, daylight, a cracked mid-range Android, one free hand, in a hurry, often facing the other party.

## Hard floors (enforced in review)

| Rule | Value | Source |
|---|---|---|
| Tap target | 56 px | `--cuadra-tap` in `src/styles/tokens.css` |
| Body text | 16 px minimum | `html { font-size: 100% }` |
| Primary action | bottom of the screen | screen layout |
| Contrast | WCAG AA | token palette |
| Status | colour **and** text **and** position | never colour alone |

56 px instead of the usual 44 px because of wet or dusty hands outdoors.

## Reading is not assumed

- Every screen where the user commits offers `SpeakButton`, reading the same words aloud.
- Consent is always available as audio. Consent nobody read is not informed consent.
- Amounts in digits **and** spelled out wherever the user commits (`MoneyBadge`).
- Icons never carry meaning alone.

## One question per screen

The creator flow is a sequence of single decisions with `StepDots`. An interrupted user returns without losing work.

## Offline is normal

Writes are accepted locally and queued, with plain-language state. A queued record never looks identical to a certified one: device time and certified time are shown separately.

## Data costs money

Prepaid plans. Compress on the device and respect `MEDIA_BUDGET_BYTES`.

## Familiar patterns

Borrow the rhythm of the wallet apps Peruvians already use: card lists, one big action, short flows, large legible amounts. Never borrow brand, exact colours or name.

## Errors

What happened and what to do next, one sentence each. No codes, no raw platform errors, the next action as a button.

## System preferences

Respect `prefers-reduced-motion`, `prefers-contrast: more` and the system text scale.