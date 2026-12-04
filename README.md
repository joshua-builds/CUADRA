# Cuadra

A fast, verifiable record of what two people agreed on, built for Peru's informal economy.

Most of Peru's workforce is informal and deals are closed by word of mouth. When a price changes at the last minute, neither side can prove what was agreed, and a worker with years of kept deals has nothing a lender can look at. The agreement itself is already valid under Peruvian law (Código Civil, art. 1352). What is missing is proof.

> **Status: architecture scaffold.** Structure, shared contracts and rules are in place. Screens, components and features are stubs for the team to implement. Each area has a spec with a task list in `.kiro/specs/`.

## How it works

1. The creator dictates the deal (what, how much, by when), corrects it, and confirms with the phone's fingerprint through a WebAuthn passkey.
2. The counterpart opens a WhatsApp link and taps once. No install, no account.
3. The record gets a content hash, a server timestamp and a hash-chained event log, so any later change is detectable.

## What it is not

Not a notarised contract, and not a digital signature with legal equivalence under Ley 27269. It is admissible evidence and nothing more. Payments in this project are simulated. The rules are in `.kiro/steering/product-rules.md`.

## Stack

React 18, TypeScript (strict), Vite, Tailwind, React Router, Zod, WebAuthn, and Firebase (Auth, Firestore, Storage, App Check, Hosting).

## Run it

Needs Node 20 or later. The emulators also need Java 17 and the Firebase CLI (`npm i -g firebase-tools`).

```bash
npm install
# copy .env.example to .env.local and fill in the Firebase values
npm run emulators   # terminal 1
npm run seed        # terminal 2: demo agreements
npm run dev         # terminal 3
```

## Repository map

`[A]` architect, `[R]` Rogger (domain logic), `[J]` Josep (interface). The letter is the initial of the person. The marker is repeated in each file header and means review responsibility, not exclusive write access.

| Path | Owner | What lives there |
|---|---|---|
| `.kiro/` | A | Steering, specs, hooks and MCP config |
| `.github/` | A | CI, deploy, PR template |
| `src/app`, `src/components`, `src/i18n` | J | Screens, UI components, Spanish and English strings |
| `src/features/**`, `src/shared/types.ts`, `src/shared/schemas.ts` | R | Domain logic and data contracts |
| `src/lib`, `src/shared/transitions.ts`, `src/styles` | A | Firebase, App Check, AI, metrics, speech, WebAuthn config, state machine, tokens |
| `firestore.rules`, `storage.rules`, `tests/rules`, `scripts` | A | Security rules, their tests, demo data |

Screens reach data only through `src/features/api`. See `.kiro/steering/architecture.md`.

## Read next

- `.kiro/steering/`: the rules every contributor and every Kiro session follows.
- `.kiro/specs/`: what to build, with requirements, design and tasks.
- `docs/discovery/`: problem, users, legal notes, risks and open decisions (in Spanish).

## Assumptions

- **Proof level before anyone confirms.** `Participant.proofLevel` starts at `'confirmed'` with `confirmedAt: null`, because the type has no "none" level. `confirmedAt` is what says nobody has confirmed yet.
- **`updateTerms` is stricter than the Firestore rules, on purpose.** Only the creator may edit terms (the rules allow any participant), and terms of a `cancelled` agreement cannot change (the rules freeze them from `signed` on, which leaves `cancelled` editable). The rules are still the real boundary.

- **14 agreement status changes record no timeline event yet.** `AgreementEvent['kind']` has no kind for them, and no kind was invented. They change the status and leave the chain as it was, so the chain does not tell the whole story until kinds are added (a change to `src/shared/types.ts` and `firestore.rules`). The changes are: `recorded -> in_review`, `in_review -> recorded`, `invited -> expired`, `active -> completed`, `disputed -> active`, `disputed -> completed`, and `cancelled` from `draft`, `consented`, `recorded`, `in_review`, `signed`, `invited`, `expired` and `disputed`. A test lists them and fails when one gains a kind.
- **`updateTerms` records `terms_corrected` even when the text did not change.** Every call is a correction the creator submitted, so every call leaves an event.

## Known limitations

- **Redaction leaks.** `src/features/record/redact.ts` removes 8-digit DNI numbers, 9-digit mobile phones (with optional `+51`) and the display names of the two parties. It does not catch numbers dictated in words ("nueve uno dos..."), names that are not the two display names, or landlines, carné, RUC and passport numbers. El audio crudo se envía a Gemini; redact solo protege el texto.
- **Confidence threshold.** Model suggestions below `REVIEW_THRESHOLD` (0.7, in `src/lib/ai.ts`) are left blank. The value is a starting point, to be calibrated with real use.

## License

MIT. See `LICENSE`.
