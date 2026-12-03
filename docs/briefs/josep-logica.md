# Brief: Josep, lógica de dominio

Lee primero `ONBOARDING.md`.

## Tu zona

`src/features/**`, `src/shared/types.ts` y `src/shared/schemas.ts`. Cada carpeta de `features/` es un stub con la firma de las funciones y un comentario que explica la regla de negocio.

## Reglas que debes cumplir

Salen de `.kiro/steering/`. Léelas completas, en especial `architecture.md` y `security-privacy.md`.

| Regla | Detalle |
|---|---|
| Fachada única | Rogger solo llega a tus datos por `src/features/api`. Ahí viven la cola offline, la cadena de hashes y la guarda de transiciones |
| Máquina de estados | `src/shared/transitions.ts` es el único grafo válido. Todo cambio de estado pasa por `assertTransition` y se refleja en `firestore.rules` |
| Zod | Todo lo que cruza una frontera se parsea con Zod |
| Dinero | Entero en unidades menores más moneda. Nunca `float` |
| TypeScript | Estricto, con `noUncheckedIndexedAccess` y `exactOptionalPropertyTypes` |
| Alias | `@/` apunta a `src/` |
| Barriles | Sin re-exports entre capas |
| Pagos | Todos simulados, con prefijo `SIM-`. `VITE_ENABLE_REAL_PAYMENTS` queda en `false` |
| Datos | No se guardan huellas ni ubicación precisa, salvo que el usuario la adjunte a propósito |

## Módulos

| Carpeta | Qué resuelve | Puntos delicados |
|---|---|---|
| `agreements` | Crear, leer, listar en vivo, editar términos, transiciones | Tras la firma, `updateTerms` debe rechazar: el hash del contenido queda fijo |
| `record` | Dictado a campos estructurados | Si la confianza es baja, devuelve campo vacío, no una suposición. Un monto mal dicho con seguridad es peor que uno en blanco |
| `consent` | Registro del aviso de datos | Guarda la versión exacta del texto que vio el usuario. Debe existir antes de cualquier captura |
| `recording` | Audio de hasta 120 s y hasta 3 fotos | Comprime en el dispositivo. Tope `MEDIA_BUDGET_BYTES` (1,5 MB). Falla con error claro, no sube 10 MB en silencio |
| `confirmation` | Creador con WebAuthn y contraparte con link de un uso | El reto de WebAuthn incluye el `contentHash`. La prueba de la contraparte es más débil y el registro lo dice |
| `stages` | Etapas y pagos simulados | Ningún dinero se mueve. La interfaz lo declara |
| `timeline` | Log de eventos solo de adición | Cada evento guarda el hash del anterior. Una corrección es un evento nuevo, nunca una edición |
| `api` | Fachada para las pantallas | Mantén `QueuedOfflineError` para distinguir "en cola" de "certificado" |

Integridad de la evidencia: `contentHash` es SHA-256 sobre los términos serializados de forma canónica (orden de claves y formato numérico fijos). Hay dos marcas de tiempo: `declaredAt` (del dispositivo, no confiable) y `certifiedAt` (del servidor). Ambas se muestran.

## Orden sugerido

1. Revisa `src/shared/types.ts`, `schemas.ts` y `transitions.ts`. Confirma con Joshua cualquier cambio de contrato.
2. `agreements`: `create`, `get`, `subscribeToMine`. Es lo primero que Rogger necesita para `Home` y `NewRecord`.
3. `timeline` y la cadena de hashes, junto con el `contentHash` canónico.
4. `consent` y `recording`.
5. `record` (dictado). Revisa antes cómo se conecta con `src/lib/ai.ts`.
6. `confirmation` (WebAuthn y link de contraparte).
7. `stages`.
8. Cola offline, aplicada de forma central en `api`.

## Decisión abierta que te afecta

La confirmación de la contraparte, la verificación de passkeys, el borrado de cuenta y el PDF necesitan un paso en servidor. El árbol no tiene carpeta `functions/` todavía. **Lee la decisión D2 en `docs/discovery/06-decisiones-abiertas.md` y habla con Joshua antes de construir `confirmation`.**

## Riesgo a verificar pronto

Safari en iOS expulsa el almacenamiento y suspende las PWA de forma agresiva, lo que puede romper la cola offline. Pruébalo en un dispositivo real al inicio, no al final.

## Coordinación con Rogger

- Si cambias una firma de `api` o un tipo de `shared/types.ts`, avísale en el mismo PR.
- Entrega primero lo que desbloquea pantallas: `agreements.create`, `get` y `subscribeToMine`.
- Cada función nueva debe tener pruebas en `tests/`.

## Antes de abrir un PR

- [ ] `npm run typecheck` y `npm test` pasan.
- [ ] `npm run test:rules` pasa si tocaste transiciones o reglas.
- [ ] Ningún float para dinero.
- [ ] Zod en cada frontera.
- [ ] Ningún secreto ni dato personal en el código ni en los logs.
