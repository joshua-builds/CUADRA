# Spec constancia-y-huella: requisitos

Estado: borrador para aprobación. Sin design.md, sin tasks.md, sin código.

## Introducción

Este spec cubre lo que ocurre después de la conversación: la constancia, su sello de integridad, el enlace para la contraparte, la confirmación con un toque, la huella opcional y la sesión en dos celulares.

La constancia es evidencia de lo acordado. No es contrato notarial ni firma digital certificada (`product-rules.md`, Ley 27269).

Zonas implicadas: pantallas `Confirm`, `Invite`, `ConfirmFromLink`, `AgreementLive` y `Review` (interfaz, Josep). Confirmación, eventos, sellos y huella en `src/features/` (lógica, Rogger). Configuración de WebAuthn en `src/lib/webauthnConfig.ts` (arquitecto).

## Glosario

- **Constancia:** el documento que resume lo acordado. En pantalla se llama "constancia" o "acuerdo".
- **Sello de integridad:** lo que en el código es `contentHash`. En pantalla nunca se escribe "hash" ni "SHA-256".
- **Nivel de prueba:** `confirmed` (un toque) o `signed` (huella). Ver `docs/03-arquitectura-y-biometria.md`.
- **Revisión:** una versión de la constancia con contenido distinto.

## Requisitos

### CON-1 Borrador de la constancia

1. Al confirmar el resumen por voz, se crea el borrador a partir de lo anotado.
2. Todo cambio de estado pasa por `assertTransition` y se refleja en `firestore.rules`.
3. Se reutilizan los estados existentes de `AgreementStatus`. No se agregan estados sin aprobación del arquitecto (ver S1).

### CON-2 Contenido de la constancia

1. Existe en español y en inglés.
2. Tiene un resumen de 3 o 4 frases muy simples.
3. Incluye este aviso, en español: "Constancia de lo acordado entre las partes. Sirve como prueba. No es firma digital certificada ni reemplaza a un notario."
4. Incluye el nivel de prueba de cada parte, en palabras simples.
5. Los montos aparecen en cifras y en palabras.
6. Los datos que faltan aparecen como "no definido".
7. Si se generó sin IA, lleva la marca "no verificado".
8. Si hay pagos, lleva el banner "Modo demostración".
9. No usa las palabras "contrato legal", "firma legal" ni "validez legal".

### CON-3 Sello de integridad

1. El sello se calcula sobre el texto final de la constancia, con la función de `rogger/logica` (`computeContentHash`). No se reimplementa.
2. En pantalla se llama "sello de integridad" y se explica por su efecto: "si alguien cambia algo, se nota".
3. El valor técnico completo está en una sección técnica plegada. No aparece en la pantalla principal.
4. El PDF queda fuera de este spec (ver S3).

### CON-4 Cadena de eventos

1. Cada hecho (creada, consentimiento, corrección, firma, invitación, confirmación, rechazo) agrega un evento encadenado por hash.
2. El evento nuevo y la actualización de `chainHead` del acuerdo ocurren en una sola transacción.
3. Los eventos solo se crean. No se editan ni se borran.
4. Se usa `linkEvent` y `verifyChain` de `rogger/logica`. No se reimplementan.
5. Cada evento guarda la hora declarada por el dispositivo y la hora certificada por el servidor. Ambas se muestran.

### CON-5 Compartir con la contraparte

1. La persona comparte un enlace o un QR desde su celular.
2. El token de invitación es de un solo uso, no se puede enumerar y se guarda solo como hash.
3. Vigencia inicial de 72 horas (D6). Pasado ese plazo el acuerdo pasa a `expired` y el enlace muestra una explicación.
4. A la contraparte no se le piden teléfono, DNI, cuenta ni instalación.

### CON-6 Confirmación de la contraparte

1. El camino base es: abrir el enlace, escuchar o leer el resumen, tocar "Sí, estoy de acuerdo". Ese toque da nivel de prueba `confirmed`.
2. La huella es opcional. Quien la usa llega a nivel `signed`.
3. En total, la contraparte necesita 3 toques o menos.
4. En la pantalla de la contraparte hay siempre una salida discreta "No quiero confirmar".
5. "No quiero confirmar" lleva el acuerdo a `declined`, no pide explicación y no avisa un motivo al creador.
6. El resumen se puede escuchar con un toque. Nada suena ni se abre al cargar.
7. La pantalla dice con palabras simples qué prueba da cada nivel.

### CON-7 Huella del creador

1. Se usa WebAuthn con `@simplewebauthn/browser`.
2. El `rpId` es el dominio final de Hosting. Para desarrollo local es `localhost`.
3. El desafío es el sello de integridad de la constancia.
4. Solo se guardan la clave pública, el identificador de credencial y la firma. Nunca se guarda ni se recibe biometría.
5. El texto honesto dice: la huella prueba que el dueño del celular confirmó, no su identidad legal.
6. La verificación corre en el navegador solo en esta demo. Esto se declara en "Acerca de" y en el README. D2 sigue abierta.

### CON-8 Alternativa sin biometría

1. Si el celular no tiene huella o la persona no quiere usarla, puede usar un PIN de 6 dígitos o un trazo.
2. La constancia anota "firma sin biometría".
3. El PIN nunca se guarda en claro.
4. Esta alternativa no se presenta como equivalente a la huella.

### CON-9 Cambios entre firmas

Este requisito lo cubre el spec `edicion-por-acuerdo-mutuo` (EDI-1 a EDI-8). Aquí solo queda la regla de validez de una firma:

1. Una firma solo es válida si su desafío coincide con el sello de integridad de la versión que firma.
2. Si la versión cambia, las firmas de la versión anterior dejan de valer para la nueva. La versión anterior las conserva.
3. Las reglas de cuándo se puede corregir, proponer, aceptar y reconfirmar están en `edicion-por-acuerdo-mutuo`.

### CON-10 Dos celulares en vivo

1. Ambos celulares escuchan con `onSnapshot` solo el documento del acuerdo abierto.
2. No hay `onSnapshot` sobre colecciones ni sobre listas de eventos en este flujo.
3. La escucha se cierra al salir de la pantalla.
4. El diseño cuida la cuota del plan Spark. Se documenta cuántas lecturas hace una sesión típica.

### CON-11 Etapas y pago simulado

1. La huella también aprueba el pago simulado de una etapa. El desafío incluye el sello y el número de etapa.
2. Las etapas suman el monto total, al céntimo.
3. Las referencias de pago empiezan con `SIM-` y la pantalla dice "Modo demostración".
4. Ningún dinero se mueve.

### CON-12 Casos de daño (obligatorios según `product-rules.md`)

1. **Coerción:** una confirmación forzada se ve voluntaria. El diseño da una salida discreta sin explicación (CON-6.4 y CON-6.5), y el texto dice "puedes no confirmar".
2. **Uso como arma:** la contraparte solo ve el apodo del creador, no datos personales. No hay búsqueda ni perfil público.
3. **Expectativa inflada:** el aviso de CON-2.3 y el nivel de prueba aparecen antes del botón de confirmar.

## Fuera de alcance

- Generar PDF con QR de verificación y página pública de verificación. D2 lo bloquea.
- Verificación de passkey en servidor (D2).
- Recuperación de cuenta por pérdida de passkey (D3). Se deja un punto de extensión para teléfono.
- Validación con RENIEC (D5).
- Pagos reales.

## Dependencias

- Rama `rogger/logica`: `computeContentHash`, `linkEvent`, `verifyChain`, `validateStagePlan`. Las tareas se escriben contra los tipos y se conectan después. `verifyChain` es asíncrona en esa rama.
- `src/shared/transitions.ts` y `firestore.rules` (arquitecto).
- `src/lib/webauthnConfig.ts` (arquitecto).
- Spec `seguridad-flujo-voz` para reglas, tokens y logs.
- Spec `motor-preguntas` para el borrador.

## Supuestos para revisión

- **S1.** Los estados actuales cubren el flujo: `draft`, `consented`, `recorded`, `in_review`, `signed`, `invited`, `active`, `declined`, `expired`. Habrá que confirmar si el estado `recorded` (hoy "voz y fotos capturadas") se reutiliza para "conversación terminada".
- **S2.** `chainHead` es lo que tu prompt llama `lastEventHash`. Se usa el nombre del repo.
- **S3.** En lugar del PDF, se entrega una sección técnica en pantalla con el sello completo y el historial.
- **S4.** El nivel de prueba "firma sin biometría" no existe en `ProofLevel`. Agregarlo cambia `types.ts` y las reglas. Alternativa: marcar `signed` con una bandera aparte. Marcado para el arquitecto.
- **S5.** El nivel `confirmed` en `docs/03` guarda IP y hora. En esta demo no hay servidor que vea la IP, así que no se guarda IP, solo la hora certificada.
- **S6.** El QR se genera en el navegador. Hace falta una biblioteca pequeña. Se pide aprobación antes de agregarla.

## Preguntas

- **P1.** ¿Cuál es el dominio final de Hosting? Hace falta para el `rpId`.
- **P2 (resuelta).** La anulación de firmas se trata como una versión nueva en el spec `edicion-por-acuerdo-mutuo`. CON-9 remite allí.
- **P3.** ¿La contraparte que usa huella debe poder hacerlo sin cuenta? WebAuthn la deja crear una credencial en ese momento, pero queda ligada a una sesión anónima que se puede perder.
