# Spec firestore-adapter: diseño

Estado: borrador para aprobación. Solo diseño. No hay código, ni cambios a `firestore.rules`, ni pruebas nuevas.

Objetivo: que dos celulares compartan los mismos datos. Hoy todo vive en `src/features/store/memory.ts`, que se vacía al recargar. Este diseño pone un almacén de Firestore con el mismo contrato, para que `agreements`, `stages` y `timeline` no cambien de lógica.

Zonas: adaptador y reglas (arquitecto/Joshua), módulos que lo consumen (`agreements`, `stages`, `timeline`, lógica de Rogger), invitaciones (pantallas de Josep).

Documentos de apoyo: `docs/discovery/06-decisiones-abiertas.md` (D2, D3, D6, D8), `.kiro/specs/constancia-y-huella/requirements.md` (CON-4, CON-5, CON-6, CON-10), `.kiro/steering/security-privacy.md`.

## 1. Lo que hay que saber antes de leer el resto

Cuatro hallazgos cambian el trabajo respecto a "poner Firestore detrás de memory.ts".

**H1. El contrato de memory.ts es síncrono y Firestore no.** `getAgreement`, `getEvents`, `getStage`, `listStagesFor`, `listAgreementsFor` devuelven el valor. `commitChange`, `commitEvent`, `commitStageChange` devuelven `boolean` al instante. Con Firestore, todas pasan a `Promise`. El contrato se conserva en significado, no en firma. Los módulos de Rogger (`agreements/index.ts`, `stages/index.ts`, `timeline/index.ts`) necesitan un `await` en cada llamada. Es un cambio mecánico, pero toca archivos de su zona.

**H2. El modelo de datos del árbol de trabajo de `feat/data-model-and-security` ya no coincide con el de `integracion`.** Allí, sin commit todavía, `participants` es un mapa por rol (`{ provider, client }`) y el acuerdo tiene `consentId` e `inviteHash`. En `integracion`, `agreements/index.ts` crea `participants` como lista de 2 y `agreementSchema` exige `.length(2)`. Cuando esa rama se fusione, `memory.ts` rechazará lo que `create` construye (valida con `agreementSchema.parse`) y es previsible que fallen tests de `agreements`, `agreementEvents` y `stagesFlow`. No lo verifiqué ejecutando la fusión. Hay que decidir quién migra `create` y sus tests (ver sección 11, D-1).

**H3. Las reglas de rol y de invitación ya están escritas en ese árbol de trabajo.** Son sin commit y no las ejecuté yo: cubren "solo el trabajador entrega, solo el cliente aprueba y paga", el id de invitación como SHA-256 del token y el ingreso de la contraparte (`joinOk`). Este diseño parte de ellas. Lo que sigue son las brechas que encontré al leerlas (sección 8.2), no una reescritura.

**H4. Una transacción de Firestore no funciona sin conexión.** `runTransaction` falla si no hay red. El diseño asume que las escrituras que mueven `chainHead` exigen conexión en esta fase. La cola offline (D8) queda fuera. Ver sección 5.

## 2. Contrato de `src/features/store/memory.ts`

Lista exacta de lo que exporta hoy. "Async" indica el cambio de firma en el contrato nuevo. Todo lo demás se conserva.

### 2.1 Sesión, reloj y latencia

| Función | Promete | En Firestore |
|---|---|---|
| `class NotSignedInError` | Se lanza si no hay usuario. | Igual. |
| `interface SessionUser { uid, displayName }` | Quién actúa. El nombre lo ve la otra parte. | `uid` de Auth. `displayName` de `users/{uid}`. |
| `setCurrentUser(next)` | Fija el usuario. Solo pruebas y conexión de Auth. | No existe. Lo reemplaza `onAuthStateChanged`. |
| `currentUser()` | Devuelve copia del usuario o lanza `NotSignedInError`. | Lee `auth.currentUser`. Requiere esperar a que Auth esté listo antes de la primera pantalla. |
| `setClock(fn)` / `now()` | Reloj inyectable. | `now()` devuelve `Date.now()`. Solo sirve para `declaredAt`. Nunca para `certifiedAt` (ver C4). |
| `setLatency(min, max)` / `wait()` | Retardo simulado. | `wait()` no hace nada. `setLatency` no existe. |
| `newId()` | `agr_<uuid>`. | Igual. Las reglas no limitan el formato del id. |

### 2.2 Acuerdos

| Función | Promete | En Firestore |
|---|---|---|
| `getAgreement(id)` | Documento guardado o `undefined`. No se muta. | **Async.** `getDoc`. Pasa por `agreementSchema.parse`. `undefined` si no existe o las reglas niegan la lectura. |
| `putAgreement(doc)` | Valida, guarda y avisa. Lanza antes de guardar si es inválido. | **Async.** Transacción con la precondición de C3. Solo para cambios sin evento. |
| `listAgreementsFor(uid)` | Acuerdos donde participa, el más nuevo primero. | **Async.** `query(agreements, where('participantUids','array-contains',uid))`. Orden por `declaredAt` descendente, desempate por `id`. Pide índice compuesto en `firestore.indexes.json`. |
| `onStoreChange(listener)` | Avisa tras cualquier cambio. Devuelve cómo parar. | Un solo `onSnapshot` sobre la consulta de `listAgreementsFor`. Ver sección 6. |
| `commitNewAgreement(doc, first)` | Acuerdo y primer evento entran juntos o ninguno. `seq` 1, `prevHash` nulo, `chainHead` = hash del evento. | **Async.** `writeBatch` de 2 escrituras: `agreements/{id}` y `agreements/{id}/events/{hash}`. |
| `commitChange(snapshot, next, event)` | Reemplaza el acuerdo y agrega un evento en un solo paso. `false` si `snapshot` ya no es lo guardado. | **Async.** Transacción. Ver sección 5. |
| `seedAgreements(docs)` | Solo pruebas. | No existe. |

### 2.3 Eventos

| Función | Promete | En Firestore |
|---|---|---|
| `getEvents(agreementId)` | Eventos en orden de `seq`. No se mutan. | **Async.** `getDocs(events, orderBy('seq'))`. Cada documento pasa por Zod. |
| `listEventsFor(agreementId)` | Copias, el más antiguo primero. | **Async.** Igual que `getEvents`. |
| `commitEvent(event, expectedHead)` | Agrega un evento y mueve `chainHead`. `false` si la cabeza ya se movió. | **Async.** Transacción. Ver sección 5. |
| `onEventsChange(agreementId, listener)` | Avisa tras cambiar los eventos de un acuerdo. | Se deriva del `onSnapshot` del documento del acuerdo: cuando cambia `chainHead`, se piden los eventos nuevos con `getDocs`. No hay `onSnapshot` sobre la lista (CON-10.2). |

### 2.4 Etapas

| Función | Promete | En Firestore |
|---|---|---|
| `getStage(id)` | La etapa guardada o `undefined`. | **Async.** Hace falta el `agreementId` para armar la ruta `agreements/{a}/stages/{id}`. Ver C6. |
| `listStagesFor(agreementId)` | Etapas en orden del plan. | **Async.** `getDocs(stages, orderBy('order'))`. |
| `replaceStages(agreementId, plan)` | Reemplaza todo el plan. No escribe nada si una etapa es inválida. | **Async.** `writeBatch`: crea las nuevas, borra las que sobran, sube `updatedAt` del acuerdo. Requiere la regla de borrado de la brecha G2. |
| `putStage(stage)` | Valida, guarda y avisa. Sin evento. | **Async.** Solo antes de firmar, lo escribe el creador. |
| `commitStageChange(aSnap, aNext, sSnap, sNext, event)` | Cambia una etapa y agrega un evento en un paso. `false` si alguno de los dos cambió. | **Async.** Transacción que lee acuerdo y etapa. Ver sección 5. |
| `onStagesChange(agreementId, listener)` | Avisa tras cambiar las etapas. | Se deriva del cambio de `chainHead`, igual que los eventos. |
| `seedStages(list)` | Solo pruebas. | No existe. |

### 2.5 Suscripción y limpieza

| Función | Promete | En Firestore |
|---|---|---|
| `subscribeLive(register, read, deliver)` | Entrega `read()` una vez tras el retardo y otra tras cada cambio. Cambios del mismo tick se entregan una vez. Devuelve cómo parar. Una excepción en `deliver` no se atrapa. | El adaptador la reimplementa sobre `onSnapshot`. La primera entrega llega con la primera instantánea. Se conservan "una vez por tick" y "no atrapar excepciones". |
| `resetStore()` | Solo pruebas. | No existe. |

### 2.6 Cambios al contrato

- **C1. Lecturas async.** `getAgreement`, `getEvents`, `listEventsFor`, `getStage`, `listStagesFor`, `listAgreementsFor` devuelven `Promise`.
- **C2. Escrituras async.** `putAgreement`, `putStage`, `replaceStages`, `commitEvent`, `commitChange`, `commitNewAgreement`, `commitStageChange` devuelven `Promise`. Las que hoy devuelven `boolean` siguen devolviendo `boolean` dentro de la promesa.
- **C3. Qué significa "snapshot".** En memoria es identidad de objeto. En Firestore es la terna `(status, chainHead, updatedAt)` del documento tal como se leyó. La transacción vuelve a leer y devuelve `false` sin escribir si la terna cambió. Riesgo residual: dos escrituras sin evento en el mismo milisegundo con el mismo estado. No hay ruta que las produzca hoy. Si aparece, se agrega un campo `rev` entero (cambio de `types.ts` y de reglas).
- **C4. `certifiedAt` lo pone el servidor.** Hoy `applyChange` hace `certifiedAt = now()`. En Firestore el evento lleva `serverTimestamp()`, y las reglas exigen `certifiedAt == request.time`. El adaptador ignora cualquier `certifiedAt` que reciba y, después de escribir, lo lee de vuelta. El valor que `applyChange` devuelve a la pantalla es provisional. La pantalla recibe el real por la suscripción.
- **C5. Solo se escribe lo que cambia.** `next` completo no se manda tal cual. El adaptador calcula el diff contra `snapshot` y envía solo esos campos con rutas con punto (`participants.client.confirmedAt`). Las reglas de `joinOk` y `entryOnly` miran el diff, y un reemplazo completo las rompe.
- **C6. Rutas.** `getStage(id)` y `putStage` hoy se llaman solo con el id. El adaptador necesita el `agreementId`. `Stage` ya lo trae, así que `putStage` no cambia. `getStage` pasa a `getStage(agreementId, id)`. Es el único cambio de parámetros.
- **C7. Fechas.** En el almacén, `certifiedAt` y los tiempos de confirmación son `Timestamp`. En el dominio siguen siendo `number` en milisegundos. El adaptador convierte en un solo sitio, al leer, antes de Zod.

## 3. Estructura

```
src/features/store/
  types.ts        interfaz `Store`: lo de la sección 2 con las firmas de 2.6
  memory.ts       implementación actual, con envoltura async
  firestore.ts    implementación nueva
  index.ts        elige una: VITE_STORE = memory | firestore (por defecto memory)
src/lib/firebase.ts   ya existe. Inicializa app, auth y Firestore. El adaptador no inicializa nada.
```

- Solo `src/lib` y `src/features/store/firestore.ts` importan `firebase/*`. Ninguna pantalla lo hace (`architecture.md`).
- `firestore.ts` recibe `db` y `auth` por parámetro (`createFirestoreStore({ db, auth })`). Así las pruebas inyectan emuladores.
- Todo documento que entra pasa por `agreementSchema`, `stageSchema` o el esquema de evento. Un documento que no valida se trata como inexistente y se registra un error sin contenido (`security-privacy.md`).
- Los módulos de Rogger importan `@/features/store` (el `index.ts`) y no `memory`. Cambia una línea por archivo.

## 4. Datos en Firestore

```
agreements/{agreementId}
agreements/{agreementId}/events/{eventHash}     id = hash del evento
agreements/{agreementId}/stages/{stageId}
invites/{tokenHash}                             id = SHA-256 del token
users/{uid}   users/{uid}/consents/{id}   users/{uid}/credentials/{id}
```

El acuerdo usa el modelo de `feat/data-model-and-security`: `participants.{provider,client}`, `participantUids`, `inviteHash`, `consentId`, `chainHead`. Si D-1 se decide distinto, esta sección cambia.

## 5. Transacciones sobre `chainHead`

### 5.1 Por qué hace falta

Dos celulares escriben a la vez: uno entrega una etapa y el otro agrega una nota. Cada uno construye su evento con `prevHash = chainHead` que vio. Sin protección, ambos eventos apuntan al mismo anterior y la cadena se bifurca.

Hay dos defensas y se necesitan las dos:

1. **Reglas (la que cuenta).** Un evento solo se crea si `prevHash == chainHead` actual, `seq` sigue al del anterior, y `chainHead` se mueve a ese evento en el mismo lote. Ya está en el árbol de trabajo de reglas (`events` y `chainOk`). Un cliente que se salta la transacción recibe `permission-denied`.
2. **Transacción en el cliente (la cómoda).** Lee el estado, decide, calcula el hash y escribe. Si algo cambió, repite sin que la persona note un error.

### 5.2 `commitChange(snapshot, next, event)`

```
runTransaction(db, async tx => {
  cur = await tx.get(agreements/{id})
  si no existe, o (status, chainHead, updatedAt) de cur != los de snapshot:
      devolver false                      // no se escribe nada
  tx.set(events/{event.hash}, { ...event, certifiedAt: serverTimestamp() })
  tx.update(agreements/{id}, diff(snapshot, next) + { chainHead: event.hash })
  devolver true
})
```

- Devolver `false` dentro de la transacción confirma una transacción sin escrituras. El llamador (`applyChange`) lee de nuevo, decide otra vez con el estado nuevo y reintenta, hasta `MAX_ATTEMPTS`. Es el mismo bucle de hoy.
- Si Firestore detecta contención (otro documento leído cambió antes de confirmar), reejecuta la función él solo, hasta 5 veces. Ese reintento es invisible para `applyChange`.
- El hash del evento se calcula antes de la transacción, como hoy en `applyChange` (`linkEvent`). La transacción no espera nada asíncrono dentro, para no alargarla.
- `commitEvent(event, expectedHead)` es lo mismo con la condición `cur.chainHead === expectedHead` y sin diff de campos.
- `commitStageChange` lee acuerdo y etapa y compara las ternas de ambos.
- `commitNewAgreement` no necesita transacción: crea documentos nuevos con `writeBatch`. El id es un UUID aleatorio, así que no se contempla una colisión.

### 5.3 Lo que no cubre

- **Sin conexión no hay transacción.** La escritura falla con `unavailable`. El adaptador lanza un error propio (`OfflineError`) que la pantalla muestra como "No se guardó. Revisa tu conexión." (texto final en `i18n`). No se encola, porque un lote encolado cuyo `prevHash` quedó viejo lo rechazan las reglas al reconectar, y reconstruirlo exige releer y volver a decidir. Eso es la cola offline real (D8, `QueuedOfflineError` en `api`) y queda para después.
- **`updatedAt` y `declaredAt` son del dispositivo.** Las reglas piden `updatedAt` entero y no lo certifican. Solo `certifiedAt` y los tiempos de confirmación vienen del servidor.

## 6. Suscripciones y cuota

CON-10 pide `onSnapshot` solo sobre el documento del acuerdo abierto. Se cumple así:

| Pantalla | Escucha | Lecturas |
|---|---|---|
| Home | 1 consulta `participantUids array-contains uid` | 1 por documento al abrir, 1 por cada documento que cambia |
| AgreementLive | `onSnapshot` del documento del acuerdo | 1 al abrir, 1 por cambio |
| AgreementLive, eventos | `getDocs` de eventos con `seq` mayor al último conocido, cuando cambia `chainHead` | 1 por evento nuevo |
| AgreementLive, etapas | `getDocs` de etapas cuando llega un evento `stage_*` o `disputed` | número de etapas (3 a 6) |

Las reglas también leen. Cada `get`, `exists`, `getAfter` dentro de una regla cuenta como lectura, una vez por documento y por solicitud. Crear un evento cuesta entre 2 y 4 lecturas de reglas.

Estimación para un acuerdo completo, de la creación a la última etapa, con ambos celulares abiertos: entre 100 y 150 lecturas y unas 30 escrituras. El plan Spark da 50.000 lecturas y 20.000 escrituras al día, o sea unos 300 acuerdos completos al día. **Es una estimación hecha a mano. No está medida.** CON-10.4 pide medirla con el emulador antes de afirmarla.

## 7. Invitación: D2 opción B

Sin Cloud Functions. La contraparte entra con sesión anónima y el token decide si puede entrar.

### 7.1 Creador: `createInvite(agreementId)`

1. Genera 32 bytes con `crypto.getRandomValues` (256 bits, por encima de los 128 que pide el requisito) y los codifica en base64url. Ese es el token.
2. Calcula `tokenHash = SHA-256(token)` en hexadecimal, con la función que ya usa `contentHash`.
3. Una transacción escribe, en este orden lógico:
   - `invites/{tokenHash}` con `{ agreementId, role: <rol de la otra parte>, expiresAt, usedAt: null, usedBy: null, createdBy, createdAt: serverTimestamp() }`
   - el evento `invite_sent`
   - el acuerdo: `status: 'invited'`, `inviteHash: tokenHash`, `chainHead`
4. El enlace es `https://<dominio>/c/#<token>`. **El token va en el fragmento (`#`), no en la ruta ni en la consulta.** El fragmento no llega al servidor de Hosting ni a los registros, y no sale en el `Referer`. Se complementa con `Referrer-Policy: no-referrer` (SEG-10).
5. El token se muestra una sola vez. La base solo guarda el hash, así que no se puede volver a mostrar. Si el creador pierde el enlace, hay que emitir otro. Eso depende de D6.
6. `expiresAt` = hora del dispositivo + 71 h. La regla exige `expiresAt <= request.time + 72 h`. Con 71 h, un reloj adelantado hasta una hora no hace fallar la escritura. Si falla por reloj, el error se muestra como "Revisa la hora de tu celular".

### 7.2 Contraparte

| Paso | Qué hace el cliente | Qué permiten las reglas |
|---|---|---|
| 1. Abrir el enlace | Lee el token del fragmento. `signInAnonymously` si no hay sesión. Calcula el hash. `getDoc(invites/{hash})` | `get` si no está usado y no venció, o si `usedBy` es esta misma sesión. Si venció o no existe, `permission-denied`. La pantalla no distingue los dos casos: "Este enlace ya no sirve." |
| 2. Pantalla previa | Solo texto fijo: "Alguien te envió un acuerdo para que lo confirmes." Sin datos del acuerdo. | La invitación no contiene nombres, montos ni teléfono. |
| 3. Tocar "Ver el acuerdo" | Un lote: `invites/{hash}` pasa a `usedAt`, `usedBy`; el acuerdo recibe `participantUids` (`arrayUnion`), `participants.<rol>.uid`, `participants.<rol>.displayName`, `updatedAt` | `joinOk`: sesión no participante, estado `invited`, hueco libre, invitación vigente y sin usar, solo esos campos cambian, el `usedBy` es este `uid` |
| 4. Leer | `onSnapshot` del acuerdo. Texto y `SpeakButton` | Ahora es participante y puede leer |
| 5a. "Sí, estoy de acuerdo" | Transacción de 5.2: `invited -> active`, `confirmedAt = serverTimestamp()`, `proofLevel: 'confirmed'`, evento `counterpart_confirmed` | `confirmOk`: solo la contraparte, invitación aún vigente, `confirmedAt == request.time` |
| 5b. "No quiero confirmar" | Transacción: `invited -> declined`, evento `counterpart_declined`, sin motivo | `declineOk`: no fija `confirmedAt`. Es evidencia. |

Dos toques después de abrir el enlace: "Ver el acuerdo" y "Sí, estoy de acuerdo". Cumple CON-6.3.

**Decisión de diseño: el token se gasta al tocar "Ver el acuerdo", no al abrir el enlace.** La contraparte no puede leer el acuerdo hasta ser participante, y no debe confirmar sin haberlo leído. Por eso el ingreso va antes de la confirmación. La vista previa de WhatsApp no ejecuta JavaScript, así que no gasta el token. Consecuencia: si alguien toca "Ver el acuerdo" y cierra, el token ya está usado. Puede volver con el mismo navegador (la sesión anónima lo reconoce por `usedBy`), pero no desde otro. Hay que decirlo en pantalla y es parte de D-4.

**Vencimiento sin servidor.** Nadie ejecuta `invited -> expired` automáticamente: no hay Cloud Functions. Solo el creador puede hacerlo (`moveActorOk`), y lo hace su cliente al abrir el acuerdo y ver que `expiresAt` pasó. Mientras tanto, la contraparte ya no puede confirmar, porque `confirmOk` exige invitación vigente. El estado visible del acuerdo puede ir atrasado hasta que el creador abra la aplicación.

**Sesión anónima perdida.** Si la contraparte borra los datos del navegador después de unirse, pierde su `uid` y no puede volver a ese acuerdo. Es la pregunta P3 de `constancia-y-huella`. No se resuelve aquí.

### 7.3 Casos de daño (`product-rules.md`)

- **Coerción.** "No quiero confirmar" está en la misma pantalla que la confirmación y no pide motivo (CON-6.4, 6.5). El diseño no oculta esa salida.
- **Uso como arma.** Antes de unirse, el visitante lee solo el documento de la invitación, que no tiene datos personales. Tras unirse, ve el acuerdo, que no contiene ningún teléfono: hoy `create` guarda `phoneHash: null` en ambas entradas y nunca se guarda un teléfono en claro. Las reglas no tienen `list` sobre `invites` ni sobre `agreements` para quien no es participante.
- **Expectativa inflada.** El aviso de que la constancia no es un contrato notarial y el nivel de prueba aparecen antes del botón de confirmar (CON-12.3). Es trabajo de pantalla y no cambia con este diseño.

## 8. Reglas de rol y sus pruebas

### 8.1 Ya cubierto en el árbol de trabajo (sin commit, no verificado por mí)

- Solo el proveedor mueve una etapa a estados que no son `paid` ni `disputed`. Solo el cliente la lleva a `paid`. Cualquiera de los dos puede llevarla a `disputed` (`stageActorOk`).
- Las etapas solo cambian mientras el acuerdo está `active` o `disputed`.
- Solo cambian `status` y `simulatedPaymentRef`. Una referencia debe empezar por `SIM-`.
- Las etapas las crea solo el creador y solo antes de firmar.
- Solo la contraparte pasa `invited -> active/declined`. Solo el creador firma, invita, expira.
- Los eventos son de solo creación, con `id == hash`.

### 8.2 Brechas encontradas al leerlas

- **G1. Una etapa se puede cambiar sin dejar evento.** La regla de `update` de etapas no pide que, en el mismo lote, el acuerdo mueva `chainHead` a un evento `stage_delivered`, `stage_paid` o `disputed`. `commitStageChange` en memoria siempre los une, pero un cliente modificado podría cambiar la etapa y no dejar rastro. Cambio propuesto: exigir `getAfter(acuerdo).chainHead != parent().chainHead` y que el evento de esa cabeza tenga el `kind` que corresponde al nuevo estado.
- **G2. No se puede reemplazar un plan.** `stages` tiene `allow delete: if false`, y `replaceStages` borra las etapas anteriores. Cambio propuesto: permitir `delete` al creador mientras el acuerdo esté en `draft`, `consented`, `recorded` o `in_review`, los mismos estados en que hoy permite crear.
- **G3. No se puede reemitir una invitación vigente.** Solo hay `signed -> invited` y `expired -> invited`. No hay `invited -> invited`. Es D6. No se cambia nada hasta que se decida.
- **G4. La suma de etapas no se puede exigir en reglas.** Las reglas no suman listas. El encabezado ya lo declara. Se mantiene la validación del cliente (`validateStagePlan`). Es una limitación declarada, no una brecha a cerrar.
- **G5. El `role` de la invitación y la etapa.** `stageActorOk` usa `roleOf(parent(), uid())`. Eso funciona porque `participants` es un mapa por rol (H2). Con la lista de `integracion` hay que reescribirla.

### 8.3 Pruebas que cada cambio necesita (en el mismo PR, `security-privacy.md`)

En `tests/rules/stages.test.ts`:
- el cliente no entrega; el proveedor no aprueba ni paga; ambos pueden disputar;
- una etapa no cambia si el acuerdo no está `active`/`disputed`;
- G1: cambiar una etapa sin mover `chainHead` se niega; moverlo a un evento de otro `kind` se niega;
- G2: el creador reemplaza el plan antes de firmar; después de firmar se niega; la contraparte nunca borra;
- `paid` sin `SIM-` se niega.

En `tests/rules/invites.test.ts`:
- `get` por hash exacto sí; `list` no; usado por otra sesión no; vencido no;
- unirse con invitación usada, vencida, de otro acuerdo o con el rol ocupado se niega;
- unirse y consumir son un solo lote: una mitad sola se niega;
- el creador no consume su propia invitación;
- `confirmOk` con la invitación vencida se niega.

En `tests/unit/rules-parity.test.ts`: la tabla de transiciones se sigue comparando en ambos sentidos.

## 9. Pruebas del adaptador

- **Una sola batería de contrato** en `tests/contract/store.contract.ts`, que recibe una fábrica de `Store`. Corre contra `memory` en `npm test` y contra `firestore` con los emuladores en un `vitest.adapter.config.ts` nuevo. Es lo que da sentido a "mismo contrato": si una prueba pasa en uno y falla en el otro, el contrato mintió.
- Casos que la batería debe incluir: escritura concurrente (dos `commitChange` sobre el mismo `snapshot`, uno devuelve `false`), cadena sin bifurcación tras 20 escrituras alternadas desde dos usuarios, `commitNewAgreement` todo o nada, `onEventsChange` tras un evento remoto, lectura de un acuerdo ajeno (`undefined`).
- Hace falta Java 21 y los emuladores de Auth y Firestore. Pregunta abierta: `@firebase/rules-unit-testing` v4 devuelve un `Firestore` que puede ser de la API compat. Si lo es, el adaptador no corre sobre él y las pruebas del adaptador usan el emulador real con el SDK de la app. Se confirma al implementar.
- La prueba de dos celulares reales (Safari en iOS incluido, `architecture.md`) no se puede automatizar. Queda como prueba manual y se declara "no verificado" hasta hacerla.

## 10. Orden de trabajo propuesto

1. Reglas: G1 y G2 con sus pruebas. Confirmar que lo del árbol de trabajo corre en el emulador.
2. Decidir H2 (D-1) y alinear `types.ts`, `schemas.ts` y `agreements/index.ts`.
3. `Store` en `types.ts`; envoltura async sobre `memory.ts`; pasar los módulos de Rogger a `await`. Todos los tests siguen en verde.
4. `firestore.ts` con la batería de contrato.
5. Invitaciones (`createInvite`, `loadInvite`, `confirmFromLink`, `declineFromLink`) sobre el adaptador.
6. Prueba manual con dos celulares.

## 11. Decisiones que necesito

- **D-1.** ¿Quién migra `agreements/index.ts` y sus tests al modelo `participants` por rol, y cuándo? Mientras no se fusione `feat/data-model-and-security`, `integracion` sigue con la lista.
- **D-2.** ¿Rogger acepta el cambio mecánico a `await` en `agreements`, `stages` y `timeline`? Son archivos suyos.
- **D-3.** Sin conexión, ¿las escrituras que mueven la cadena fallan con un mensaje claro en esta fase? Es lo que supone el diseño.
- **D-4.** ¿Se acepta que el token se gaste al tocar "Ver el acuerdo"? La alternativa es mostrar el acuerdo antes de unirse, y eso exige que la invitación lleve datos del acuerdo, lo que abre un riesgo de filtrar esos datos a quien tenga el enlace.
- **D-5.** D6 (reemisión de invitación) y D3 (cómo entra el creador). Hasta decidir D3, el creador entra con sesión anónima como la contraparte, y perder la sesión es perder la cuenta.
- **D-6.** D9, la región de Firestore. Cambiarla después no es posible sin migrar.

## 12. No verificado

- Que las reglas del árbol de trabajo de `feat/data-model-and-security` pasen en el emulador. Las leí, no las ejecuté.
- Que la fusión de esa rama rompa los tests de `agreements` (H2). Es lo que se deduce de los esquemas.
- La estimación de cuota de la sección 6.
- El comportamiento de `runTransaction` y del lote con `getAfter` en reglas contra el emulador.
- Cualquier cosa en un celular real.
