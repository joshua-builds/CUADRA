# Diseño de invitaciones: D2 opción B

Estado: implementado y probado contra el emulador. Escrito a partir de la nota de diseño de `edicion-por-acuerdo-mutuo` (EDI-14). **Lo escribió el equipo de ingeniería, no el arquitecto: necesita su revisión.**

## Problema

La contraparte no tiene cuenta. Debe poder confirmar con un toque desde un enlace, y las reglas no pueden verificar nada en un servidor porque la demostración no tiene uno (D2). Hay que convertir a un visitante anónimo en participante del acuerdo, una sola vez, sin que otro pueda hacerlo antes ni después.

## Idea

1. El enlace lleva un **token** aleatorio de 128 bits.
2. La invitación se guarda con id `SHA-256(token)`. La base de datos nunca contiene un enlace utilizable. Las reglas de Firestore no tienen función de hash, así que el dispositivo calcula el hash y el servidor solo compara ids.
3. Al abrir el enlace, la sesión anónima del visitante **consume la invitación y se agrega al acuerdo en el mismo lote**. Las reglas comprueban las dos mitades entre sí con `getAfter`.
4. Ya como participante, el visitante lee el resumen y confirma con un toque, o toca "No quiero confirmar".

## Secuencia

```
Creador                        Firestore (reglas)                 Visitante anónimo
   │                                                                   │
   │ lote 1                                                            │
   │  set invites/H(token)  ──►  valida: creador, ≤72 h, rol opuesto   │
   │  update agreement      ──►  signed→invited, inviteHash = H(token) │
   │  set event invite_sent ──►  prevHash = chainHead, kind correcto   │
   │                                                                   │
   │ comparte  .../c/<token>  ─────────────────────────────────────►   │
   │                                                                   │ signInAnonymously
   │                                                                   │ get invites/H(token)   ✓ solo por id exacto
   │                                                                   │ lote 2
   │                          ◄── update invites/H: usedAt, usedBy     │
   │                          ◄── update agreement: arrayUnion(uid),   │
   │                              participants.client.uid, nombre      │
   │                              (no necesita leer el acuerdo)        │
   │                                                                   │ get agreement          ✓ ahora es participante
   │                                                                   │ lote 3 (un toque)
   │                          ◄── update agreement: active, confirmedAt│
   │                          ◄── set event counterpart_confirmed      │
```

## Qué comprueban las reglas

### Crear la invitación

- Id de 64 caracteres hexadecimales.
- Solo los campos `agreementId`, `role`, `expiresAt`, `usedAt`, `usedBy`, `createdBy`, `createdAt`. Ningún campo de token en claro.
- Quien escribe es el creador del acuerdo, y el acuerdo está `signed` o `expired`.
- `role` es el opuesto al del creador.
- `usedAt` y `usedBy` nulos. `createdAt` es la hora del servidor.
- `expiresAt` está en el futuro y a menos de 72 horas.
- En el mismo lote, el acuerdo queda `invited` con `inviteHash` igual al id.

### Leer la invitación

- Con sesión (la anónima basta). Sin sesión, no.
- Solo por id exacto. El listado está prohibido, así los tokens no se pueden enumerar.
- Solo mientras no se haya usado y no haya vencido, o si quien la lee es quien la usó.

### Consumir la invitación y entrar

La invitación:

- No usada y no vencida.
- Solo cambian `usedAt` (hora del servidor) y `usedBy` (el `uid` de quien escribe).
- Quien escribe no es el creador.
- El acuerdo apunta a esta invitación (`inviteHash`), y después del lote su `participantUids` incluye al visitante.

El acuerdo:

- Está `invited` y tiene un solo participante.
- La invitación es la vigente, pertenece a este acuerdo, no se usó y no venció.
- La entrada del rol de la invitación tiene `uid` nulo.
- Después del lote, la invitación dice `usedBy` igual al visitante y `usedAt` igual a la hora del servidor.
- Solo cambian `participantUids`, `participants` y `updatedAt`.
- `participantUids` es exactamente el anterior más el `uid` del visitante.
- Dentro de la entrada solo cambian `uid` (el del visitante) y `displayName`.
- La otra entrada no cambia.

### Confirmar o rechazar

- Solo la contraparte, nunca el creador.
- Confirmar: la entrada propia recibe `confirmedAt` del servidor y `proofLevel` `confirmed` o `signed`, el evento `counterpart_confirmed` va en el mismo lote, y la invitación sigue vigente.
- Rechazar: ninguna entrada cambia, el evento es `counterpart_declined`, y no se guarda motivo.

## Análisis de ataques

| Ataque | Defensa | Prueba |
|---|---|---|
| Un segundo visitante usa el mismo enlace | La invitación ya tiene `usedAt` | `refuses a second visitor with the same link` |
| El mismo visitante entra dos veces | Ídem | `refuses the same visitor joining twice` |
| Usar una invitación vencida | Doble control: invitación y acuerdo | `refuses joining with an expired invite` |
| Entrar sin consumir la invitación | `getAfter` exige `usedBy` igual al visitante | `refuses joining without consuming the invite` |
| Consumir la invitación sin entrar | `getAfter` exige el `uid` en `participantUids` | `refuses consuming the invite without joining` |
| Agregar a otra persona | `participantUids` es exactamente anterior más el `uid` del que escribe | `refuses adding a different uid...` |
| Cambiar los términos al entrar | Solo 3 campos pueden cambiar | tabla `refuses a join that also does...` |
| Usar el enlace de un acuerdo para entrar a otro | `getAfter` de la invitación de ese otro acuerdo no coincide | `refuses using an invite of one agreement to join another` |
| El creador usa su propio enlace | Ya es participante y la invitación exige otro `uid` | `refuses the creator using their own invite` |
| El creador confirma por la contraparte | Solo la contraparte pasa a `active` | `refuses the creator confirming for the counterpart` y `...by writing their own entry...` |
| Falsificar la hora de confirmación | Debe ser `request.time` | `refuses a client-supplied confirmation time` |
| Declarar una prueba más fuerte de la que corresponde | Solo `confirmed` o `signed` | `refuses a proof level of verified...` |
| Enumerar invitaciones | `list` negado, `get` solo por id exacto | `refuses listing invites...` |
| Leer un acuerdo ajeno | Solo participantes | `refuses a stranger` |
| Confirmar después de vencida la invitación | La regla mira `expiresAt` | `refuses confirming after the invite window closed` |
| Reutilizar el id de una invitación vieja al reemitir | `!exists` en la creación y `inviteHash` distinto | `refuses re-using the old invite id` |
| Guardar el token en claro | Lista cerrada de campos | `refuses a field that stores the plain token` |

Comprobación adicional: se debilitó una regla a la vez (diez veces) y se confirmó que alguna prueba fallaba. Las que sobrevivieron lo hicieron porque otra capa de defensa ya las cubría (por ejemplo, el vencimiento se comprueba en la invitación y en el acuerdo).

## Lo que este diseño no resuelve

- **Quién abre el enlace primero.** Un enlace sin cuenta prueba que se abrió, no quién lo abrió. Es la fuerza de prueba `confirmed` de `docs/03`.
- **Verificar la huella.** Las reglas no pueden. `signed` es una afirmación del cliente en la demostración.
- **Perder la sesión.** Si se borran los datos del navegador, se pierde el lugar en el acuerdo. Un enlace ya usado no vuelve a servir. D3 sigue diferida.
- **La cuota de lecturas.** No se midió en un proyecto real.
- **IP.** `docs/03` menciona guardar la IP en este nivel. La demostración no tiene servidor que la vea y no se guarda.

## Camino a producción (D2 opción A)

El diseño separa lo que hace el cliente de lo que comprueban las reglas, así una función de servidor puede ocupar el lugar del cliente: la función consume la invitación, agrega al participante y verifica la firma, y las reglas dejan de aceptar escrituras de cliente sobre esos campos.
