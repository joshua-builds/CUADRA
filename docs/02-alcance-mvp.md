# 02. Alcance del MVP

## La pregunta que el MVP debe responder

**¿La contraparte confirma?**

Todo lo demás (biometría, sello de tiempo, historial crediticio, verificación con DNI)
es inútil si el flujo muere cuando una persona le pide a la otra que confirme el
acuerdo. Es un acto social con costo real: sacar el celular y pedir una firma puede
leerse como desconfianza.

Métrica única de la v1: **tasa de confirmación de la contraparte**. De cada 10
constancias creadas, cuántas quedan confirmadas por el otro lado dentro de 24 horas.

Lectura de resultados, a definir con datos reales pero como orientación inicial:

- Bajo 30%: el producto no tiene demanda en esa forma. Hay que cambiar el encuadre o el
  vertical antes de construir más.
- 30% a 60%: hay señal. Vale investigar qué distingue a los que confirman.
- Sobre 60%: el negocio tiene base y recién ahí tiene sentido invertir en verificación
  de identidad fuerte y en el producto de historial.

## Principio de diseño: fricción asimétrica

Quien crea la constancia carga con todo el esfuerzo. Quien confirma hace un solo toque.

- **Creador:** instala o abre la PWA, tiene cuenta, dicta los términos, confirma con su
  huella.
- **Contraparte:** recibe un link por WhatsApp, abre, lee o escucha un resumen, toca
  "De acuerdo". Sin instalar nada, sin crear cuenta, sin DNI.

Esto baja la prueba de identidad de la contraparte, y eso es un intercambio consciente:
una constancia confirmada con prueba débil vale mucho más que una constancia perfecta
que nadie llegó a confirmar. La fuerza de la prueba se declara en el documento (ver
[03](03-arquitectura-y-biometria.md), niveles de prueba).

## Encuadre del producto

El nombre importa para la adopción. "Contrato" y "firma" asustan y confrontan. Palabras
candidatas, a validar con usuarios: **constancia de acuerdo**, **cotización
confirmada**, **boleta de acuerdo**.

El documento debe sentirse como un comprobante, no como un instrumento legal.

## Entra en la v1

1. **Crear constancia en menos de 60 segundos.**
   - Dictado por voz que se convierte en campos estructurados: qué, monto, moneda,
     fechas, lugar, qué incluye y qué no.
   - Fotos del sitio o del bien (dos o tres, comprimidas en el dispositivo).
   - Nota de audio opcional del creador explicando el alcance.
2. **Confirmación de la contraparte por link de WhatsApp,** de un toque, sin cuenta.
   - Resumen legible en pantalla y reproducible en audio, para quien lee poco.
   - Monto en números y en palabras.
3. **Autenticación del creador con la huella del teléfono (WebAuthn).**
4. **Sello de tiempo e integridad.** Hash del contenido firmado, sello de tiempo del
   servidor al sincronizar.
5. **PDF de la constancia con QR de verificación** y página pública de verificación.
6. **Funcionamiento sin señal.** Se crea offline, se sincroniza después. El sello de
   tiempo confiable se aplica al sincronizar, y el documento distingue "hora declarada
   por el dispositivo" de "hora certificada por el servidor".
7. **Historial propio exportable** en PDF: lista de acuerdos y su estado.

## No entra en la v1

- Verificación de identidad contra RENIEC. Requiere convenio y es poco probable al
  inicio. Ver [06](06-decisiones-abiertas.md).
- Prueba de vida con selfie y face match contra el DNI. Queda como nivel reforzado
  posterior.
- Video obligatorio. Pesa megas que el usuario paga, se cae sin señal, y grabarse la
  cara es el paso donde la gente abandona. Audio más fotos más campos estructurados
  logra casi lo mismo a una fracción del costo.
- Pagos, escrow, cobranza.
- Reporte a centrales de riesgo.
- Firma digital con validez IOFE.
- Resolución de disputas o arbitraje dentro de la app.

## Restricciones técnicas que la v1 debe respetar

- **Android de gama baja primero.** Presupuesto de peso y de datos explícito por
  constancia.
- **Offline-first de verdad**, no como mejora opcional.
- **Minimización de datos.** Ver [05](05-riesgos.md), riesgo de la base de datos. No se
  guardan huellas, no se guarda ubicación precisa salvo que el usuario la adjunte a
  propósito.
- **Castellano claro primero.** Quechua y aimara quedan registrados como necesidad
  futura, no como v1.
