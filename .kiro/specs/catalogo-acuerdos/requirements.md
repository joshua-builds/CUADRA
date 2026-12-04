# Spec catalogo-acuerdos: requisitos

Estado: borrador para aprobación. Sin design.md, sin tasks.md, sin código.

## Introducción

El catálogo es un archivo de datos versionado que describe cada tipo de acuerdo que Cuadrito sabe armar. El clasificador y el motor de preguntas (spec `motor-preguntas`) leen el catálogo y no contienen reglas por oficio en el código. Agregar un oficio nuevo (electricidad, drywall) debe ser agregar datos, no reescribir lógica.

Primeros tipos: `pintura`, `gasfiteria`, `albanileria` y el genérico `servicio`.

Zonas implicadas: datos y validación en `src/features/agreements/` (lógica, Rogger). Textos de cara a la persona en `src/i18n/` (interfaz, Josep).

## Glosario

- **Tipo de acuerdo:** una entrada del catálogo (por ejemplo `pintura`).
- **Variable:** un dato que la constancia necesita (por ejemplo "quién compra los materiales").
- **Importancia:** peso entre 0 y 1 que indica cuánto daño causa que la variable falte.
- **Clase especial:** `no_soportado` y `prohibido`. No son tipos de acuerdo, son salidas del clasificador.

## Requisitos

### CAT-1 Catálogo versionado y validado

Como equipo, quiero un catálogo en archivos de datos con versión, para cambiarlo sin tocar el motor y detectar errores al construir.

1. El catálogo tiene un número de versión y una fecha de última revisión.
2. Se valida con zod al cargarse. Si una entrada es inválida, la carga falla con un error que nombra el tipo y el campo.
3. Una prueba automática carga el catálogo real y falla si es inválido.
4. La ubicación propuesta es `src/features/agreements/catalog/`.

### CAT-2 Contenido de cada tipo

Cada tipo declara:

1. `id`, nombre en español y nombre en inglés, ambos como claves de i18n.
2. Sinónimos y frases típicas con las que una persona lo nombra.
3. Variables obligatorias y opcionales.
4. Etapas sugeridas, solo como nombres, sin montos.
5. Riesgos típicos.
6. Lo que se suele olvidar acordar.
7. Preguntas candidatas, cada una ligada a una variable y con su importancia.

### CAT-3 Definición de variable

1. Cada variable tiene `id`, tipo de dato, si es obligatoria y su importancia entre 0 y 1.
2. Los tipos de dato admitidos son: texto, monto (entero en unidades menores más moneda), cantidad con unidad, fecha, opción de lista, sí o no, y lista.
3. Las opciones válidas de una variable de lista se declaran en el catálogo.
4. Una variable obligatoria tiene al menos una pregunta candidata. Una prueba lo verifica.

### CAT-4 Tipos iniciales y extensión

1. El catálogo trae `pintura`, `gasfiteria`, `albanileria` y `servicio`.
2. `servicio` es el tipo de respaldo cuando un oficio no tiene motor propio.
3. Agregar un tipo nuevo es agregar un archivo de datos y registrarlo. No exige cambiar el clasificador ni el motor. Una prueba agrega un tipo de ejemplo y comprueba que el motor lo usa.

### CAT-5 Clases especiales

1. `prohibido` cubre préstamos, deudas, intereses, cobro diario y "gota a gota".
2. `no_soportado` cubre lo que no es un acuerdo de servicio u obra.
3. Las señales de cada clase viven en un archivo propio, versionado y validado igual que el catálogo.
4. Las señales de `prohibido` incluyen variantes con errores de ortografía, sin tildes, en mayúsculas y en jerga.

### CAT-6 Procedencia de cada valor

1. Cada importancia, cada probabilidad inicial y cada pregunta lleva `source` con uno de estos valores: `expert_judgement`, `repo_doc`, `public_reference` o `assumption`.
2. Cada valor lleva `reviewStatus`: `pending_review` o `reviewed`. Todo valor nuevo nace como `pending_review`.
3. Una prueba falla si falta `source` o `reviewStatus` en cualquier valor.
4. Existe un documento `FUENTES.md` junto al catálogo. Lista, por tipo, qué debe revisar una persona del oficio.

### CAT-7 El catálogo no inventa números

1. El catálogo define qué variables existen. No define precios, medidas, cantidades ni materiales por defecto.
2. Una prueba falla si una variable trae un valor por defecto de tipo monto o cantidad.
3. Las etapas sugeridas son nombres. Los montos los dice la persona.

### CAT-8 Vocabulario peruano

1. Hay un vocabulario de normalización: minúsculas, sin tildes y sinónimos de jerga de obra ("chamba", "lucas", "a todo costo", "mano de obra", "yape").
2. Cada término de jerga que afecta un monto o una cantidad se marca como `requiere_confirmacion`.
3. El vocabulario también se valida con zod y lleva procedencia como en CAT-6.

### CAT-9 Textos de interfaz fuera del catálogo

1. El catálogo guarda claves de i18n. El texto visible vive en `es.json` y `en.json`.
2. Una prueba comprueba que cada clave del catálogo existe en ambos idiomas.
3. Una prueba comprueba que ningún texto visible contiene las palabras prohibidas de `i18n-voice.md` ("contrato", "firma legal", "validez legal", "cláusula", "hash", "blockchain", entre otras).
4. Los sinónimos de entrada pueden contener la palabra "contrato" porque son lo que dice la persona, no lo que lee.

## Fuera de alcance

- Motores de electricidad y drywall. Solo se deja el diseño listo.
- Precios de referencia o rangos de mercado.
- Cualquier tipo que implique dinero prestado.

## Dependencias

- `src/shared/types.ts` define `DraftTerms` con `what`, `amount`, `deadline`, `includes`, `excludes` y `place`. El catálogo necesita variables que ese tipo no tiene (materiales, quién compra, etapas, forma de pago). Ver supuesto S1.
- `src/shared/schemas.ts` para `moneySchema`.

## Supuestos para revisión

- **S1.** Las variables propias de cada oficio se guardan en un mapa genérico dentro del acuerdo (por ejemplo `details`), sin ampliar `DraftTerms`. Ampliar `types.ts` obliga a actualizar `firestore.rules` y sus pruebas en el mismo PR. Marcado para revisión del arquitecto.
- **S2.** Las probabilidades iniciales y la importancia de cada variable salen del criterio del equipo. Nadie del oficio las ha revisado todavía. Se declara en el README y se calibran con uso real.
- **S3.** Los ids son sin tilde (`gasfiteria`, `albanileria`) y el nombre visible lleva tilde.
- **S4.** La lista de señales de `prohibido` parte de los términos que dio el equipo (préstamos, deudas, intereses, cobro diario, gota a gota). Una persona con conocimiento del medio debe ampliarla.

## Preguntas

- **P1.** ¿Quién del equipo conoce los oficios para revisar `FUENTES.md`? Si nadie, todo queda `pending_review` en la demo.
