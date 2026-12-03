# 04. Marco legal (Perú)

> Resumen técnico para orientar decisiones de producto. **Necesita revisión de un
> abogado peruano** antes de convertirse en términos de servicio o en promesas al
> usuario. Las normas citadas deben verificarse en su versión vigente.

## 1. El acuerdo verbal ya es válido

El Código Civil peruano establece que los contratos se perfeccionan por el
consentimiento de las partes, salvo aquellos a los que la ley exige una forma
determinada bajo sanción de nulidad (art. 1352). Los contratos obligan a lo expresado en
ellos (art. 1361).

Consecuencia para Cuadra: **no estamos creando la obligación, estamos creando la
prueba**. Eso simplifica el producto y evita prometer algo que no somos.

## 2. Valor probatorio de un registro electrónico

El Código Procesal Civil admite medios probatorios típicos y atípicos (arts. 192 y 193),
y su definición de documento es deliberadamente amplia: incluye impresos, fotografías,
reproducciones de audio o video, soportes informáticos y "la telemática en general"
(art. 234).

Es decir, una constancia de Cuadra con fotos, audio y sello de tiempo entra como medio
probatorio. Su peso lo valora el juez, y depende de qué tan difícil sea de falsificar y
de qué tan claro sea el consentimiento de ambas partes. De ahí la importancia de los
niveles de prueba y del sello de tiempo descritos en
[03](03-arquitectura-y-biometria.md).

## 3. Lo que Cuadra no es

**No es firma digital con equivalencia a firma manuscrita.** Esa equivalencia la regula
la Ley 27269 (Ley de Firmas y Certificados Digitales) y su reglamento (D.S.
052-2008-PCM), y exige un certificado emitido por una entidad de certificación
acreditada dentro de la Infraestructura Oficial de Firma Electrónica (IOFE), cuya
autoridad administrativa competente es Indecopi.

Una passkey del teléfono no cumple ese requisito. Es una firma electrónica simple con
buen soporte técnico, no una firma digital acreditada.

**No tiene mérito ejecutivo.** Con una constancia de Cuadra no se va directo a un
embargo. Hay que ir por un proceso ordinario, o usarla como palanca en una conciliación.
En la práctica la mayoría de estos conflictos se resuelven antes, por presión social y
reputacional, y ahí es donde Cuadra realmente sirve.

**Implicación comercial:** decir "contrato legal" o "firma legal" en el marketing sería
falso y expone a la empresa. El mensaje correcto es prueba de lo acordado.

### Alternativas que sí dan validez plena, por si se necesitan después

- **Firma Perú**, la plataforma estatal de firma digital, usable por titulares de DNI
  electrónico.
- **Certificación notarial** de firmas o protocolización, para montos altos.
- **Entidades de certificación privadas** acreditadas en el IOFE.

Camino posible a futuro: Cuadra como capa de captura rápida, con un nivel premium que
escale el documento a firma digital acreditada cuando el monto lo justifique.

## 4. Protección de datos personales

Rige la Ley 29733 (Protección de Datos Personales) con su reglamento D.S. 016-2024-JUS,
y la autoridad es la Autoridad Nacional de Protección de Datos Personales, en el
Ministerio de Justicia. Las fechas exactas de vigencia del reglamento deben confirmarse.

Puntos que condicionan el diseño:

- **Los datos biométricos que identifican al titular son datos sensibles.** Exigen
  consentimiento expreso y deberes de seguridad reforzados. Buena noticia: con WebAuthn
  **no recibimos ni almacenamos biometría**, así que podemos evitar esta categoría por
  completo. Es una razón de diseño, no solo de cumplimiento.
- **Minimización.** Solo se recoge lo necesario para la finalidad declarada. Para una
  constancia de acuerdo no se necesita ubicación precisa continua ni la libreta de
  contactos.
- **Consentimiento informado y comprensible.** El usuario objetivo puede leer poco, así
  que el consentimiento tiene que explicarse en lenguaje simple y preferentemente en
  audio. Un muro de texto legal no es consentimiento informado en este contexto.
- **Derechos del titular.** Acceso, rectificación, cancelación y oposición tienen que
  poder ejercerse desde la app, con una tensión real: una constancia debe ser inmutable
  para servir de prueba, y a la vez el titular tiene derechos sobre sus datos. Hay que
  resolver cómo se atiende una solicitud de supresión sin destruir la prueba de la
  contraparte. Pendiente de criterio legal.
- **Registro de bancos de datos personales** ante la autoridad, según corresponda.
- **Transferencias internacionales.** Si el hosting está fuera del Perú hay reglas que
  cumplir. Afecta la elección de proveedor de infraestructura.

## 5. Identidad y RENIEC

La verificación biométrica contra la base de RENIEC es el ancla de credibilidad más
fuerte disponible en el país, pero el acceso requiere convenio y suele reservarse a
entidades reguladas como bancos y notarías. Es a la vez la mayor barrera de entrada y el
mayor foso competitivo si se consigue.

Hasta entonces, la verificación de identidad razonable es captura del DNI más selfie con
prueba de vida, que es lo que usan las fintechs, sin pretender que equivale a RENIEC.

## 6. Otros frentes a revisar

- **Trabajo.** Un documento que detalla quién hace qué por cuánto podría leerse como
  evidencia de una relación laboral encubierta, con consecuencias para el contratante.
  Conviene redactar los campos con cuidado y consultarlo.
- **Tributario.** Cuadra no emite comprobantes de pago. Hay que ser explícito en que una
  constancia no es boleta ni factura, para no inducir a error.
- **Protección al consumidor.** Si Cuadra interviene en disputas podría quedar expuesta
  ante Indecopi. En la v1 Cuadra no media: registra.
- **Lavado de activos.** Registros de acuerdos por montos altos podrían atraer
  obligaciones de reporte según el modelo de negocio que se elija.
