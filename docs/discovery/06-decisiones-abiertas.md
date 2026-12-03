# 06. Decisiones abiertas

Lo que el equipo todavía no ha decidido y que bloquea o condiciona trabajo. Los códigos (D1, D2...) se citan desde `.kiro/steering/` y `.kiro/specs/`.

| # | Decisión | Opciones | Qué bloquea | Quién |
|---|---|---|---|---|
| D1 | Quién paga | Cliente de obras grandes, proveedores y ferreterías, gremios, prestamistas | Modelo de negocio, texto de Devpost | Equipo |
| D2 | Paso en servidor | A) Cloud Functions (requiere plan Blaze). B) Auth anónima más reglas que validan el token | Confirmación de la contraparte, verificación de passkey, PDF, borrado de cuenta | Arquitecto |
| D3 | Cómo inicia sesión el creador y cómo recupera su cuenta si pierde la passkey | Teléfono (SMS), correo, Google | Registro, spec fingerprint-confirmation | Arquitecto y Josep |
| D4 | Dictado y modelo de IA | Web Speech API (el audio sale a un tercero antes de poder redactarlo), reconocimiento en servidor, modelo en el dispositivo. LLM vía Firebase AI Logic u otro | Spec ai-record | Josep |
| D5 | Verificación contra RENIEC | No en esta fase. Requiere convenio | Nivel de prueba `verified` | Equipo |
| D6 | Vigencia del link de invitación | 72 h por defecto. ¿Se puede reemitir? | Spec counterpart-confirmation | Josep |
| D7 | Derecho de supresión frente a un registro inmutable | Necesita criterio de un abogado | Cancelación de cuenta, aviso de consentimiento | Equipo y abogado |
| D8 | PWA instalable y funcionamiento sin conexión | Falta el manifest y un service worker en el árbol (por ejemplo vite-plugin-pwa) | Modo offline real | Arquitecto |
| D9 | Región de Firebase | No hay región en Perú: southamerica-west1 (Santiago) o southamerica-east1 (São Paulo). Implica transferencia transfronteriza de datos | Despliegue, aviso de privacidad | Arquitecto |
| D10 | Cómo se llama el documento en la interfaz | Constancia, acuerdo, boleta de acuerdo | Textos de i18n | Rogger, probando con usuarios |
