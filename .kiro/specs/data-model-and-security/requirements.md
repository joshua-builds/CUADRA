# Spec data-model-and-security: requisitos

Estado: implementado en la rama `feat/data-model-and-security`. Verificado contra el emulador de Firestore y Storage (ver tasks.md).

## Introducción

Este spec fija el modelo de datos de Cuadra y las reglas de seguridad que lo protegen. Las reglas son la frontera real de seguridad: el cliente no lo es (`architecture.md`, `security-privacy.md`). Todo invariante importante se repite en `firestore.rules` y `storage.rules`, y cada regla tiene una prueba contra el emulador.

Incluye la decisión D2 en su opción B para la demostración: sesión anónima más reglas. El diseño de la invitación está en `design-invites.md`.

## Glosario

- **Creador:** quien crea el acuerdo y lo firma. En este spec el trabajador es el rol `provider` y el cliente es el rol `client`. El creador puede tener cualquiera de los dos.
- **Contraparte:** la otra parte. Entra con un enlace, sin cuenta, con una sesión anónima.
- **Cadena de eventos:** los eventos de un acuerdo, cada uno con el sello del anterior. `chainHead` es el sello del último.
- **Sello de integridad:** `contentHash` en el código. Nunca se escribe "hash" en la pantalla.

## Requisitos

### DMS-1 Modelo de datos

1. Un acuerdo guarda solo estos campos: `status`, `terms`, `participants`, `participantUids`, `contentHash`, `chainHead`, `declaredAt`, `certifiedAt`, `createdBy`, `updatedAt`, `consentId`, `inviteHash`. Cualquier otro campo se rechaza.
2. `participants` es un mapa por rol (`provider`, `client`). Cada entrada tiene `uid`, `role`, `displayName`, `phoneHash`, `proofLevel` y `confirmedAt`.
3. El creador ocupa la entrada de su rol. La otra entrada tiene `uid` nulo hasta que la contraparte entra por el enlace.
4. `participantUids` refleja los `uid` no nulos y siempre incluye al creador. Tiene a lo sumo 2.
5. `terms` tiene exactamente `what`, `amount`, `deadline`, `includes`, `excludes` y `place`, con las restricciones de `schemas.ts`.
6. El dinero es un entero de unidades menores y una moneda (`PEN` o `USD`).
7. `certifiedAt` es la hora del servidor, fijada al crear y nunca cambia.
8. Las etapas viven en `agreements/{id}/stages`, los eventos en `agreements/{id}/events` y las invitaciones en `invites/{hash}`.
9. `types.ts` y `schemas.ts` describen el mismo modelo que las reglas. Una prueba compara las listas de campos.

### DMS-2 Usuarios, credenciales y consentimientos

1. Un usuario solo lee y escribe su propio documento, que tiene `uid`, `displayName`, `district` opcional y `createdAt`.
2. Se rechaza cualquier campo personal: DNI, teléfono, dirección, ubicación, huella, plantilla biométrica o vector facial.
3. Las credenciales WebAuthn guardan solo `credentialId`, `publicKey`, `transports` opcional y `createdAt`. Nunca una clave privada. Se crean, no se editan ni se borran.
4. Un consentimiento guarda `noticeVersion`, `acceptedAt` (hora del servidor) y `heard: true`. No se edita ni se borra, así un cambio de redacción posterior no puede reescribirlo.
5. Un consentimiento con `heard` falso se rechaza: el aviso debe haberse escuchado completo.
6. El usuario no puede borrar su documento desde el cliente. El borrado de cuenta es un paso del servidor (D7).

### DMS-3 Acuerdos

1. Solo los participantes leen un acuerdo. Un listado solo funciona si filtra por `participantUids` con el `uid` propio.
2. Crear exige: sesión, estado `draft`, `createdBy` igual al `uid`, un solo participante, `chainHead`, `inviteHash` y `consentId` nulos, y `certifiedAt` igual a la hora del servidor.
3. Los cambios de estado siguen la tabla de `transitions.ts`.
4. Cada cambio lo hace solo el actor que corresponde:
   - Confirmar o rechazar (`invited` a `active` o `declined`): solo la contraparte. El creador nunca lo hace por ella.
   - Pasar a `consented`, `recorded`, `in_review`, `signed`, `invited`, `expired` o `cancelled`: solo el creador.
   - Lo que ocurre con el acuerdo vivo (`active`, `completed`, `disputed`): cualquiera de las dos partes, salvo cancelar, que es del creador.
5. Pasar a `consented` exige un consentimiento propio existente y un evento `consent_given` en el mismo lote.
6. Firmar (`signed`) exige monto y fecha definidos, la hora de confirmación del servidor y un evento `signed`.
7. Después de firmar, `terms` y `contentHash` no cambian.
8. `declined` y `cancelled` son finales: ningún campo cambia después.
9. Quedan inmutables siempre: `createdBy`, `declaredAt`, `certifiedAt`, `participantUids` (salvo la entrada de la contraparte), y el `uid`, rol, nombre y teléfono de cada entrada.
10. Un acuerdo no se borra.

### DMS-4 Etapas y roles

1. Solo el creador escribe el plan de etapas, y solo antes de firmar. Una etapa nace `pending`, sin referencia de pago.
2. Solo el trabajador entrega: `pending` a `in_progress` y `in_progress` a `delivered`.
3. Solo el cliente aprueba y paga: `delivered` a `paid`. Exige una referencia que empiece con `SIM-`.
4. Cualquiera de las dos partes puede marcar una etapa como `disputed`.
5. Una etapa solo se mueve con el acuerdo `active` o `disputed`.
6. Al mover una etapa solo cambian `status` y `simulatedPaymentRef`.
7. Una etapa no se borra.
8. Los pagos son simulados. Una referencia que no empieza con `SIM-` se rechaza.

### DMS-5 Eventos y cadena

1. Un evento solo se crea. No se edita ni se borra, para nadie.
2. El id del documento es el sello del evento, así que no se puede crear dos veces.
3. `chainHead` solo se mueve a un evento creado en el mismo lote. Un evento sin el movimiento de `chainHead`, o el movimiento sin el evento, se rechaza.
4. Un evento apunta al `chainHead` anterior y su `seq` es el del anterior más uno. El primero tiene `seq` 1 y `prevHash` nulo.
5. El evento lo firma quien lo crea: `actorUid` es su `uid`.
6. `certifiedAt` del evento es la hora del servidor.
7. Los tipos de evento son los de `types.ts`. El resumen es una línea de hasta 280 caracteres. No se admite ningún otro campo, por ejemplo una transcripción.

### DMS-6 Invitaciones (D2 opción B)

El diseño completo está en `design-invites.md`. Las reglas son:

1. El id de la invitación es el SHA-256 del token. La base nunca guarda un enlace usable.
2. Solo el creador crea la invitación, en el mismo lote que mueve el acuerdo a `invited` y registra el evento `invite_sent`.
3. Dura como máximo 72 horas (D6).
4. No se puede listar. Se lee solo por su id exacto, con sesión, mientras sea utilizable, o por quien ya la usó.
5. El token convierte a la sesión anónima en la contraparte una sola vez: consumir la invitación y agregarse al acuerdo ocurren en el mismo lote.
6. Una invitación vencida, usada, de otro acuerdo, o que ya no es la vigente del acuerdo, no sirve para entrar.

### DMS-7 Confirmación de la contraparte

1. Con un toque, la contraparte confirma. El acuerdo pasa a `active`, su entrada recibe `confirmedAt` del servidor y `proofLevel` `confirmed`, y se registra `counterpart_confirmed`.
2. La huella es opcional y sube el nivel a `signed`. Las reglas no pueden verificar la firma (D2 opción A es la respuesta de producción).
3. Con "No quiero confirmar", el acuerdo pasa a `declined` y se registra `counterpart_declined`. No se pide ni se guarda un motivo.
4. La confirmación vale solo mientras la invitación no venció.
5. Nadie confirma por el otro: el creador no puede mover el acuerdo a `active` ni escribir la confirmación de la contraparte.
6. No se admite `verified` ni `reinforced` como nivel de la contraparte.

### DMS-8 Storage

1. El audio y las fotos solo los sube el creador, y solo con el acuerdo en `consented`, `recorded` o `in_review`: nada se captura antes del consentimiento.
2. Tope de 2 MB para el audio y de 600 KB para una foto. Tipos de archivo cerrados.
3. Un archivo nunca se reemplaza ni se borra.
4. Solo los participantes leen.
5. El PDF no tiene ruta de escritura desde el cliente.

### DMS-9 Pruebas

1. Cada regla tiene una prueba contra el emulador, incluidos los intentos de ataque: confirmar por el otro, leer un acuerdo ajeno, listar todos los acuerdos, editar o reemplazar una versión congelada, reutilizar un enlace, usar un enlace vencido, usar el enlace de otro acuerdo, entrar sin consumir la invitación y falsificar un evento.
2. Una prueba compara las tablas de estados del cliente y de las reglas en los dos sentidos. No necesita emulador y corre con `npm test`.
3. Un conjunto de pruebas ejecuta el código del cliente (`invites.ts`) contra las reglas reales, para probar que ambos acuerdan y que la cadena que se escribe pasa `verifyChain`.
4. Las pruebas de reglas se ejecutan con `npm run test:rules` y en CI con la misma configuración.

### DMS-10 Entorno

1. Las pruebas de reglas necesitan Java 21 o posterior y Firebase CLI.
2. `npm run emulators`, `npm run seed` y `npm run dev` funcionan juntos. El seed escribe con las reglas apagadas, solo en el emulador, y se niega a correr si no se declara el emulador.
3. Sin secretos en el repositorio. Ningún dato real en las pruebas ni en el seed.

## Fuera de alcance

- Que las etapas sumen el monto total en las reglas. Las reglas no pueden sumar una lista. La validación sigue en el cliente (`src/features/stages/validation.ts`).
- Verificar la firma WebAuthn en el servidor (D2 opción A).
- Versiones y propuestas de cambio (spec `edicion-por-acuerdo-mutuo`).
- App Check en la consola de Firebase. Las reglas no ven su token.
- Borrado de cuenta (D7) y región de datos (D9).
- Generar el PDF de la constancia.

## Dependencias

- `src/shared/transitions.ts`, `types.ts`, `schemas.ts`.
- Rama `rogger/logica` (ya fusionada en `integracion`): `linkEvent`, `verifyChain`, `sha256Hex`.

## Supuestos para revisión

- **S1.** El diseño de `invites` es mío. El documento `design-invites.md` no existía antes de este trabajo, solo la nota de diseño dentro de `edicion-por-acuerdo-mutuo`. Debe revisarlo el arquitecto.
- **S2.** `participants` pasa de lista a mapa por rol. Es necesario porque la contraparte no puede leer el acuerdo antes de entrar y una lista no se puede actualizar por campo.
- **S3.** La contraparte entra al abrir el enlace, antes de ver el resumen. La alternativa, copiar el resumen dentro de la invitación, duplicaría datos.
- **S4.** El cliente deja una hora de margen: la invitación dura 71 horas en la práctica, para no ser rechazada por un reloj adelantado.
- **S5.** `confirmedAt` de la contraparte es la hora del servidor, no la del teléfono.
- **S6.** No se exige que `proofLevel` `signed` tenga una credencial registrada. Las reglas no pueden comprobarlo.

## Decisiones pendientes

- **P1.** Fotos en Storage: se conserva la ruta de fotos para el flujo manual aunque el flujo por voz no usa cámara. ¿Se elimina?
- **P2.** `Permissions-Policy` en `firebase.json` hoy permite `camera=(self)`. El flujo por voz pide que la cámara nunca se use. Cambiarlo es del arquitecto.
