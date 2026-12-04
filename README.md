# Cuadra

A fast, verifiable record of what two people agreed on, built for Peru's informal economy.

Most of Peru's workforce is informal and deals are closed by word of mouth. When a price changes at the last minute, neither side can prove what was agreed, and a worker with years of kept deals has nothing a lender can look at. The agreement itself is already valid under Peruvian law (Código Civil, art. 1352). What is missing is proof.

> **Status: single-device demo.** The full flow runs in the browser, from talking with Cuadrito to a simulated stage payment, on an in-memory store. Firestore rules, invites and consent are built and tested against the emulator, but the demo screens do not use them yet.

## Demo: run it

Needs Node 20 or later. No Firebase project, no keys and no `.env` file are needed for the demo.

```bash
npm install
npm run dev
```

Open the address Vite prints (for example `http://localhost:5173`) in Chrome, on a phone or a desktop with a microphone.

1. **Welcome.** Tap "Toca para hablar con Cuadrito". Nothing is asked for before that tap.
2. **Conversation.** Cuadrito reads a short notice aloud, then asks for the microphone. Say for example "quiero pintar la sala y el comedor, cobro 800 soles". It asks at most three questions. Try "te presto 500 soles a interés": it refuses loans. If the microphone is refused, the conversation continues as text with quick-reply buttons.
3. **Review.** The summary with the amount in digits and in words. "Confirmar" uses a **demo confirmation**, not a fingerprint.
4. **Invite.** A link and a QR code. "Ver como la otra persona" switches the same phone to the other person.
5. **The other person.** One tap: "Sí, estoy de acuerdo". The discreet way out: "No quiero confirmar".
6. **Live agreement.** Stages, "Ya terminé" for the worker, "Aprobar y pagar" for the client, a `SIM-` payment reference and the "Modo demostración" banner.

Two agreements are loaded when the page opens: one already advanced (`/acuerdo/demo-live`) and one waiting for the other person (`/c/demo-fachada`). Reloading the page starts the demo again from them. `npm run seed` is for the Firebase emulator, not for this demo.

### What is real and what is simulated

| Part | In this demo |
|---|---|
| Payments | **Simulated.** No money moves. Every payment has a `SIM-` reference and the screen says "Modo demostración". |
| Fingerprint | **Simulated.** "Confirmar" is labelled "Confirmación de demostración". No passkey is created. The WebAuthn code and its rules exist but are not wired to the screens. |
| AI | **None is called.** Cuadrito's questions come from plain rules: the agreement catalog, the classifier and the question engine. Cuadrito only writes down what the person said; a price is read only from digits next to a money word. |
| Voice | **Real, from the browser.** Speech recognition is the browser's own. **In Chrome the audio goes to Google's servers**, and the spoken notice says so before the microphone opens. The voice of Cuadrito is the phone's own text to speech. |
| Devices | **One device.** Both people use the same phone. The link only works in the same tab. |
| Server | **Simulated.** The in-memory store stamps the "server" time itself. Nothing is saved: reloading erases everything. |
| Record | A record of what both people agreed, with an integrity seal. **It is evidence, not a notarised contract and not a certified digital signature.** |

## How it works

1. The creator dictates the deal (what, how much, by when), corrects it, and confirms with the phone's fingerprint through a WebAuthn passkey.
2. The counterpart opens a WhatsApp link and taps once. No install, no account.
3. The record gets a content hash, a server timestamp and a hash-chained event log, so any later change is detectable.

## What it is not

Not a notarised contract, and not a digital signature with legal equivalence under Ley 27269. It is admissible evidence and nothing more. Payments in this project are simulated. The rules are in `.kiro/steering/product-rules.md`.

## Stack

React 18, TypeScript (strict), Vite, Tailwind, React Router, Zod, WebAuthn, and Firebase (Auth, Firestore, Storage, App Check, Hosting).

## Full stack with the Firebase emulator

Needs Node 20 or later. The emulators also need Java 21 or later (the current Firebase CLI refuses older versions) and the Firebase CLI (`npm i -g firebase-tools`).

```bash
npm install
# copy .env.example to .env.local and fill in the Firebase values
npm run emulators   # terminal 1
npm run seed        # terminal 2: demo agreements
npm run dev         # terminal 3
```
`npm run seed` prints a single-use counterpart link for the `demo-waiting` agreement. Open it in a private window to try the counterpart flow: one tap to confirm, or "No quiero confirmar".

Security rules tests run against the emulator, not a real project: `npm run test:rules`. `npm test` runs the rest and needs no emulator.

### What the demo does not prove

- **The fingerprint is verified in the browser.** In this demo no server checks a WebAuthn signature, so a `signed` proof level is a claim the rules cannot verify. Production needs a server step (open decision D2, option A, Cloud Functions).
- **The counterpart's session is anonymous.** It is lost if the browser data is cleared, and so is their place in the agreement.
- **Stages adding up to the total** is checked on the device, not in the rules.
- **Payments are simulated.** No money moves anywhere.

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

- **Every status change leaves an event.** Each move of the agreement and of a stage has its own `AgreementEvent['kind']` (23 kinds in total), and the status change and its event are written in one step. `dispute_resolved` is one kind for both ways out of a dispute (to `active` and to `completed`), told apart by the summary. Planning stages records `stages_planned` in the same step as the plan: if the event fails, the plan is not saved. One kind has no code path yet, `stage_fix_requested`, because the stage state machine has no move for it. It waits for Joshua's decision. Tests walk both state machines and fail if an allowed move has no event.
- **Stage roles are declared by the caller.** `setStatus(stageId, from, to, role)` and `simulatePayment(stageId, role)` take the role of whoever acts (`'provider'` or `'client'`, as in `types.ts`). Only the provider may deliver and only the client may approve and pay; anyone else gets a `StageRoleError`. The module cannot prove who is calling, so this gives a clear error and is not a security boundary: `firestore.rules` still has to enforce it. Starting, disputing and resolving a stage to `in_progress` take either role. `setStatus` never moves a stage to `paid` (it throws `UseSimulatePaymentError`), so a disputed stage is paid in two steps: resolved to `delivered` with `setStatus`, then paid with `simulatePayment`. The move `disputed -> paid` of the stage state machine is therefore not reachable through this module. `simulatePayment` pays only a `delivered` stage, stores a `SIM-` reference built from the hash of its `stage_paid` event, and nothing is charged.
- **`updateTerms` records `terms_corrected` even when the text did not change.** Every call is a correction the creator submitted, so every call leaves an event.

## Known limitations

- **Redaction leaks.** `src/features/record/redact.ts` removes 8-digit DNI numbers, 9-digit mobile phones (with optional `+51`) and the display names of the two parties. It does not catch numbers dictated in words ("nueve uno dos..."), names that are not the two display names, or landlines, carné, RUC and passport numbers. El audio crudo se envía a Gemini; redact solo protege el texto.
- **Confidence threshold.** Model suggestions below `REVIEW_THRESHOLD` (0.7, in `src/lib/ai.ts`) are left blank. The value is a starting point, to be calibrated with real use.

## License

MIT. See `LICENSE`.
