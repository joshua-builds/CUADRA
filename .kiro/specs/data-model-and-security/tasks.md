# Spec data-model-and-security: tareas

Etiquetas de zona: **[R]** Rogger (lógica), **[J]** Josep (interfaz), **[C]** coordinación o zona del arquitecto.
Cada tarea indica riesgo, archivos y la rama donde se hizo o se propone hacerla.
Estado: **hecha** (verificada con la salida indicada) o **pendiente**.

Rama de trabajo: `feat/data-model-and-security` (desde `integracion`).

## Hechas

| # | Tarea | Zona | Riesgo | Archivos | Estado |
|---|---|---|---|---|---|
| T1 | Ejecutar por primera vez las reglas borrador contra el emulador | [C] | medio | `tests/rules/*` | hecha: 15 de 15 pasaron antes de reescribirlas |
| T2 | Alinear CI de reglas con `vitest.rules.config.ts` y quitar `passWithNoTests` (el comando anterior pasaba sin ejecutar ninguna prueba) | [C] | bajo | `.github/workflows/ci.yml`, `vitest.config.ts` | hecha en `integracion` |
| T3 | Modelo: `participants` por rol, `consentId`, `inviteHash` | [R] | medio | `src/shared/types.ts`, `src/shared/schemas.ts` | hecha |
| T4 | Reglas de usuarios, credenciales y consentimientos | [C] | medio | `firestore.rules`, `tests/rules/users.test.ts` | hecha: 32 pruebas |
| T5 | Reglas de acuerdos: creación, actor por transición, términos congelados, estados finales, campos inmutables | [C] | alto | `firestore.rules`, `tests/rules/agreements.test.ts` | hecha: 81 pruebas |
| T6 | Reglas de etapas por rol: solo el trabajador entrega, solo el cliente aprueba y paga, pagos `SIM-` | [C] | alto | `firestore.rules`, `tests/rules/stages.test.ts` | hecha: 49 pruebas. Cierra el TODO de roles |
| T7 | Reglas de eventos: solo creación, cadena con `chainHead`, `seq` consecutivo | [C] | alto | `firestore.rules`, `tests/rules/events.test.ts` | hecha: 23 pruebas |
| T8 | Reglas de invitaciones (D2 opción B) y confirmación de la contraparte | [C] | alto | `firestore.rules`, `tests/rules/invites.test.ts` | hecha: 74 pruebas |
| T9 | Reglas de Storage: consentimiento antes de capturar, solo el creador, sin sobrescribir | [C] | medio | `storage.rules`, `tests/rules/storage.test.ts` | hecha: 23 pruebas |
| T10 | Prueba de paridad en los dos sentidos, sin emulador, dentro de `npm test` | [C] | bajo | `tests/unit/rules-parity.test.ts` | hecha: 11 pruebas. Reemplaza `tests/rules/transitions.test.ts` |
| T11 | Cliente de invitaciones: crear, cargar, entrar, confirmar, rechazar | [R] | alto | `src/features/confirmation/invites.ts`, `index.ts`, `tests/unit/invites.test.ts`, `tests/rules/invites-client.test.ts` | hecha: 9 pruebas unitarias y 15 contra las reglas |
| T12 | Seed con el modelo nuevo, cadena real y enlace de ejemplo | [C] | bajo | `scripts/seed.ts` | hecha: `npm run seed` contra el emulador |
| T13 | Comprobar por mutación que las pruebas detectan reglas debilitadas | [C] | bajo | ninguno (script temporal) | hecha: 10 mutaciones |
| T14 | Java 21 en CI y documentación (el Firebase CLI actual rechaza Java 17) | [C] | bajo | `.github/workflows/ci.yml`, `README.md`, `ONBOARDING.md` | hecha |

## Pendientes

| # | Tarea | Zona | Riesgo | Archivos | Rama propuesta |
|---|---|---|---|---|---|
| T15 | Pantalla `ConfirmFromLink`: abrir el enlace, entrar, escuchar el resumen, "Sí, estoy de acuerdo" y "No quiero confirmar" (máximo 3 toques) | [J] | medio | `src/app/ConfirmFromLink.tsx`, `src/i18n/es.json`, `en.json` | `feat/confirm-from-link-screen` |
| T16 | Pantalla `Invite`: mostrar el enlace y el QR, estado de la invitación | [J] | medio | `src/app/Invite.tsx`, `src/i18n/*` | `feat/invite-screen` |
| T17 | Crear usuario, consentimiento y acuerdo desde el cliente (`agreements.create`, `consent.record`) con la forma que exigen las reglas | [R] | alto | `src/features/agreements/index.ts`, `src/features/consent/index.ts` | `feat/agreement-lifecycle` |
| T18 | Etapas: crear el plan y mover estados desde el cliente con los roles | [R] | medio | `src/features/stages/index.ts` | `feat/stages-client` |
| T19 | Validar la suma de las etapas en las reglas (hoy solo cliente) | [C] | alto | `firestore.rules` | `feat/stage-sum-rules` |
| T20 | Quitar `camera=(self)` de `Permissions-Policy` | [C] | bajo | `firebase.json` | `chore/permissions-policy` |
| T21 | Activar App Check en la consola (no se puede desde el repositorio) | [C] | medio | consola de Firebase | no aplica |
| T22 | Verificación de la huella en servidor (D2 opción A) y borrado de cuenta (D7) | [C] | alto | por definir | por definir |
| T23 | Tablas de versiones y propuestas del spec `edicion-por-acuerdo-mutuo` | [C] | alto | `firestore.rules`, `types.ts` | `feat/versions-rules` |

## Verificación realizada

| Comando | Resultado |
|---|---|
| `npm run typecheck` | sin errores |
| `npm test` | 170 pruebas pasan en 9 archivos |
| `npm run test:rules` (Java 21, emuladores de Firestore y Storage) | 297 de 297 pasan en 7 archivos |
| `npm run seed` contra el emulador | 3 acuerdos, 12 eventos, 3 etapas, 1 enlace de ejemplo |
| `npm run build` | compila |

## No verificado

- CI en GitHub. Solo se leyó y se corrigió `ci.yml`.
- Un celular real, Chrome Android y Safari iOS.
- Firebase real: App Check, cuotas y el límite de accesos a documentos por solicitud en un proyecto desplegado.
- La interfaz del flujo de la contraparte: aún no existe.
