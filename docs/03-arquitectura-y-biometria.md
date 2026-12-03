# 03. Arquitectura y biometría

## Cómo funciona la huella en una web app

El mecanismo existe y funciona: la página web le pide al teléfono que verifique al
usuario, y el teléfono lo hace con su sensor de huella o con reconocimiento facial,
igual que en una app nativa. El estándar es **WebAuthn** (lo que comercialmente se llama
passkeys), soportado en Chrome y Safari móviles.

Lo importante es entender qué viaja y qué no:

- La huella **nunca sale del teléfono**. No se transmite, no llega al servidor, no se
  puede guardar.
- Lo que el servidor recibe es una **firma criptográfica**: el teléfono usa una clave
  privada que vive en su hardware seguro y firma un desafío que manda el servidor. La
  huella solo sirve para desbloquear esa clave localmente.

### Qué prueba y qué no

| Prueba | No prueba |
|---|---|
| Que la clave registrada fue usada | Quién es la persona según su DNI |
| Que alguien desbloqueó el dispositivo con la biometría registrada en él | Que esa biometría sea de un titular verificado |
| Que es la misma persona-dispositivo que se registró antes | Que no haya coerción detrás del toque |

Consecuencia para el diseño: la huella es excelente para el **no repudio** ("ese no fui
yo" deja de ser una defensa creíble), y la identidad real hay que establecerla **una
sola vez al registrarse**, por otro medio. El orden correcto es:

1. **Registro (una vez):** se establece identidad al nivel que decidamos (ver abajo) y
   se crea la passkey.
2. **Cada acuerdo:** se firma con la huella, en segundos, sin volver a verificar
   identidad.

### El truco para firmar documentos con WebAuthn

WebAuthn firma un desafío arbitrario que el servidor provee. Si el desafío **incluye el
hash del documento**, la firma resultante queda criptográficamente ligada a ese
contenido exacto. Eso convierte a WebAuthn en una primitiva de firma de documentos, no
solo de login. Es la pieza central de la arquitectura de Cuadra.

### Límites honestos de WebAuthn

- **No es firma digital con validez IOFE.** Ver [04](04-marco-legal-peru.md). Es prueba,
  no equivalencia con firma manuscrita.
- **Las passkeys se sincronizan** por iCloud Keychain o Google Password Manager, así que
  "vinculada al dispositivo" es más débil de lo que suena. En navegadores móviles hay
  poco control sobre esto.
- **Perder la passkey es perder la cuenta.** El mecanismo de recuperación será el
  eslabón más débil del sistema y necesita diseño explícito.
- **La contraparte sin cuenta no puede usarla.** Confirma por link, con prueba más
  débil.

## Niveles de prueba

Cada constancia declara en su propio texto con qué fuerza fue firmada. No se exagera ni
se oculta.

| Nivel | Cómo se identificó | Uso |
|---|---|---|
| **Confirmado** | Link único enviado por WhatsApp. Prueba que se abrió el link, no quién lo abrió. Se guardan IP y hora | Contraparte sin cuenta, v1 |
| **Firmado** | Passkey con huella del dispositivo registrado | Usuario con cuenta, v1 |
| **Reforzado** | Passkey más DNI capturado y selfie con prueba de vida | Posterior |
| **Verificado** | Lo anterior más validación biométrica contra RENIEC | Solo si se consigue convenio |

El PDF debe decir con palabras simples qué nivel tiene, para que nadie crea que tiene
más de lo que tiene.

## Integridad y tiempo

El problema con una app offline-first es que el usuario controla el reloj, así que una
constancia creada localmente se puede antedatar. Tratamiento:

1. Al crear, el dispositivo calcula el hash del contenido y lo firma. Se guarda la
   **hora declarada por el dispositivo**.
2. Al sincronizar, el servidor aplica un **sello de tiempo confiable** y guarda la
   **hora certificada**.
3. El documento muestra las dos fechas y la diferencia. Un desfase grande es información
   útil, no un error que haya que esconder.
4. Los registros se encadenan por hash, de modo que modificar uno viejo rompe la cadena
   visiblemente.

## Stack propuesto

Propuesta inicial sujeta a discusión, no decisión cerrada.

- **PWA** con funcionamiento offline, almacenamiento local y cola de sincronización.
  Instalable sin pasar por tiendas de aplicaciones, lo cual elimina una barrera grande de
  adopción.
- **WebAuthn** para registro y firma.
- **Captura de medios por el navegador** para fotos y audio, con compresión en el
  dispositivo antes de subir.
- **Backend** con almacenamiento de hashes y documentos, sello de tiempo, generación de
  PDF y página pública de verificación.
- **WhatsApp** como canal de entrega de links y de la constancia final.

Riesgos técnicos conocidos a verificar temprano, no al final:

- Safari en iOS tiene límites de almacenamiento y de ciclo de vida de PWA que pueden
  romper el modo offline.
- Dictado por voz en castellano peruano, con montos y jerga de oficio, es menos preciso
  de lo que parece en demos. Necesita siempre corrección manual antes de confirmar.
- El consumo de datos tiene que medirse en dispositivos y planes reales, no estimarse.
