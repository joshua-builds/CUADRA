# Brief: Josep, interfaz

Lee primero `ONBOARDING.md`.

## Tu zona

`src/app` (pantallas), `src/components` (piezas reutilizables) y `src/i18n` (textos en `es.json` y `en.json`).

## Reglas que debes cumplir

Salen de `.kiro/steering/`. Léelas completas. Resumen:

| Regla | Detalle |
|---|---|
| Datos | Solo vía `@/features/api`. Cero imports de Firebase en tu zona |
| Botón o área tocable | 56 px como mínimo (`--cuadra-tap` en `src/styles/tokens.css`) |
| Texto | 16 px como mínimo |
| Acción principal | Abajo en la pantalla, al alcance del pulgar |
| Estados | Color, texto y posición a la vez. Nunca solo color |
| Una decisión por pantalla | El flujo del creador usa `StepDots` |
| Textos | Sin texto fijo en componentes. Usa `t('pantalla.elemento')` y agrega la clave en `es.json` y `en.json` |
| Voz | Español peruano, tuteo, frases cortas, sin signos de exclamación en confirmaciones |
| Palabras prohibidas | contrato, firma legal, validez legal, cláusula, hash, blockchain |
| Montos | En cifras y en palabras donde el usuario se compromete (`MoneyBadge`) |
| Errores | Qué pasó y qué hacer, una frase cada uno, con un botón de siguiente paso |
| Audio | `SpeakButton` en cada pantalla donde el usuario se compromete. Lee exactamente lo que está en pantalla |

Contexto de uso: a pleno sol, un Android de gama media con la pantalla rota, una sola mano libre, con apuro.

## Pantallas

Rutas definidas en `src/App.tsx`. Todas son stubs.

**Camino del creador** (largo a propósito):

| Orden | Archivo | Ruta | Qué hace |
|---|---|---|---|
| 1 | `Welcome.tsx` | `/` | Primera vez. Explica en una frase qué hace Cuadra. Una sola acción |
| 2 | `Home.tsx` | `/inicio` | Lista de acuerdos y botón de crear. Tarjetas tipo billetera |
| 3 | `NewRecord.tsx` | `/nuevo` | Qué, cuánto, cuándo. Dictado por voz que el usuario siempre corrige |
| 4 | `Consent.tsx` | `/nuevo/:id/consentimiento` | Aviso de datos con audio. Antes de cualquier captura |
| 5 | `Recording.tsx` | `/nuevo/:id/grabar` | Nota de audio y hasta 3 fotos |
| 6 | `Review.tsx` | `/nuevo/:id/revisar` | Última corrección. Monto en cifras y en palabras |
| 7 | `Confirm.tsx` | `/nuevo/:id/confirmar` | Confirma con la huella del teléfono |
| 8 | `Invite.tsx` | `/nuevo/:id/invitar` | Link de WhatsApp de un solo uso |

**Camino de la contraparte** (corto, sin cuenta):

| Archivo | Ruta | Qué hace |
|---|---|---|
| `ConfirmFromLink.tsx` | `/c/:inviteToken` | Resumen en pantalla y en audio, un toque en "De acuerdo" |

**Otras:** `AgreementLive.tsx` (`/acuerdo/:id`, etapas, pagos simulados y línea de tiempo), `About.tsx` (qué es y qué no es Cuadra, con el nivel de prueba en palabras simples) y `NotFound.tsx` (rutas desconocidas y links vencidos).

## Componentes

Todos en `src/components` y todos son stubs: `BigButton`, `ActionCard`, `MoneyBadge`, `SpeakButton`, `StepDots`, `StageBar`, `Timeline`, `RoleTag`, `RecordButton`, `FingerprintButton`. Cada uno trae su criterio de diseño en la cabecera del archivo.

## Orden sugerido

1. Revisa `src/styles/tokens.css` y `src/i18n/es.json` para entender colores, tamaños y claves existentes.
2. Componentes base: `BigButton`, `MoneyBadge`, `StepDots`, `SpeakButton`, `ActionCard`.
3. `Welcome` y `Home`.
4. Flujo del creador: `NewRecord`, `Consent`, `Recording`, `Review`, `Confirm`, `Invite`.
5. `ConfirmFromLink`, que es la pantalla más importante: la métrica única del producto es si la contraparte confirma.
6. `AgreementLive`, `Timeline`, `StageBar`, `About` y `NotFound`.

## Cómo avanzar sin esperar a Rogger

Las funciones de `src/features/` todavía lanzan `Not implemented`. Mientras tanto, trabaja con datos de ejemplo locales dentro de la pantalla. Cuando Rogger entregue la función, reemplazas el dato de ejemplo por la llamada a `api`. Si necesitas algo que `api` no ofrece, pídeselo a Rogger y no lo inventes.

## Antes de abrir un PR

- [ ] `npm run typecheck` y `npm test` pasan.
- [ ] Ningún import de Firebase en `src/app` ni `src/components`.
- [ ] Ninguna palabra de la lista prohibida en `es.json`.
- [ ] Mismas claves en `es.json` y `en.json`.
- [ ] Probado en el navegador con ancho de móvil (unos 360 px).
- [ ] Todo área tocable mide 56 px o más.

## Preguntas abiertas para Joshua

- Diseño visual: ¿hay referencias o solo los tokens de `tokens.css`?
- ¿Quién escribe los textos finales de consentimiento, Josep o Joshua? Tienen peso legal, no los improvises.
