---
inclusion: always
---

# Security and privacy

The governing threat is not a fine. A database of "who earns how much and where they work" for informal workers in Peru is directly useful to an extortion racket. A leak is a physical safety problem and cannot be undone.

## Collect almost nothing

- **No biometric data, ever.** WebAuthn keeps the fingerprint in the device's secure hardware. We store a public key and a credential id. The fields `fingerprint`, `biometricTemplate` and `faceEmbedding` are rejected by the rules.
- **No precise location** unless the user deliberately attaches a place. The `Permissions-Policy` header disables geolocation.
- **No contact list access.**
- **Counterpart phone numbers are not stored.** If a feature ever needs one, store an HMAC with a server-side secret. A plain hash of a phone number is reversible in seconds.
- **Analytics:** enumerated event names and bucketed amounts only. No free text, no raw amounts. See `src/lib/metrics.ts`.

## Secrets

Every `VITE_*` value ships in the client bundle and is public. No credential in the repo, a comment or a log. Only `.env.example` is tracked. A leaked value is rotated, not quietly removed, because git history keeps it.

## Enforcement is server-side

The client is not a security boundary.

- App Check on every request.
- Default deny at the end of both rule files.
- The transition table is enforced in `firestore.rules`, not only in TypeScript.
- `terms` and `contentHash` freeze once signed.
- Events are append-only: no update, no delete, for anyone.
- `certifiedAt` is always `request.time`. `declaredAt` (device clock) is trusted for nothing.
- Invite tokens are not enumerable: `list` denied, `get` by exact token only.
- A rules change needs a rules test in the same PR.

## Consent (Ley 29733, D.S. 016-2024-JUS)

Recorded before any capture, storing the notice version the user actually saw. Plain Spanish plus audio. Withdrawal stops future processing but does not erase the counterpart's evidence, and the notice says so.

> Open legal question: the right to erasure against an immutable record. A lawyer decides this, not an engineer. Tracked in `docs/discovery/06-decisiones-abiertas.md`.

## What the fingerprint proves

- **Proves:** the device's hardware key, unlocked by the registered biometric or device lock, signed a challenge bound to the record's content hash. That ties the approval to this exact text and removes "that was not me".
- **Does not prove:** who the person is in civil registry terms.
- **Is not:** a digital signature under Ley 27269 or the IOFE framework.

Passkeys sync through iCloud and Google Password Manager, so device binding is weaker than it sounds. Losing the passkey loses the account, which makes recovery the weakest link. Design it on purpose.

## AI boundary

Names, document numbers and phone numbers are redacted before any model call. A model output is a suggestion with a confidence, never a committed value; below the threshold the field stays blank.

Speech-to-text can send raw audio to a third party depending on the engine, which happens before redaction. Choose the engine before claiming on-device redaction. See `.kiro/specs/motor-preguntas/`.