## What changed

<!-- One or two sentences. What behaviour is different after this PR? -->

## Linked spec

<!-- Path under .kiro/specs/. Every behavioural change traces to a spec. -->

- Spec: `.kiro/specs/<name>/`
- Requirements covered:
- Tasks closed:

## Steering checklist

Tick what applies, and say why if something does not.

- [ ] **product-rules** — scope respected. No real payments, no legal-validity claims,
      no feature the product rules exclude.
- [ ] **security-privacy** — no new personal data collected beyond what the spec
      declares. No biometric data leaves the device. No secrets added to the client.
      Security rules updated and covered by a test if the data model changed.
- [ ] **ux-accessibility** — tap targets at or above the token, text at or above 16px,
      every screen readable without colour alone, audio summary available where the
      user must consent.
- [ ] **architecture** — screens talk only to `src/features/api`. State changes go
      through `src/shared/transitions.ts`. No Firebase import inside `src/app`.
- [ ] **i18n-voice** — no hardcoded user-facing strings. Keys added to both `es.json`
      and `en.json`. Spanish is the source of truth.

## Verification

<!-- The command you ran and what it proved. Not "it works". -->

```
```

## Risk and rollback

<!-- What could break, and how to undo this. -->