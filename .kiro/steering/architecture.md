---
inclusion: always
---

# Architecture

## Layers

```
src/app/         screens         [J]   -> components, features/api, i18n
src/components/  presentation    [J]   -> shared types, lib/speak
src/features/    domain logic    [R]   -> lib, shared
src/lib/         platform edges  [A]   -> shared
src/shared/      contracts       [A/R] -> nothing above
```

**Screens reach data only through `src/features/api`.** A Firebase import in `src/app` or `src/components` is a review blocker. Screens stay testable without an emulator, and the offline queue, hash chain and transition guard live in one place so nothing can skip them.

## The state machine is the backbone

`src/shared/transitions.ts` holds the only valid status graph. The same table is mirrored in `firestore.rules` because the client is not a security boundary. `tests/unit/rules-parity.test.ts` compares the two in both directions, so they cannot drift. It needs no emulator and runs with `npm test`.

## Evidence integrity

- **`contentHash`:** SHA-256 over canonically serialised terms (fixed key order, fixed number formatting). Embedded in the WebAuthn challenge, which binds a signature to the text and not to a login moment.
- **Event chain:** each event stores its predecessor's hash, so altered or missing history is detectable.
- **Two timestamps:** `declaredAt` (device, untrusted) and `certifiedAt` (server). Both are shown. A large gap is information, not an error to hide.

## Offline-first

Writes are accepted locally, hashed and queued, drained on reconnect and stamped by the server on arrival. The interface always distinguishes queued from certified.

> Risk to verify early: Safari on iOS evicts storage and suspends PWAs aggressively, which can break the queue. Test on a real device first.

## Firebase

Firestore (agreements, stages, events, invites), Storage (audio and photos with per-file ceilings), Auth (creator only; the counterpart is anonymous), App Check everywhere.

Counterpart confirmation, passkey verification, account deletion and PDF generation need a server-side step. The tree has no `functions/` directory yet. See open decision D2 in `docs/discovery/06-decisiones-abiertas.md` before building any of them.

## Conventions

- TypeScript strict, including `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`.
- Zod parses everything crossing a boundary.
- Money is an integer of minor units plus a currency. Never a float.
- Path alias `@/` maps to `src/`.
- No cross-layer barrel re-exports.

## Ownership

`[A]` architect, `[R]` Rogger (domain logic), `[J]` Josep (interface). The letter is the initial of the person. The marker sits in each file header and means review responsibility, not exclusive write access.