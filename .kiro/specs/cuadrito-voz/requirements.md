# Spec cuadrito-voz: requisitos

Estado: borrador para aprobación. Sin design.md, sin tasks.md, sin código.

## Introducción

"Habla con Cuadrito" es el flujo por voz. Una persona entra sin registrarse, habla con una tortuga llamada Cuadrito y obtiene una constancia de acuerdo. Todo debe poder hacerse hablando y escuchando, para personas que leen poco o nada.

Este spec cubre la experiencia: pantallas, mascota, micrófono, voz, silencios, correcciones y modo texto. La lógica de qué preguntar está en `motor-preguntas`. La constancia y la huella están en `constancia-y-huella`.

Zonas implicadas: pantallas y componentes en `src/app`, `src/components`, `src/i18n` (interfaz, Josep). Captura de audio, sesión y consentimiento en `src/features/` (lógica, Rogger). Coordinación en la fachada `src/features/api`.

## Glosario

- **Cuadrito:** la mascota, una tortuga. En pantalla se escribe "Cuadrito".
- **Turno:** una pregunta de Cuadrito y la respuesta de la persona.
- **Modo texto:** la misma conversación con texto grande y botones de respuesta rápida.

## Requisitos

### VOZ-1 Bienvenida sin permisos

1. Al cargar la pantalla de bienvenida se muestra a Cuadrito animado y un botón enorme con el texto "Toca para hablar con Cuadrito".
2. Al cargar no se pide ningún permiso, no se abre el micrófono y no se reproduce voz.
3. Hay una sola acción en la pantalla.
4. La pantalla usa la ruta `/` (`Welcome`).

### VOZ-2 Aviso hablado y aceptación

1. El primer toque en el botón inicia la voz de Cuadrito con `speechSynthesis`.
2. Cuadrito dice primero el aviso: "Te voy a escuchar para armar tu acuerdo. Tu voz se envía a una inteligencia artificial para entenderla. Puedes parar cuando quieras."
3. El aviso se muestra también como texto grande mientras suena.
4. Se registra el consentimiento con: versión del texto, fecha y hora, y si el aviso se escuchó completo.
5. Si el aviso no se escuchó completo, no hay consentimiento registrado y no se pide el micrófono.
6. El registro existe antes de cualquier captura de audio.
7. Si el navegador no tiene `speechSynthesis`, el aviso se muestra como texto grande con un botón "Entendí, seguir".

### VOZ-3 Permiso de micrófono

1. El permiso de micrófono se pide solo después del consentimiento registrado y como consecuencia de un gesto de la persona.
2. Si la persona niega el permiso, el flujo pasa a modo texto sin perder lo conversado.
3. Si el navegador no puede grabar audio, el flujo pasa a modo texto con el mismo mensaje amable.
4. Nunca se pide cámara, en ninguna pantalla de este flujo.

### VOZ-4 Conversación

1. Cuadrito pregunta "¿Qué vamos a hacer?" y espera.
2. Cada vez que abre el micrófono dice "habla ahora".
3. Cada vez que deja de escuchar lo avisa con voz y con un cambio visible.
4. El micrófono abierto es siempre visible.
5. La persona puede parar en cualquier momento con un botón siempre presente.

### VOZ-5 Botón de micrófono y estados

1. El botón del micrófono mide 64 px o más por lado.
2. Hay cuatro estados con aspecto distinto: escuchando, procesando, hablando Cuadrito y en pausa.
3. Cada estado se distingue por color, forma, texto y posición. Nunca solo por color.
4. En el estado escuchando el botón se ilumina y pulsa, y se muestra una onda o nivel de voz.
5. Con "reducir movimiento" activo, la pulsación y la onda se reemplazan por indicadores estáticos.

### VOZ-6 Silencio

1. Si la persona calla unos segundos con el micrófono abierto, Cuadrito pregunta una vez con calma si sigue ahí.
2. Si el silencio continúa, ofrece teclear o repetir la pregunta.
3. Los tiempos son configurables y quedan como supuesto a calibrar (ver S3).

### VOZ-7 Correcciones

1. Si la persona corrige un dato ("no, eran 800"), el dato se actualiza.
2. Cuadrito repite el dato corregido y pide confirmarlo.
3. Una corrección iniciada por la persona no cuenta como pregunta de Cuadrito.

### VOZ-8 Ritmo de las preguntas

1. Cuadrito hace como máximo 3 preguntas por acuerdo (regla de `motor-preguntas`).
2. Cuadrito nunca hace dos preguntas seguidas sin devolver algo útil. Por ejemplo: "Ya anoté 20 galones de pintura."
3. Cada pregunta es corta y trae respuestas rápidas además de la opción de hablar.

### VOZ-9 Resumen y confirmación por voz

1. Al terminar de preguntar, Cuadrito resume en voz alta lo anotado.
2. Lo que Cuadrito dice en voz es exactamente lo que se ve en pantalla, en el mismo orden.
3. Los montos se dicen y se muestran en cifras y en palabras.
4. Lo que no se dijo aparece como "no definido".
5. La persona corrige o confirma. Al confirmar se genera el borrador de la constancia.

### VOZ-10 Modo texto

1. El modo texto muestra texto muy grande, alto contraste y botones de respuesta rápida.
2. Conserva todo lo conversado hasta ese momento.
3. Se puede entrar al modo texto en cualquier momento, y volver a voz si los permisos lo permiten.
4. El modo texto cubre estos casos: permiso negado, navegador sin grabación, fallo de Gemini y preferencia de la persona.

### VOZ-11 Lectura y lenguaje

1. Cada pantalla tiene voz de Cuadrito y un botón para repetirla.
2. Texto muy grande, alto contraste AA, pictogramas, una acción por pantalla.
3. Lenguaje de quinto grado: "Etapa", "Acuerdo", "Confirmar con tu huella".
4. Se tutea. No se usa "usted".
5. Los textos viven en `es.json` y `en.json`. No hay texto fijo en componentes.
6. No aparecen las palabras prohibidas de `i18n-voice.md`. En pantalla nunca "hash" ni "SHA-256": se usa "sello de integridad".
7. Español por defecto. Hay un interruptor a inglés que cambia texto y voz.

### VOZ-12 Entender el habla peruana

1. El reconocimiento se configura para español de Perú.
2. Se entienden términos de obra y jerga ("chamba", "lucas", "a todo costo", "mano de obra", "yape").
3. Todo monto dicho con jerga se confirma en voz alta antes de usarse (ver `motor-preguntas`).

### VOZ-13 Mascota

1. Cuadrito es una tortuga. Estados: reposo, escuchando, pensando, hablando, error amable.
2. Cada estado de la mascota coincide con el estado del micrófono en esa pantalla.
3. Sin parpadeos fuertes. Con "reducir movimiento" la mascota cambia de pose sin animación.

### VOZ-14 Pagos y modo demostración

1. Toda pantalla que muestre un pago muestra el banner "Modo demostración".
2. Los pagos son simulados y su referencia empieza con `SIM-`.

### VOZ-15 Meta de tiempo

1. Una persona nueva llega de la bienvenida a una constancia lista en menos de 3 minutos, hablando.
2. La medición se hace en prueba manual con cronómetro. No se registra ningún dato de la persona.

## Fuera de alcance

- Cámara y fotos en este flujo. Las pantallas `Recording.tsx` y `recording/limits.ts` no se tocan.
- Login por teléfono. Solo se deja el punto de extensión.
- Quechua y aimara.
- Funcionamiento sin conexión (D8).

## Dependencias

- `moneyInWords` en `src/shared/money.ts`. En `main` es un stub que lanza error. Hay una versión sin confirmar en el árbol de trabajo que no cubre casos como "veintiún mil". Decisión pendiente (ver Preguntas).
- `src/lib/speak.ts` (voz de Cuadrito) y `src/lib/ai.ts` (Gemini), zona del arquitecto.
- Componentes existentes: `SpeakButton`, `RecordButton`, `StepDots`, `BigButton`.
- Rama `rogger/logica` (`recording/limits.ts`): no se usa en este flujo.

## Supuestos para revisión

- **S1.** La conversación transcribe con Gemini (Firebase AI Logic). No se usa `SpeechRecognition` del navegador, porque envía audio a un tercero sin que podamos controlarlo. Cierra D4 para esta demo.
- **S2.** El consentimiento es válido solo si el aviso terminó de sonar. Un toque, tras oír el aviso, como pediste. La validez legal del consentimiento sigue abierta (D7).
- **S3.** Valores iniciales: primer aviso de silencio a los 6 s, segundo a los 12 s, corte de la grabación por turno a los 30 s. Son supuestos a calibrar con uso real.
- **S4.** La "ruta de bienvenida" reutiliza `/` y las rutas actuales del creador se reordenan en el diseño. No se crean pantallas fuera del mapa que se entrega a Stitch.
- **S5.** La voz de Cuadrito depende de las voces instaladas en el celular. Puede no haber voz en español de Perú. En ese caso se usa español latinoamericano y, si no hay ninguna, modo texto.

## Preguntas

- **P1.** `moneyInWords`: ¿se implementa en este flujo, con los casos de apócope que pide el stub, o lo hace otra persona?
- **P2.** ¿Cuánto debe tardar como máximo Cuadrito en responder tras un turno antes de decir que está pensando?
