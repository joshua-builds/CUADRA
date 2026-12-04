# Spec data-model-and-security: diseño

Requisitos: `requirements.md`. Invitaciones: `design-invites.md`.

## Principio

Las reglas son la frontera de seguridad. El cliente solo da buenos mensajes de error. Por eso hay una sola tabla de estados escrita dos veces (TypeScript y reglas) y una prueba que las compara en los dos sentidos.

## Modelo de datos

```
users/{uid}
  credentials/{credentialId}     clave pública, nunca biometría
  consents/{consentId}           versión del aviso, hora, heard: true

agreements/{agreementId}
  stages/{stageId}
  events/{eventHash}             el id es el sello del evento

invites/{sha256(token)}
```

### agreements/{id}

| Campo | Tipo | Quién lo fija |
|---|---|---|
| `status` | uno de 12 estados | según la tabla y el actor |
| `terms` | mapa de 6 campos | el creador, hasta firmar |
| `participants` | `{ provider, client }` | creador al crear; contraparte al entrar |
| `participantUids` | lista de 1 o 2 `uid` | creador al crear; la unión de la contraparte |
| `contentHash` | SHA-256 de los términos | el creador, hasta firmar |
| `chainHead` | sello del último evento o nulo | solo con un evento en el mismo lote |
| `declaredAt` | ms, reloj del dispositivo | al crear, no confiable |
| `certifiedAt` | `Timestamp` del servidor | al crear, nunca cambia |
| `createdBy` | `uid` | al crear |
| `updatedAt` | ms | cualquiera que escriba |
| `consentId` | id del consentimiento o nulo | al pasar a `consented` |
| `inviteHash` | id de la invitación vigente o nulo | al pasar a `invited` |

`participants` es un mapa por rol y no una lista. La contraparte entra sin poder leer el acuerdo, y solo una actualización por campo (`participants.client.uid`) funciona sin leerlo antes. Una lista obligaría a reescribir las dos entradas.

### Entrada de participante

`uid` (o nulo), `role`, `displayName`, `phoneHash` (nulo, o un HMAC; nunca un teléfono), `proofLevel`, `confirmedAt` (`Timestamp` del servidor o nulo).

### Tiempos

Tres relojes distintos, nunca mezclados:

- `declaredAt`: del dispositivo. No se confía para nada.
- `certifiedAt`, `confirmedAt`, `acceptedAt`, `createdAt`, `usedAt` de eventos e invitaciones: siempre `request.time`.
- `expiresAt` de la invitación: la fija el creador, pero las reglas la acotan a 72 horas desde `request.time`.

## Quién puede mover cada estado

```
draft ──► consented ──► recorded ──► in_review ──► signed ──► invited ──► active ──► completed
  │           │             │            │ ▲           │          │  │        │          │
  │           │             │            ▼ │           │          │  └► declined         ▼
  └───────────┴─────────────┴──────► cancelled ◄───────┴──────────┘                  disputed
                                                                  └► expired ──► invited
```

| Movimiento | Actor | Evidencia exigida en el mismo lote |
|---|---|---|
| `draft` a `consented` | creador | consentimiento propio existente, evento `consent_given` |
| `recorded`, `in_review` | creador | ninguna |
| `in_review` a `signed` | creador | monto y fecha definidos, `confirmedAt` del servidor, evento `signed` |
| `signed` o `expired` a `invited` | creador | invitación nueva creada, evento `invite_sent` |
| `invited` a `expired` | creador | la invitación venció |
| `invited` a `active` | **solo la contraparte** | `confirmedAt` del servidor, evento `counterpart_confirmed`, invitación vigente |
| `invited` a `declined` | **solo la contraparte** | evento `counterpart_declined` |
| `active`, `completed`, `disputed` entre sí | cualquiera de las dos | ninguna |
| cualquiera a `cancelled` | creador | ninguna |

Estados finales: `declined`, `cancelled`.

## Estructura de las reglas

`firestore.rules` se lee de arriba abajo así:

1. **Ayudantes generales.** `signedIn`, `uid`, `incoming`, `existing`, `unchanged`, `isParticipant`, `isCreator`, `isCounterpart`, `roleOf`, `otherRole`.
2. **Tablas espejo.** `allowedNext`, `allowedNextStage`, `termsFrozen`, `isTerminal`. Una por línea, porque la prueba de paridad las lee.
3. **`users`**, con `credentials` y `consents`.
4. **`agreements`**, con `stages` y `events`.
5. **`invites`.**
6. **Denegar por defecto.**

### Dos formas de validar el acuerdo

- `validShape` valida el documento completo y se usa al crear.
- `validUpdateShape` valida solo lo que cambió. El documento guardado ya pasó `validShape`.

Esto no es solo por velocidad. Firestore limita las reglas a 1000 evaluaciones de expresión por solicitud, y la primera versión, que repetía `validShape` en cada actualización, superaba el límite: las actualizaciones simples fallaban con "maximum of 1000 expressions". Se resolvió validando solo lo que cambia, reemplazando comparaciones campo por campo con una sola comparación de diferencia (`diff().affectedKeys()`) y usando `let` para no repetir lecturas.

### Orden de las ramas de `update`

`partyUpdateOk() || joinOk()`. Un participante resuelve en la primera rama sin leer la invitación. Un visitante falla rápido en `isParticipant` y pasa a `joinOk`.

### Cadena de eventos

- Un evento solo se crea. Su id es su sello.
- Para crearlo hay que mover `chainHead` del acuerdo en el mismo lote. La regla del evento mira el acuerdo con `getAfter`.
- La regla del acuerdo mira el evento con `existsAfter` y `getAfter`, y comprueba que su `prevHash` es el `chainHead` anterior y su `kind` es el que corresponde.
- Así no se puede falsificar un lado solo.
- `seq` es el del evento anterior más uno, que se lee con `get`.

### Límite de lecturas

Cada solicitud puede acceder a pocos documentos. El caso más caro, la confirmación de la contraparte, toca: el acuerdo, la invitación y el evento nuevo, más el evento previo para `seq`. Está lejos del tope. El emulador lo confirma porque las pruebas pasan.

## Storage

`mayCapture` lee el estado del acuerdo con `firestore.get`. Solo el creador sube y solo en `consented`, `recorded` o `in_review`. Cada subida exige `resource == null`: el archivo no debe existir, así que un segundo envío a la misma ruta falla aunque un cliente lo etiquete como creación.

## Cliente

`src/features/confirmation/invites.ts` hace lo que las reglas permiten, con el `Firestore` y el `uid` como parámetros. Así corre contra el emulador en `tests/rules/invites-client.test.ts` y se comprueba contra las reglas reales. `index.ts` lo envuelve y carga `lib/firebase` bajo demanda.

## Alternativas descartadas

| Alternativa | Por qué no |
|---|---|
| `participants` como lista | No se puede actualizar por campo sin leer el acuerdo, y la contraparte no puede leerlo antes de entrar |
| Copiar el resumen dentro de la invitación para confirmar de una vez | Duplica datos del acuerdo en un documento que se lee con solo conocer el enlace |
| Sumar las etapas en las reglas | Las reglas no recorren listas. Se declara la limitación |
| Servidor con Cloud Functions | Es la opción A de D2. Requiere plan Blaze. Es la respuesta de producción |
| Un campo `eventCount` en el acuerdo para `seq` | Obliga a otra escritura. Se prefiere leer el evento anterior |

## Riesgos

| Riesgo | Efecto | Tratamiento |
|---|---|---|
| Quien tenga el enlace primero se vuelve la contraparte | Un tercero podría confirmar | Es inherente a un enlace sin cuenta. El documento declara que prueba la apertura del enlace, no quién lo abrió |
| Una sesión anónima se pierde al borrar datos del navegador | Se pierde el lugar en el acuerdo | Declarado en README y "Acerca de". D3 sigue diferida |
| Las reglas no verifican la firma WebAuthn | `signed` es una afirmación del cliente | Declarado. D2 opción A en producción |
| Un `expiresAt` demasiado cercano al tope | Un reloj adelantado hace rechazar la invitación | El cliente usa 71 horas |
| Las reglas se vuelven demasiado caras | Fallan las actualizaciones | Las pruebas positivas cubren cada camino |
