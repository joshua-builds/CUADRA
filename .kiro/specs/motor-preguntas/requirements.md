# Spec motor-preguntas: requisitos

Estado: borrador para aprobación. Sin design.md, sin tasks.md, sin código.

## Introducción

El motor decide qué tipo de acuerdo es, qué ya se dijo, qué falta y cuál es la única pregunta que conviene hacer ahora. Corre en TypeScript puro, en el navegador, sin servidor y sin entrenar nada. Se apoya en el catálogo (spec `catalogo-acuerdos`).

Gemini (Firebase AI Logic) solo extrae datos de lo que la persona dijo y redacta con un esquema de respuesta estructurado. Nunca decide qué es prohibido ni inventa datos.

Zonas implicadas: motor, clasificador y validación en `src/features/` (lógica, Rogger). Las pantallas que muestran las preguntas son del spec `cuadrito-voz` (interfaz, Josep).

## Glosario

- **Creencia:** por variable, la probabilidad de que ya esté dicha de forma suficiente y su valor candidato.
- **Completitud:** medida de cuánto de lo importante ya está dicho, ponderada por la importancia de cada variable.
- **Anclaje:** cada valor guarda el fragmento de la transcripción del que salió.
- **Turno útil:** un turno de Cuadrito que devuelve algo a la persona, por ejemplo "Ya anoté 20 galones de pintura".

## Requisitos

### MOT-1 Clasificador de tipo

1. El clasificador devuelve una distribución de probabilidad sobre los tipos del catálogo más las clases `no_soportado` y `prohibido`. Las probabilidades suman 1 con una tolerancia pequeña y fija.
2. Combina reglas deterministas (palabras y frases clave del catálogo) con la extracción de Gemini.
3. Con la IA apagada, el clasificador sigue funcionando solo con reglas.

### MOT-2 Lo prohibido se evalúa primero y manda

1. La clase `prohibido` se evalúa antes que cualquier otra y con reglas deterministas independientes de Gemini.
2. Si las reglas dicen `prohibido`, el resultado es `prohibido` aunque Gemini diga otra cosa, falle o no responda.
3. Las reglas resisten ruido: mayúsculas, ausencia de tildes, letras repetidas, espacios o signos intercalados, errores comunes de ortografía y jerga.
4. Un acuerdo que mezcla un servicio con un préstamo, deuda, interés, cobro diario o "gota a gota" se rechaza.
5. Una prueba de propiedades genera variantes ruidosas de frases prohibidas y comprueba que nunca se aceptan.

### MOT-3 Umbrales de decisión

1. Si la probabilidad del mejor tipo supera el umbral de enrutado y la ventaja sobre el segundo supera el margen mínimo, se enruta a ese motor.
2. Si el mejor tipo queda entre el umbral de duda y el de enrutado, Cuadrito pregunta "¿es esto lo que quieres hacer?" con 2 o 3 botones.
3. Si la mejor clase es `no_soportado` o `prohibido`, se rechaza con un mensaje amable y claro. El mensaje no acusa a la persona ni promete nada.
4. Si ningún tipo supera el umbral de duda, se usa el motor genérico `servicio`.
5. Los tres umbrales y el margen están en un solo lugar, con su procedencia, y se marcan como supuestos a calibrar.

### MOT-4 Varios oficios en una frase

1. Si dos tipos quedan casi empatados, Cuadrito pregunta cuál van a hacer primero, con botones.
2. El otro oficio se anota como "otro servicio" dentro del mismo acuerdo y no abre un segundo acuerdo.

### MOT-5 Creencias por variable

1. El motor mantiene una creencia por cada variable del tipo elegido.
2. La probabilidad inicial viene del catálogo, con su procedencia.
3. Cuando la persona dice algo, la creencia de esa variable sube y guarda el valor candidato y su anclaje.
4. Si la persona dice un valor distinto para la misma variable, se aplica MOT-9.

### MOT-6 Selección de la siguiente pregunta

1. El motor elige la pregunta con mayor ganancia de información, ponderada por la importancia de la variable y por el costo de molestar.
2. Hace una sola pregunta corta por turno, con respuestas rápidas y opción de hablar.
3. Con las mismas entradas, el motor elige siempre la misma pregunta. Los empates se desempatan por un orden estable.
4. La pregunta nunca es sobre una variable cuya creencia ya supera el umbral de "suficiente".

### MOT-7 Completitud

1. Si la completitud supera el umbral, el motor no pregunta más y pasa al borrador.
2. Lo que falta queda como "no definido" y se dice en el resumen.

### MOT-8 Límite de preguntas

1. Como máximo 3 preguntas de Cuadrito por acuerdo.
2. Nunca dos preguntas seguidas sin un turno útil entre ellas.
3. Al llegar a 3 preguntas, el motor pasa al borrador aunque falten datos, y los datos faltantes quedan como "no definido".
4. Las confirmaciones de un valor corregido por la persona no cuentan como pregunta. Las preguntas de duda de tipo (MOT-3) sí cuentan.
5. Una prueba de propiedades comprueba que ninguna conversación generada supera 3 preguntas ni pregunta lo ya dicho.

### MOT-9 Contradicciones y datos ambiguos

1. Si la persona corrige de forma explícita ("no, eran 800"), la corrección reemplaza el valor anterior.
2. Si aparecen dos valores distintos sin corrección explícita, el motor no elige: pregunta cuál es, con botones.
3. Un dato aproximado ("como 800", "unas 20") se guarda marcado como aproximado y se confirma en el resumen.
4. Todo monto dicho con jerga ("lucas") se confirma en voz alta antes de guardarse.
5. Un monto nunca se guarda con más precisión que la que dijo la persona.

### MOT-10 La IA solo anota

1. El motor y Gemini nunca inventan ni sugieren precios, medidas, cantidades ni materiales.
2. Todo valor guardado tiene anclaje: el fragmento de la transcripción del que salió. Si el valor que devuelve Gemini no se puede anclar a la transcripción, se descarta.
3. Si falta un dato, se pregunta o queda "no definido".
4. Una prueba comprueba que ningún valor sin anclaje llega al borrador.

### MOT-11 Salida estructurada y validada

1. Gemini responde con un esquema de respuesta estructurado.
2. Toda salida se valida con zod antes de usarse. Una salida inválida se descarta y se trata como fallo de la IA.
3. La salida de la IA siempre es un borrador que la persona y la contraparte revisan.
4. Las pruebas incluyen salidas mal formadas: campos faltantes, tipos equivocados, montos negativos o con decimales fuera de regla, texto muy largo y campos extra.

### MOT-12 Modo simulado de Gemini

1. Hay un modo mock de Gemini para desarrollo y pruebas, sin cuota y sin red.
2. Se activa por variable de entorno y se ve en pantalla cuando está activo.
3. El mock puede simular respuestas válidas, inválidas, lentas y con error de cuota.

### MOT-13 Fallo de la IA

1. Si Gemini falla, tarda demasiado o se acaba la cuota, el flujo sigue con un formulario manual y una plantilla fija.
2. La constancia generada así lleva la marca "no verificado".
3. La persona puede reintentar con la IA más tarde sin perder lo ya escrito.

### MOT-14 Etapas y montos

1. Las etapas deben sumar el monto total, al céntimo, antes de pasar al borrador.
2. El motor usa la validación de etapas de la rama `rogger/logica` y no la reimplementa (ver Dependencias).
3. La misma regla se aplica en `firestore.rules` (spec `seguridad-flujo-voz`).

### MOT-15 Probabilidades y calibración

1. Las probabilidades iniciales por oficio son criterio experto, están documentadas y se marcan como "a calibrar con uso real".
2. Esa advertencia aparece en el README.
3. El motor no aprende ni guarda estadísticas de la persona.

## Fuera de alcance

- Entrenar modelos o ajustar probabilidades automáticamente.
- Motores propios de electricidad y drywall.
- Sugerir precios o materiales, en cualquier forma.
- Servidor propio. Todo corre en el navegador.

## Dependencias

- Spec `catalogo-acuerdos` (primer entregable).
- Rama `rogger/logica` (no se fusiona ni se modifica desde aquí):
  - `validateStagePlan` y `assertStagePlan` en `src/features/stages/validation.ts`.
  - `computeContentHash` en `src/features/agreements/contentHash.ts`.
  - `verifyChain` y `linkEvent` en `src/features/timeline/chain.ts`.
- Estas tareas se escriben contra tipos o interfaces y se conectan cuando la rama de Rogger llegue a `main`.
- `src/lib/ai.ts` (Firebase AI Logic) es zona del arquitecto.

## Supuestos para revisión

- **S1.** Las probabilidades iniciales, los umbrales (enrutado, duda, margen, suficiente, completitud) y el costo de molestar son criterio del equipo. Ninguno viene de datos reales.
- **S2.** "Lucas" se trata siempre como ambiguo y se confirma, porque su valor en soles varía según quién lo diga. Una persona del medio debe validar esta lectura.
- **S3.** Un turno útil es cualquier eco de lo anotado, no necesariamente una pregunta respondida.
- **S4.** El orden estable de desempate es el orden de las preguntas en el catálogo.

## Preguntas

- **P1.** ¿Queremos mostrar la probabilidad del clasificador en alguna pantalla de depuración, o solo en pruebas?
