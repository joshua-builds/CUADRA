# Onboarding de Cuadra

Lee este archivo primero. Después lee tu brief en `docs/briefs/`.

## El equipo

| Quién | Rol | Marca | Zona principal | Brief |
|---|---|---|---|---|
| Joshua | Arquitecto | `[A]` | `src/lib`, `src/styles`, `src/shared/transitions.ts`, reglas de Firebase, CI, `.kiro/` | n/a |
| Josep | Lógica de dominio | `[J]` | `src/features/**`, `src/shared/types.ts`, `src/shared/schemas.ts` | [josep-logica.md](docs/briefs/josep-logica.md) |
| Rogger | Interfaz | `[R]` | `src/app`, `src/components`, `src/i18n` | [rogger-interfaz.md](docs/briefs/rogger-interfaz.md) |

La marca `[A]`, `[R]` o `[J]` aparece en la cabecera de cada archivo. Indica quién revisa, no quién puede escribir.

## Qué es Cuadra, en una frase

Una constancia rápida y verificable de lo que dos personas acordaron, hecha para la economía informal del Perú. Quien crea hace el esfuerzo. La otra persona confirma con un toque desde un link de WhatsApp.

## Lo que se lee antes de escribir código

Orden recomendado, unos 20 minutos:

1. `README.md`
2. `.kiro/steering/product-rules.md`: lo que Cuadra es y lo que nunca debe decir que es.
3. `.kiro/steering/architecture.md`: capas y quién importa a quién.
4. Según tu rol:
   - Rogger: `.kiro/steering/ux-accessibility.md` y `.kiro/steering/i18n-voice.md`.
   - Josep: `.kiro/steering/security-privacy.md` y `docs/03-arquitectura-y-biometria.md`.
5. Tu brief en `docs/briefs/`.

Contexto del problema, para quien tenga tiempo: `docs/01-problema-y-usuarios.md`, `docs/02-alcance-mvp.md`, `docs/05-riesgos.md` y `docs/discovery/06-decisiones-abiertas.md`.

> El README menciona `.kiro/specs/`. Esa carpeta todavía no existe. Los briefs de `docs/briefs/` cubren ese papel por ahora.

## Arranque del entorno

Requisitos: Node 20 o superior, Java 17 y Firebase CLI (`npm i -g firebase-tools`).

```bash
git pull
npm install
copy .env.example .env.local     # en PowerShell: Copy-Item .env.example .env.local
```

`.env.local` no se sube a git (está en `.gitignore`). Con `VITE_USE_EMULATORS=true` puedes trabajar sin claves reales de Firebase. Si hacen falta las claves `VITE_FIREBASE_*`, Joshua las comparte. Son identificadores públicos, no secretos.

Luego abre tres terminales:

```bash
npm run emulators   # terminal 1
npm run seed        # terminal 2, acuerdos de ejemplo
npm run dev         # terminal 3, abre la URL que muestra Vite
```

Comprobaciones antes de cada PR:

```bash
npm run typecheck
npm test
npm run test:rules   # solo si tocaste reglas o transiciones
```

## Flujo de trabajo con git

Nadie trabaja en `main`. Cada persona usa su propia rama y abre un PR hacia `main`.

```
main  ──●──●──●────────────────────────────  (solo entra por PR)
             \                      /
              ●──●──●  rogger/<tema>        (PR)
              ●──●──●  josep/<tema>         (PR)
```

```bash
git checkout main
git pull
git checkout -b rogger/home       # o josep/agreements, según tu tarea
# trabajas, y luego:
git add <archivos>
git commit -m "Describe lo que cambió"
git push -u origin rogger/home
```

Reglas:

- Una rama por tarea, con nombre `tu-nombre/tema`.
- Haz commits pequeños y sube con frecuencia.
- Rellena la plantilla `.github/pull_request_template.md` al abrir el PR.
- No subas `.env.local`, claves ni datos personales.
- Si dudas si algo es tuyo o de otra persona, pregunta antes de editarlo.
- No subas `package-lock.json` sin avisar a Joshua.

## Las tres reglas que más se rompen

1. **Las pantallas no importan Firebase.** Todo dato pasa por `src/features/api`. Un import de Firebase en `src/app` o `src/components` bloquea el PR.
2. **Nunca escribas "contrato", "firma legal" ni "validez legal"** en texto visible. Usa "acuerdo", "constancia", "confirmar". Detalle en `.kiro/steering/i18n-voice.md`.
3. **El dinero es un entero en unidades menores más una moneda.** Nunca un `float`. Los pagos son simulados y se marcan así en pantalla.

## Cómo coordinarse

El contrato entre Rogger y Josep es `src/features/api` más `src/shared/types.ts`. Si Rogger necesita un dato o una función que no existe, lo pide a Josep por mensaje antes de inventarlo. Si Josep cambia una firma, avisa a Rogger en el mismo PR.

Mientras una función de `features/` siga lanzando `Not implemented`, Rogger trabaja con datos de ejemplo locales en la pantalla. Esos datos se reemplazan por la llamada real a `api` cuando Josep la entregue.
