---
inclusion: always
---

# Language and voice

## Spanish is the source of truth

Users are Peruvian and the consent text carries legal weight in Spanish. English exists for documentation parity and reviewers.

- Strings live in `src/i18n/es.json` first. `en.json` carries the same keys.
- A missing key throws in development.
- No hardcoded user-facing text in a component.
- Key naming: `screen.element`, dot separated, for example `confirmFromLink.agree`.

## Register

Peruvian Spanish, neutral and respectful. It must work for a 55-year-old bricklayer and a 30-year-old homeowner alike.

- Second person singular, plain. **No usted:** formality reads as bureaucracy, and bureaucracy reads as a trap.
- Short sentences, one idea each, concrete verbs.
- No diminutives, no slang. Both condescend.
- No exclamation marks in confirmations. A money decision is not a celebration.

## Banned in the interface

| Never write | Write instead |
|---|---|
| contrato, contrato legal | acuerdo, constancia |
| firma legal, validez legal | confirmación, constancia |
| cláusula, estipulación | lo que incluye, lo que no incluye |
| hash, blockchain, criptográfico | explain the effect, not the mechanism |
| autenticación biométrica | tu huella |
| procesar, gestionar, validar | guardar, revisar, confirmar |

The ban on "contrato" and "firma" is a product rule, not style. See `product-rules.md`.

## Saying what the record is worth

> Esto es una constancia de lo que acordaron. No es un contrato notarial.

Never imply enforceability, collection, judgement or guarantee.

## Amounts and dates

`S/ 1,250.00` plus the spelled-out form wherever the user commits, in receipt style, for example "mil doscientos cincuenta con 00/100 soles". Confirm the exact phrasing against real Peruvian receipts before shipping. Dates in words where there is room: "viernes 20 de diciembre". Times in 24-hour format, America/Lima implied.

## Audio

`SpeakButton` reads exactly the words on screen, in the same order. A spoken summary that differs is a second, unsigned version of the agreement.

## Future languages

Quechua and Aymara are a real need and out of scope this phase. Keep keys flat and free of grammatical assumptions.