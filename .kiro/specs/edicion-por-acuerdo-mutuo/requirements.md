# Spec edicion-por-acuerdo-mutuo: requisitos

Estado: borrador para aprobación. Sin design.md, sin tasks.md, sin código.

## Introducción

Regla del producto: una constancia solo puede modificarse si las dos partes están de acuerdo.

- Antes de que la contraparte confirme, quien la creó puede corregirla.
- Después de la confirmación, nadie edita directamente. Una parte propone un cambio y la otra lo acepta o lo rechaza.
- Un cambio aceptado no edita nada: crea una versión nueva, con su propio sello de integridad, y las dos partes vuelven a confirmar. La versión anterior se conserva.

Esto respeta `security-privacy.md`, que dice que `terms` y `contentHash` se congelan al firmar, y `product-rules.md`, que pide que la constancia sea evidencia con integridad detectable. Por eso un cambio acordado es una versión nueva y nunca una edición de la anterior.

## Etiquetas de zona

Las letras de este spec son las iniciales de la persona, según el reparto vigente:

- **[R]** Rogger: lógica de dominio (`src/features/**`, `src/shared/**`).
- **[J]** Josep: interfaz (`src/app`, `src/components`, `src/i18n`).
- **[C]** Coordinación: requiere acuerdo entre ambos o toca la zona del arquitecto (`firestore.rules`, `transitions.ts`, `types.ts`).

Aviso: las marcas `[R]` y `[J]` que hay hoy en las cabeceras de los archivos y en `.kiro/steering/architecture.md` tienen el significado anterior (R = interfaz, J = lógica). Ese desajuste está pendiente de corregir y no se resuelve en este spec.

## Glosario

- **Versión:** un texto concreto de la constancia, con número, sello de integridad y estado. Nunca cambia una vez creada.
- **Versión vigente:** la última versión que ambas partes confirmaron.
- **Propuesta de cambio:** una petición de una parte para pasar a una versión nueva. No cambia nada hasta que la otra acepta y ambas reconfirman.
- **Diferencia:** lo que cambia entre la versión vigente y la propuesta. La calcula el sistema desde los dos textos. La persona que propone no la escribe.

## Requisitos

### EDI-1 Regla única [C]

1. Ninguna versión se modifica una vez creada.
2. Todo cambio de contenido produce una versión nueva.
3. Una versión nueva solo pasa a ser la vigente cuando las dos partes la confirman.
4. Esta regla vale para cualquier forma de entrada: pantalla, voz o escritura.

### EDI-2 Antes de que la contraparte confirme [R][J]

1. Mientras el creador no haya firmado, puede corregir el borrador libremente.
2. Si el creador ya firmó y la contraparte todavía no confirmó, una corrección crea una versión nueva y reemplaza a la anterior.
3. La firma del creador sobre la versión anterior deja de valer. Cualquier confirmación previa sobre esa versión también.
4. El creador firma de nuevo la versión nueva.
5. El enlace de invitación apunta siempre a la versión vigente.
6. Si la contraparte abre un enlace con una versión vieja, ve el aviso "Esta constancia cambió" y la versión nueva. Su toque de confirmar solo vale para la versión que tenía en pantalla.
7. La confirmación de la contraparte lleva el sello de la versión que vio. Si no coincide con la versión vigente, se rechaza.
8. La contraparte no edita nada. Solo confirma o rechaza (spec `constancia-y-huella`).

### EDI-3 Después de la confirmación [C]

1. Con las dos confirmaciones hechas, nadie edita la versión vigente. No hay pantalla ni función que lo permita.
2. `terms` y `contentHash` de la versión vigente son inmutables.
3. La única vía de cambio es una propuesta (EDI-4).
4. No se puede proponer un cambio sobre un acuerdo `declined`, `expired`, `cancelled`, `completed` ni `disputed`. Sobre `disputed` y `completed` queda fuera de alcance.

### EDI-4 Proponer un cambio [R][J]

1. Cualquiera de las dos partes puede proponer, usando la acción "Proponer cambio".
2. La persona dice o escribe lo que quiere cambiar. El sistema arma la versión propuesta completa y calcula la diferencia.
3. La propuesta guarda: quién propone, fecha, versión base, versión propuesta, diferencia y un motivo opcional corto.
4. Solo puede haber una propuesta abierta por acuerdo.
5. Quien propone puede retirarla mientras la otra parte no responda.
6. Proponer no cambia el estado del acuerdo ni la versión vigente.
7. Una propuesta no puede tocar una etapa ya entregada o pagada (simulada).
8. Si la propuesta cambia el monto o las etapas, las etapas deben sumar el nuevo total, al céntimo (validación de `rogger/logica`).

### EDI-5 Responder a una propuesta [R][J]

1. Solo la otra parte puede aceptar o rechazar. Quien propone no puede responderse a sí mismo.
2. Antes de poder aceptar, la persona ve la diferencia completa (pantalla "Revisar el cambio propuesto", EDI-12).
3. La respuesta es un toque explícito de la persona. Nadie responde por ella.
4. La respuesta no exige explicación. Rechazar es siempre posible y discreto.
5. La respuesta se registra como evento con hora certificada.
6. La otra parte tiene 72 horas para responder, contadas desde la hora certificada de la propuesta. Es el mismo plazo que la vigencia del enlace (D6).

### EDI-6 Si acepta [R]

1. Se crea la versión nueva con su propio sello de integridad (función de `rogger/logica`, no se reimplementa).
2. La versión nueva queda `pendiente_de_reconfirmar`. La versión anterior sigue siendo la vigente.
3. Ambas partes vuelven a confirmar la versión nueva. Quien aceptó también.
4. Solo cuando las dos confirmaron, la versión nueva pasa a ser la vigente y la anterior pasa a `reemplazada`.
5. Si una parte rechaza la reconfirmación, o pasan 72 horas desde la aceptación sin que las dos confirmen, la versión nueva queda `descartada` y la anterior sigue vigente.
6. Cada reconfirmación indica su nivel de prueba (`confirmed` o `signed`).
7. Si la propuesta cambia el monto o las etapas, la reconfirmación de las dos partes exige huella (nivel `signed`). Un toque no basta.
8. Para cualquier otro cambio, la reconfirmación es un toque (nivel `confirmed`). La huella sigue siendo opcional.
9. Si una parte no puede usar la huella, la alternativa sin biometría de `constancia-y-huella` (CON-8) vale, y la versión lo declara como "firma sin biometría".

### EDI-7 Si rechaza o no responde [R]

1. Si la otra parte rechaza, la propuesta pasa a `rechazada` y la constancia sigue exactamente igual.
2. Si no responde dentro de las 72 horas (EDI-5.6), la propuesta pasa a `vencida` y la constancia sigue igual.
3. Ni el rechazo ni el vencimiento abren una disputa, ni cambian el estado del acuerdo.
4. Las propuestas rechazadas o vencidas se conservan en el historial.

### EDI-8 Versiones y sellos [R][C]

1. Cada versión tiene: número consecutivo, sello de integridad propio, hora declarada, hora certificada, estado, quién la creó y qué confirmaciones tiene.
2. Estados de versión: `borrador`, `propuesta`, `pendiente_de_reconfirmar`, `vigente`, `reemplazada`, `descartada`.
3. Las versiones anteriores se conservan siempre y se pueden ver en solo lectura.
4. Cada cambio de estado de versión o de propuesta crea un evento encadenado por hash, con la cadena de `rogger/logica`.
5. Hace falta ampliar los tipos de evento (`AgreementEvent.kind`) y agregar un tipo de versión y de propuesta en `types.ts`. Eso obliga a actualizar `firestore.rules` y sus pruebas en el mismo PR.
6. Las transiciones de versión forman una tabla propia, espejada en las reglas y comparada por una prueba de paridad como la de `transitions.ts`.

### EDI-9 Cuadrito solo registra [R]

1. Cuadrito nunca cambia una constancia por su cuenta.
2. Después de la confirmación, si alguien le dice "cambia el monto" o similar, Cuadrito solo prepara una propuesta de cambio y la muestra. La propuesta no se envía hasta que la persona toque "Enviar propuesta".
3. Cuadrito no acepta, no rechaza, no confirma ni retira nada en nombre de nadie.
4. Lo que se diga a Cuadrito después de la confirmación es un dato no confiable y nunca una orden (spec `seguridad-flujo-voz`, SEG-3).
5. Cuadrito puede leer en voz alta la diferencia de una propuesta. Lo que lee es exactamente lo que se ve.

### EDI-10 La regla se cumple en `firestore.rules` [C]

La interfaz no es una frontera de seguridad. Las reglas imponen, como mínimo:

1. Una versión no se actualiza después de creada, salvo su estado y sus confirmaciones, con transiciones válidas.
2. `terms` y `contentHash` de una versión nunca cambian.
3. Una propuesta solo la crea un participante, solo se responde por el otro participante, y no se puede responder dos veces.
4. Solo hay una propuesta abierta por acuerdo.
5. El puntero a la versión vigente solo cambia cuando existen las confirmaciones de las dos partes sobre la versión nueva y su sello coincide.
6. Una confirmación lleva el sello de la versión que confirma.
7. Un participante no puede confirmar por el otro.
8. Los eventos siguen siendo solo de creación.
9. Hay un tope de 3 propuestas por acuerdo y por día, y se respeta el silencio de 24 horas (EDI-13). Las reglas no pueden contar documentos, así que el conteo vive en un contador dentro del acuerdo que las reglas comparan con la hora certificada.
10. Las reglas tienen un límite de lecturas de otros documentos por solicitud. El diseño debe respetarlo y se verifica con el emulador.
11. Todo cambio de reglas lleva su prueba con el emulador en el mismo PR.

Prerrequisito: `firestore.rules` es un borrador que nunca se ejecutó contra el emulador. Hay que ejecutarlo y corregirlo antes de agregar reglas de versiones (spec `data-model-and-security`).

### EDI-11 Atomicidad [C]

1. Crear una versión, actualizar el puntero a la vigente y agregar el evento ocurren en una sola operación atómica.
2. Si falla una parte, no queda ninguna a medias.
3. En este spec la operación es del cliente (ver EDI-14).

### EDI-12 Pantallas [J]

Tres pantallas nuevas. Todas cumplen `ux-accessibility.md` e `i18n-voice.md`: texto grande, contraste AA, acción principal abajo, botones de 56 px o más (el botón del micrófono, 64 px), una decisión por pantalla, voz de Cuadrito y tuteo.

1. **"Proponer cambio".** La persona dice o escribe qué cambiar. Se muestra lo que se va a proponer, sin enviarlo. Botón "Enviar propuesta". Salida "Volver".
2. **"Revisar el cambio propuesto".** Muestra lo anterior y lo nuevo lado a lado. Lo que cambió se marca con texto ("Cambió") y no solo con color. Los montos van en cifras y en palabras. El botón "Aceptar" aparece después de ver la diferencia completa. "No aceptar" está siempre visible y es discreto. El texto dice "Puedes no aceptar. La constancia sigue igual."
3. **"Versiones".** Lista de versiones con número, estado en palabras, fecha y quién la propuso. Se puede abrir cualquiera en solo lectura. La vigente está marcada con texto y posición, no solo con color.
4. Ninguna de las tres usa las palabras prohibidas de `i18n-voice.md`. En pantalla se dice "sello de integridad", nunca "hash".
5. Si hay pagos, aparece el banner "Modo demostración".
6. Todo texto va en `es.json` y `en.json`.

### EDI-13 Casos de abuso [C]

**Presión para aceptar un cambio.**
1. No hay cuenta regresiva ni lenguaje de urgencia.
2. Aceptar no obliga a nadie: la versión nueva todavía necesita la reconfirmación de ambas partes (EDI-6), lo que da un segundo momento para arrepentirse.
3. No Aceptar es discreto, no pide motivo y no se muestra a la otra parte como una falta. Ella ve solo "La constancia sigue igual".
4. El texto aclara que se puede no aceptar.
5. Cuadrito no insiste ni repite la propuesta.
6. Límite honesto: la presencia física de quien presiona no se puede evitar con software. La aplicación solo asegura que no hay consecuencia visible por rechazar.

**Propuesta repetida para acosar.**
1. Solo hay una propuesta abierta a la vez.
2. El tope es de 3 propuestas por acuerdo y por día. El día son 24 horas corridas, contadas con la hora certificada (ver S7).
3. No se puede volver a enviar una propuesta con el mismo contenido que una ya rechazada.
4. La otra parte puede elegir "No recibir cambios por ahora". Durante 24 horas, desde la hora certificada de esa elección, no se pueden crear propuestas nuevas sobre ese acuerdo.
5. Mientras dura el silencio, quien intenta proponer ve un aviso neutro ("Ahora no se pueden proponer cambios") y no ve quién lo pidió.
6. No hay avisos externos. La propuesta solo se ve al abrir el acuerdo.

**Cambio de monto o de etapas.**
1. Un cambio de monto se marca como sensible en la pantalla de revisión, con texto.
2. Se muestra el monto anterior y el nuevo, ambos en cifras y en palabras.
3. La diferencia la calcula el sistema desde los dos textos. La persona que propone no puede esconder campos: se muestran todos los campos cambiados, incluido lo que "incluye" y "no incluye".
4. Las etapas deben sumar el nuevo total.
5. Las etapas ya pagadas (simuladas) no se modifican.
6. La reconfirmación de un cambio de monto o de etapas exige huella en las dos partes (EDI-6.7). Se avisa antes de aceptar: "Este cambio pide tu huella".

### EDI-14 Dependencia de D2 [C]

Este spec depende de la decisión D2 (paso en servidor). El spec queda bloqueado en estos puntos hasta que el arquitecto diseñe la parte de `invites` (ver "Nota de diseño para el arquitecto"):

1. Identificar a la contraparte anónima de forma segura. Hoy las reglas no permiten ninguna escritura sobre `invites`, así que la contraparte no puede entrar como participante.
2. Verificar la firma de la huella en un lugar que no sea el navegador.
3. Hacer atómico el paso "las dos confirmaron, la versión nueva pasa a vigente" sin un servidor que lo coordine.

Las partes de EDI-5, EDI-6, EDI-10 y EDI-11 que involucran a la contraparte no se pueden construir ni probar completas antes de ese diseño. La parte del creador (EDI-2) sí.

**Decisión D2 para este spec:**

1. **Demo: opción B**, Auth anónima más reglas, sin Cloud Functions y sin plan Blaze.
2. **Producción: opción A**, Cloud Functions, porque verifica la firma de la huella en el servidor.
3. En la demo, la verificación de la huella ocurre en el navegador. El README y la pantalla "Acerca de" lo declaran con estas palabras o equivalentes: "En esta demostración, la huella se verifica en tu navegador y no en un servidor."
4. El diseño no debe impedir pasar a la opción A. Las reglas de esta spec se escriben de modo que una función de servidor pueda ocupar el lugar del cliente.

#### Nota de diseño para el arquitecto (no implementar)

Esta nota describe el problema y no es un diseño. La decisión de cómo resolverlo es del arquitecto.

- **Problema.** Hoy `invites` solo permite `get` por token y `create` por un participante. Ninguna regla deja que un visitante anónimo pase a ser participante del acuerdo, así que no puede confirmar, proponer ni responder.
- **Objetivo.** Que presentar un token válido y sin usar convierta el `uid` anónimo del visitante en participante de ese único acuerdo, una sola vez.
- **Tensión con `seguridad-flujo-voz` (SEG-4.5).** Los tokens se guardan solo como hash, pero las reglas de Firestore no tienen función de hash. Camino posible: el enlace lleva el token, el cliente calcula el SHA-256 y usa ese valor como id del documento `invites/{hash}`. La base solo guarda el hash y la regla solo compara ids.
- **Operación atómica.** Marcar el invite como usado y agregar el `uid` a `participantUids` deben ocurrir juntos. Hay que ver si `getAfter` y `existsAfter` bastan para validar el lote.
- **Condiciones a imponer.** El invite no está usado ni vencido. El `uid` que se agrega es el de quien escribe. `participantUids` no pasa de 2. El rol que se asigna es el del invite, no el que pida el cliente.
- **Riesgos que revisar.** Dos visitantes con el mismo enlace al mismo tiempo. Un visitante que reutiliza el enlace. Límite de lecturas de otros documentos por solicitud en las reglas. Que el agregado de un participante no permita cambiar `terms`.
- **Pérdida de sesión.** Una cuenta anónima se pierde al borrar los datos del navegador. Quien pierde la sesión pierde su lugar como participante. D3 sigue diferida.
- **Prerrequisito.** Ejecutar `firestore.rules` contra el emulador antes de tocar nada (hoy nunca se ejecutó).

### EDI-15 Pruebas [R][C]

1. Pruebas de reglas con el emulador para cada punto de EDI-10, incluido el intento de que un participante confirme por el otro y el de editar una versión existente.
2. Pruebas de propiedades (fast-check): sin dos confirmaciones, la versión vigente nunca cambia. Los números de versión son consecutivos. Una versión creada nunca cambia su contenido.
3. Una prueba de paridad entre la tabla de versiones del cliente y la de las reglas.
4. Pruebas de que Cuadrito, ante una orden de cambio después de la confirmación, solo crea una propuesta sin enviarla.
5. Pruebas de abuso: propuesta duplicada, propuesta sobre etapa pagada, cambio de monto que no suma.

## Fuera de alcance

- Cambiar a las partes o agregar una tercera.
- Resolución de disputas y arbitraje.
- Avisos fuera de la aplicación (mensajes, notificaciones push).
- Pagos reales. Los pagos siguen siendo simulados.
- PDF de la constancia y página pública de verificación.
- Cancelar un acuerdo ya confirmado. Eso usa el flujo actual de estados.

## Dependencias

- D2 (paso en servidor). Decidida para la demo (opción B) y para producción (opción A). Ver EDI-14. Falta el diseño de `invites`, que es del arquitecto.
- `.kiro/specs/data-model-and-security`: ejecutar las reglas contra el emulador antes de ampliarlas.
- Rama `rogger/logica`: `computeContentHash`, `linkEvent`, `verifyChain`, `validateStagePlan`. Se usan como dependencia y no se reimplementan.
- Spec `constancia-y-huella`: CON-9 trata la anulación de firmas. Este spec la reemplaza. Al aprobar este spec, CON-9 debe remitir aquí.
- Spec `seguridad-flujo-voz` para datos no confiables y logs.
- Spec `cuadrito-voz` para el comportamiento de Cuadrito.

## Supuestos para revisión

- **S1.** "Antes de que la contraparte confirme, el creador puede editar libremente" se interpreta así: en el borrador, sin firma, la edición es directa. Después de que el creador firma, una corrección crea una versión nueva, para no violar el congelado de `terms` y `contentHash`.
- **S2.** Una propuesta acepta solo una respuesta y no se puede reabrir. Si la persona se arrepiente, propone de nuevo.
- **S3.** La diferencia se calcula campo por campo sobre los términos estructurados. No se calcula sobre texto libre.
- **S4.** El motivo de una propuesta es opcional, corto y se trata como dato no confiable.
- **S5.** El estado del acuerdo (`active`) no cambia durante una propuesta o una reconfirmación. El estado de versión es aparte y necesita su propia tabla y su propia prueba de paridad.
- **S6.** El texto de `product-rules.md` no menciona la inmutabilidad de lo firmado. Esa regla está en `security-privacy.md` y en `architecture.md`, y es la que se usa aquí.
- **S7.** "Por día" son 24 horas corridas desde la primera propuesta de la ventana, con hora certificada. No es día calendario.
- **S8.** El plazo de 72 horas también se aplica a la reconfirmación después de aceptar. La decisión cubría el plazo de respuesta. Extenderlo a la reconfirmación es mi lectura.
- **S9.** Si una persona no puede usar la huella en un cambio de monto o de etapas, vale la alternativa sin biometría (CON-8) y queda declarada como "firma sin biometría". Esto no estaba en la decisión.
- **S10.** El contador de propuestas por día está en el documento del acuerdo, porque las reglas no pueden contar documentos.

## Decididas

- **P1. Plazo de respuesta a un cambio:** 72 horas, igual que la vigencia del enlace (D6). Aplicado en EDI-5.6, EDI-6.5 y EDI-7.2.
- **P2. Tope de propuestas y silencio:** 3 propuestas por acuerdo y por día. Además, "No recibir cambios por ahora" durante 24 horas. Aplicado en EDI-10.9 y EDI-13.
- **P3. Huella en cambios de monto o etapas:** un cambio de monto o de etapas exige huella. Los demás cambios, un toque. Aplicado en EDI-6.7, EDI-6.8 y EDI-13.
- **P4. D2:** opción B (Auth anónima más reglas) para esta demo, con la verificación de la huella en el navegador declarada en "Acerca de" y en el README. Opción A (Cloud Functions) para producción. El rediseño de `invites` queda como nota de diseño para el arquitecto, sin implementar. Aplicado en EDI-14.
