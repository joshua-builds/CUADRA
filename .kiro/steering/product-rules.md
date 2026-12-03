---
inclusion: always
---

# Product rules

Non-negotiables. If a spec contradicts this file, fix the spec.

## What Cuadra is

A record of what two people agreed on: created in under a minute, confirmed by both sides, with a fixed timestamp and tamper-evident integrity.

## What it must never claim to be

- **A notarised contract or a legally equivalent signature.** That needs a certificate from an authority accredited under Peru's IOFE framework (Ley 27269). A device passkey is not one. Cuadra produces admissible evidence, not an instrument with executive force.
- **A payment processor.** Every payment is simulated, prefixed `SIM-` and labelled as simulated on screen. `VITE_ENABLE_REAL_PAYMENTS` stays false and CI fails otherwise.
- **A collector, guarantor, credit bureau, tax receipt or arbitrator.**

Never write "contrato legal", "firma legal" or "validez legal" where a user can read it.

## The one metric

Does the counterpart confirm? Confirmations within 24 h divided by invites sent. A feature that does not move this number waits.

| Rate | Reading |
|---|---|
| Below 30% | No demand in this shape. Change framing or vertical before building more. |
| 30% to 60% | Signal. Find what separates those who confirm. |
| Above 60% | A base exists. Stronger identity is worth building. |

These thresholds are starting guesses. Recalibrate with real data.

## Asymmetric friction

The creator does the work: account, dictation, correction, fingerprint. The counterpart taps once from a WhatsApp link, with no install, no account and no DNI. Their proof level is weaker and the record says so in plain words. A confirmed agreement with weaker proof beats a perfect one nobody confirmed.

## Framing

"Contrato" and "firma" read as an accusation of bad faith and can kill the deal. Use **constancia**, **acuerdo**, **confirmar**.

## Out of scope this phase

Mandatory video, RENIEC validation, liveness selfie, real payments, in-app dispute resolution, Quechua and Aymara interfaces.

## Where to start

Construction and remodelling, moving, event services: amounts large enough to justify the friction. Not mototaxi rides, not market purchases.

## Harm cases every spec touching confirmation must answer

- **Coercion.** A forced confirmation looks voluntary. What does the design do about it?
- **Use as a weapon.** One party must not be able to harvest the other's personal data.
- **Inflated expectation.** A user who believes they hold an enforceable contract loses trust the day they find out otherwise.