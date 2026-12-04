# Spec cuadrito-voz: diseño

Requisitos: `requirements.md`. Alcance de esta entrega: la lógica. El diseño visual queda para la integración con Stitch.

## Piezas

```
src/features/conversation/
  types.ts        Modos, notas, preguntas, líneas de Cuadrito (claves de i18n, nunca texto)
  parse.ts        Lee montos, correcciones, "sí"/"no" y pedidos de repetir
  anchoring.ts    Solo se queda una nota si sale de las palabras de la persona
  engine.ts       Contrato con el motor de preguntas (spec motor-preguntas, aún no construido)
  machine.ts      Máquina de estados pura: step(estado, evento) -> estado + efectos
  script.ts       Convierte las líneas en el texto exacto que se ve y se oye
  adapters.ts     Voz a texto, texto a voz y micrófono, intercambiables
  controller.ts   Ejecuta los efectos con los adaptadores, temporizadores incluidos
  index.ts        createVoiceConversation con los adaptadores del navegador
src/features/consent/   Consentimiento con versión, canal y si se escuchó completo
src/features/session/   Sesión anónima con apodo
```

La pantalla solo habla con `src/features/api`, que expone `conversation` y `session`.

## Por qué una máquina pura

Cada regla de voz (nada antes del toque, consentimiento antes del micrófono, una sola repregunta, máximo tres preguntas) se prueba sin micrófono, sin navegador y sin red. El controlador solo ejecuta. Si el navegador cambia, cambia un adaptador y la máquina no.

## Modos

| Modo | Micrófono | Mascota | Sale con |
|---|---|---|---|
| `welcome` | cerrado, sin permiso | reposo | toque |
| `notice` | cerrado, sin permiso | hablando | aviso terminado (o botón si no hay voz) |
| `speaking` | cerrado | hablando | fin de la línea |
| `listening` | abierto | escuchando | texto, silencio, error |
| `processing` | cerrado | pensando | resultado del motor, fallo, tiempo agotado |
| `paused` | cerrado | reposo | seguir, escribir, repetir |
| `text` | cerrado | reposo | respuesta escrita o botón |

## Secuencia del inicio

```
toque ─► say(aviso) ─► fin completo ─► recordConsent(audio, heard) ─► guardado ─► requestMic
                     └► cortado ─► welcome, sin consentimiento, sin micrófono
sin voz ─► aviso en texto ─► botón ─► recordConsent(text, no oído) ─► ...
requestMic ─► concedido ─► "Hola, soy Cuadrito. ¿Qué vamos a hacer? Habla ahora." ─► escuchar
           └► negado o sin reconocimiento ─► modo texto
```

## Reglas y dónde viven

| Regla | Dónde | Prueba |
|---|---|---|
| Nada antes del toque | `step`, modo `welcome` | `nothing happens before the first tap` |
| Consentimiento solo con aviso completo | `SPEECH_DONE` en `notice` | `a notice cut off...` |
| Micrófono solo tras guardar el consentimiento | `CONSENT_SAVED` | `asks for the microphone only after...` y propiedad `nothing is ever captured before consent` |
| Nunca cámara | `AUDIO_ONLY` congelado | `passes exactly { audio: true, video: false }` y búsqueda en `src` |
| "Habla ahora" al abrir | `say(..., 'listen')` | `every time it opens...` |
| Una repregunta, luego ofrecer escribir | `silence()` | `silence` |
| Corrección leída y confirmada | `correctionNote`, `askPending` | `corrections` |
| Jerga ("lucas") confirmada antes de guardar | `onEngine` | `slang amounts...` |
| Solo lo que dijo la persona | `keepAnchored` en `onEngine` | propiedades en `conversation-parse` y `conversation-machine` |
| Máximo 3 preguntas | `onEngine` | propiedad `never asks more than 3` |
| Nunca dos preguntas sin devolver algo | `onEngine` | propiedad `never asks two questions in a row...` |
| Nunca preguntar lo ya dicho | `onEngine` | propiedad `never asks about a field already written down` |
| Lo que se ve es lo que se oye | `script.ts` y `getCaption` | `the caption on screen is exactly the text spoken` |
| Nada en consola | sin `console` en `src` | `nothing is logged` |

Se comprobó por mutación: se rompieron ocho de estas reglas, una a la vez, y en cada caso al menos una prueba falló.

## Anclaje

Una nota trae `quote`, el pedazo exacto de lo dicho. Se acepta solo si:

1. `quote` aparece en lo dicho como palabras completas ("2 soles" no vale dentro de "12 soles"; lo encontró una prueba de propiedades).
2. El valor se vuelve a leer desde `quote` con el mismo lector de la app y coincide.

Los montos se leen solo en cifras. "Ochocientos" en palabras no se lee: Cuadrito pregunta en vez de adivinar. Los motores de voz suelen escribir cifras.

## Adaptadores

| Interfaz | Implementaciones |
|---|---|
| `SpeechToText` | `webSpeechStt` (reconocimiento del navegador), `recorderStt` (MediaRecorder y una función `transcribe`, pensada para Gemini), `scriptedStt` (pruebas) |
| `TextToSpeech` | `synthesisTts` (voz del teléfono, prefiere es-PE, luego es-419), `silentTts`, `recordingTts` (pruebas) |
| `Microphone` | `browserMicrophone` (solo audio, libera las pistas apenas sale el permiso) |

## Valores iniciales a calibrar

| Valor | Inicial | Dónde |
|---|---|---|
| Primer silencio | 6 s | `controller.ts` |
| Segundo silencio | 6 s más | `controller.ts` |
| Tiempo máximo del motor | 15 s | `controller.ts` |
| Tope por turno con grabador | 30 s | `recorderStt` |
| Fin de turno por silencio con grabador | 1,5 s | `recorderStt` |

## Decisiones abiertas que afectan esta pieza

- **D4, motor de voz a texto.** Hoy el único adaptador que funciona sin el motor es el del navegador, y en Chrome el audio va a los servidores del fabricante del navegador. El de grabador queda listo para Gemini cuando exista `transcribe`.
- **Motor de preguntas.** La conversación funciona con cualquier motor que cumpla `ConversationEngine`. Sin motor no hay demostración por voz de punta a punta.
- **`moneyInWords`.** Sigue sin implementar. El resumen dice el monto en cifras y no en palabras (VOZ-9.3 queda pendiente).
