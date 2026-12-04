# Spec cuadrito-voz: tareas

Zonas: **[R]** Rogger (lógica), **[J]** Josep (interfaz), **[C]** coordinación o arquitecto.
Rama: `feat/cuadrito-voz`, desde `feat/data-model-and-security`.

## Hechas

| # | Tarea | Zona | Riesgo | Archivos | Requisitos |
|---|---|---|---|---|---|
| V1 | Tipos de la conversación y contrato con el motor | [R] | bajo | `conversation/types.ts`, `engine.ts` | VOZ-8 |
| V2 | Lectura de montos, correcciones, sí/no, repetir | [R] | medio | `conversation/parse.ts` | VOZ-7, VOZ-12 |
| V3 | Anclaje: solo lo que dijo la persona | [R] | alto | `conversation/anchoring.ts` | MOT-10 |
| V4 | Máquina de estados: 7 modos, aviso, consentimiento, micrófono, silencios, correcciones, repetir, resumen, modo texto | [R] | alto | `conversation/machine.ts` | VOZ-1 a VOZ-10 |
| V5 | Guion de Cuadrito en i18n, es y en | [J] | medio | `src/i18n/*.json`, `conversation/script.ts` | VOZ-11 |
| V6 | Adaptadores de voz a texto, texto a voz y micrófono | [R] | medio | `conversation/adapters.ts` | VOZ-3, VOZ-5 |
| V7 | Controlador con temporizadores y fallbacks | [R] | medio | `conversation/controller.ts`, `index.ts` | VOZ-6, MOT-13 |
| V8 | Consentimiento con versión, canal, idioma y si se escuchó | [R] | alto | `features/consent`, `firestore.rules` | VOZ-2, SEG-7 |
| V9 | Sesión anónima con apodo y punto de extensión a teléfono | [R] | medio | `features/session` | SEG-9 |
| V10 | Pruebas unitarias, de propiedades y contra el emulador | [R] | medio | `tests/unit/conversation-*.ts`, `session.test.ts`, `tests/rules/consent-session-client.test.ts`, `users.test.ts` | todos |

## Pendientes

| # | Tarea | Zona | Riesgo | Archivos | Rama propuesta |
|---|---|---|---|---|---|
| V11 | Motor de preguntas y catálogo (bloquea la demostración por voz) | [R] | alto | specs `motor-preguntas`, `catalogo-acuerdos` | `feat/motor-preguntas` |
| V12 | `transcribe` con Gemini para `recorderStt` (D4) | [R] | alto | `src/lib/ai.ts`, `src/features/record` | `feat/gemini-transcribe` |
| V13 | `moneyInWords` para decir los montos en palabras | [R] | medio | `src/shared/money.ts` | `feat/money-in-words` |
| V14 | Pantallas: bienvenida, aviso, conversación, modo texto, resumen (con Stitch) | [J] | medio | `src/app/*`, `src/components/*` | `feat/cuadrito-screens` |
| V15 | Mascota con sus estados y "reducir movimiento" | [J] | medio | `src/components/*` | `feat/cuadrito-screens` |
| V16 | Pruebas manuales en celular real (Chrome Android, Safari iOS) | [C] | alto | ninguno | no aplica |
| V17 | Retiro del consentimiento (D7) | [C] | alto | `features/consent`, reglas | por definir |
