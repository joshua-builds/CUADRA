# 05. Riesgos

Ordenados por gravedad, no por probabilidad. El primero es el que decide si el proyecto
existe.

## 1. Fricción social, y el problema de selección

**El riesgo.** El acuerdo necesita a las dos partes en el momento. Pedirle a alguien que
se identifique y confirme comunica desconfianza, y en una economía que corre sobre la
palabra eso puede matar el trato antes de empezar.

Peor que eso: **quien se niega es justamente quien se beneficia de la ambigüedad**. La
app se usaría donde menos se necesita, entre partes honestas, y se rechazaría donde más
falta hace. Es el problema clásico de las tecnologías de confianza.

**Mitigaciones.**
- Fricción asimétrica: una parte hace el trabajo, la otra da un toque. Ver
  [02](02-alcance-mvp.md).
- Encuadre de comprobante, no de contrato. "Constancia" o "cotización", no "firma".
- Beneficio visible para ambos lados, no solo para quien lo propone.
- Que la negativa a confirmar sea en sí misma información útil para el otro.
- Respaldo institucional (gremio, asociación de mercado, ferretería) que vuelva normal el
  pedirlo, en lugar de que parezca una desconfianza personal.

**Cómo lo medimos.** Tasa de confirmación de la contraparte. Es la métrica única del
MVP.

## 2. Riesgo de la base de datos y seguridad física de los usuarios

**El riesgo.** Acumular DNI, cara, ubicación y montos de dinero de trabajadores
informales construye un blanco muy atractivo. Con los niveles de extorsión que hay en
Perú, una filtración de "quién gana cuánto y dónde trabaja" no es un problema de
cumplimiento normativo, es un problema de **seguridad física** para los usuarios.

**Mitigaciones.**
- Minimización agresiva por diseño: no guardar lo que no hace falta.
- Nada de biometría almacenada, gracias a WebAuthn.
- Ubicación precisa solo si el usuario la adjunta a propósito a una constancia.
- Cifrado en reposo y separación entre datos de identidad y datos de acuerdos.
- Montos agregados nunca expuestos en perfiles públicos.
- Pensar la exposición desde el inicio y no "después del lanzamiento", porque el daño es
  irreversible.

## 3. Coerción, y la app usada como arma

**El riesgo.** El prestamista informal puede hacer que alguien confirme un acuerdo bajo
presión, y el registro se verá perfectamente voluntario. Un contratante puede usar los
datos del cliente para hostigarlo. Un documento diseñado para proteger al débil puede
terminar formalizando el abuso.

**Mitigaciones a explorar.**
- Ventana de observación o posibilidad de marcar un acuerdo como disputado, sin borrarlo.
- Que la constancia registre consentimiento sin exponer datos personales de más a la
  contraparte.
- Detección de patrones abusivos, por ejemplo una misma persona generando decenas de
  acuerdos de préstamo con tasas desproporcionadas.
- Límites de visibilidad: quien confirma no debería recibir el DNI completo del otro.

Es un riesgo que no se elimina, se administra. Conviene decidir una postura explícita
antes de lanzar.

## 4. Nadie quiere pagar

**El riesgo.** El trabajador informal tiene baja disposición a pagar por software.
Cobrarle S/ 2 por constancia probablemente no funciona.

**Candidatos de monetización.**
- El lado con más en juego: el cliente de una obra de S/ 20,000 sí pagaría por
  protección.
- B2B: ferreterías, proveedores de materiales, gremios, asociaciones de mercados, que
  pagan por llegar a prestadores verificados.
- Nivel premium de "certificación reforzada" para montos altos, que es donde el valor es
  obvio.
- Prestamistas y aseguradoras que compren data verificada, mucho más adelante y con
  consentimiento explícito.

Ninguno está validado. Es una decisión abierta, ver [06](06-decisiones-abiertas.md).

## 5. Fraude

- **Colusión:** dos personas fabrican un acuerdo falso para crear una deuda contra un
  tercero, inflar un historial o lavar dinero.
- **Ataques de presentación y deepfakes** contra la prueba de vida, cada vez más baratos.
  Es una razón para no apoyar toda la credibilidad en el reconocimiento facial.
- **Identidades sintéticas** al registrarse, mientras no haya validación contra RENIEC.
- **Antedatado** aprovechando el modo offline. Mitigado por el sello de tiempo doble
  descrito en [03](03-arquitectura-y-biometria.md).

## 6. Expectativas legales infladas

**El riesgo.** Que el usuario crea que tiene un contrato ejecutable y descubra que no lo
tiene justo cuando más lo necesita. Eso destruye la confianza de golpe y expone a la
empresa.

**Mitigación.** Que el propio documento diga en lenguaje simple qué es y qué no es, y
que el marketing nunca diga "contrato legal" ni "firma legal". Ver
[04](04-marco-legal-peru.md).

## 7. Riesgos técnicos y de producto

- **Peso y consumo de datos** en planes prepago. Mitigación: presupuesto explícito por
  constancia, compresión en el dispositivo, nada de video obligatorio.
- **Límites de PWA en iOS**, que pueden romper el modo offline. Verificar temprano.
- **Dictado por voz impreciso** con jerga de oficio y montos. Siempre corrección manual
  antes de confirmar.
- **Pérdida de la passkey** igual a pérdida de la cuenta y del historial. El mecanismo
  de recuperación es el eslabón más débil y necesita diseño propio.
- **Alfabetización.** Si el usuario no lee la pantalla, el consentimiento no es
  informado y la constancia es débil. De ahí el resumen en audio.

## 8. Riesgo de mercado

El competidor real es gratis y ya está instalado: WhatsApp y Yape. Si Cuadra no es
claramente mejor que una captura de pantalla, el hábito no cambia. Ver
[01](01-problema-y-usuarios.md).
