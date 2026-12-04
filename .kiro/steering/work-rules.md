---
inclusion: always
---
# Reglas de trabajo

- Tú construyes todo el proyecto (lógica e interfaz). Las marcas de zona ya no limitan quién escribe.
- Trabaja en ramas locales con commits pequeños en inglés y prefijo (feat, fix, chore, docs, test). Sin líneas de coautoría ni menciones de herramientas de IA en commits ni archivos.
- Prohibido: push, borrar ramas, reset --hard, clean, stash, forzar nada. El push lo hace el coordinador.
- Pega siempre la salida real de los comandos. Nunca concluyas con una salida vacía.
- Cada tarea termina con typecheck, npm test y build en verde (lo mismo que ci.yml), o dices exactamente qué falla. Este proyecto no usa lint y no se agrega.
- Respeta todo .kiro/steering/*. Si algo choca con las reglas de producto o de seguridad, detente y pregunta.
- Lo que no puedas verificar (emuladores, celular real, GitHub, Firebase real) lo declaras como "no verificado".
- Al terminar cada prompt: qué quedó hecho, qué no verificaste, qué decisiones necesitas. Luego detente.
