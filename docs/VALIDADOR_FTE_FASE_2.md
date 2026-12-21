# Validador FTE · Fase 2

**Resultado del 20 de diciembre de 2026** · Rama `feat/validador-fte`, base `e92bc30`. Se incorporaron contratos, trazabilidad del XLSX e índices de la revisión global. El lector conserva los siete campos y los encabezados de V2. Las pruebas adicionales usan datos sintéticos en memoria.

## Alcance de los cambios

| Archivo | Cambio |
|---|---|
| `src/types/fteValidation.ts` | Nuevo. Procedencia, lectura, identidades, referencias, evidencias, incidencias V01–V26, causas, acciones, faltantes, afectados, estados e impactos por vista y división. |
| `src/types/employee.ts` | Extiende `ImportResult` con trazas para la hoja procesada y encabezados físicos para cada hoja incompatible. |
| `src/services/importXlsx.ts` | Conserva evidencia al leer las celdas y enlaza por fila física los resultados de la validación existente. |
| `src/services/formulaCache.ts` | Nuevo. Distingue fórmulas con y sin resultado almacenado. Consulta las partes del mismo libro cuando SheetJS ofrece un valor ambiguo. |
| `src/engine/hierarchy.ts` | Expone los índices de nombres, filas y empleados que utiliza el propio grafo. La función `buildHierarchy` mantiene su firma y resultado. |
| `src/engine/reviewIndexes.ts` | Nuevo. Agrupa filas y declaraciones normalizadas y consulta la relación efectiva ya resuelta en la jerarquía. |
| `src/services/review.ts` | Entrega `indexes` junto al resultado de `reviewSheet`. Mantiene los hallazgos y recuentos anteriores. |
| `tests/fteTrace.test.ts` | Nuevo. 16 pruebas de caracterización del lector, índices, relaciones y aprobaciones. |
| `tests/excelFidelity.test.ts` | Nuevo. Tres ensayos reproducibles de conservación de un libro sintético. |
| `docs/VALIDADOR_FTE_FASE_2.md` | Este informe de resultados, decisiones y límites. |

El catálogo está representado en los tipos. La evaluación de las 26 reglas, la agrupación de incidencias, la interfaz y las descargas quedan para fases posteriores. No se modificaron las suites anteriores, la plantilla, el diseño, las vistas, el exportador PPTX ni las dependencias.

## Cómo consultar la evidencia

- `sheet.trace.headers` asocia cada campo a su encabezado original y normalizado, hoja, fila, letra de columna y dirección. `sheet.trace.rows.get(fila)` incluye estado al importar, marca regional y las siete celdas. El número corresponde a la fila de Excel desde 1.
- `CellReading` separa el valor subyacente interpretado por SheetJS (`rawValue`), el texto formateado utilizado por V2 (`original`), la clave de comparación (`normalized`), fórmula, error, formato numérico y señal de relleno. Los valores siguen en memoria en el navegador. No registrar el contenido en consola ni persistirlo.
- `state` distingue lectura normal, vacío, error, fórmula con resultado, sin resultado y sin verificación suficiente. El estado `formula-unverified` evita asegurar que existe un resultado si no pudo localizarse su evidencia en el XML. No se recalculan fórmulas. Un resultado almacenado puede estar desactualizado.
- `styleRead` distingue el intento con estilos del reintento sin ellos. Revisar además la señal individual `yellow / none / unknown`. La marca regional requiere siete rellenos sólidos amarillos según la regla de V2. El amarillo no determina pertenencia al país ni relación funcional.
- `evidence-only` conserva filas cuya única evidencia en los campos FTE consiste en errores o fórmulas sin texto útil. Quedan fuera de `sheet.rows`, de los índices de empleados y del grafo. Las filas parciales procesadas sí conservan la clasificación de V2, incluidos rechazos. Se omiten filas vacías sin evidencia.
- `report.indexes` ofrece `byRow`, `byId`, `byName`, `directReferences`, `divisionReferences`, `byDivision`, `areasByDivision`, `rejectedRows` y `relationsByRow`. Los nombres incluyen candidatos rechazados. Consultar las claves normalizadas no vacías. Los DNI se comparan como texto recortado. Las áreas se buscan dentro de su división.
- `relationsByRow` mantiene D y F originales, solicitud de aprobación y estado efectivo. Una persona puede tener enlace resuelto y estar bloqueada por un superior. Consultar también `graph.employees` para conocer el estado de la cadena. La selección local de D sigue a cargo de V2. No se asigna F desde D.
- La identidad verificada indica que V2 aceptó el registro para el grafo, incluso si una relación sigue pendiente. No acredita pertenencia a Perú. Las filas rechazadas se distinguen por número y por motivo de identidad. No se crean fichas ni FTE adicionales.
- La traza es la evidencia del momento de importación. Tras aprobar una raíz, consultar el estado revalidado en `indexes.byRow` y la relación en `indexes.relationsByRow`. Los índices son propios de la revisión vigente. Evitar combinar referencias de sesiones distintas.
- `ValidationSnapshot` sirve de contrato futuro para asociar causas y estados con la carga, la configuración y las raíces. La severidad de una incidencia puede ser roja, amarilla o azul. Los estados de registro permiten también verde y gris. Ningún color interviene en `incomplete` ni en los permisos PPTX.

## Evidencia obtenida

| Caso sintético | Observación comprobada |
|---|---|
| Encabezados invertidos desde Z3 | «JEFE de Área» con espacios se mapeó a AA3 y su valor a AA5. El DNI en AF5 conservó el número 7, formato 00000000 y texto 00000007. |
| Encabezado incompatible o repetido | «Jefe directo» sigue produciendo E006. Las dos variantes de «Área» quedaron localizadas en E2 y H2. Un error de cabecera en C1 conserva su dirección y mensaje. |
| Valores no legibles | Se distinguieron una celda vacía, #DIV/0!, #N/A de fórmula, fórmula sin resultado, resultado cero y resultado de texto vacío. Las filas de evidencia no alteraron las métricas ni los avisos de estilos del ejemplo. |
| Homónimos y DNI repetidos | Se conservaron todos los candidatos y rechazos, incluida la primera ficha duplicada. E003 se mantuvo para la ambigüedad. Un E002 con ficha rechazada se distingue de una ausencia consultando B global. |
| Raíces y ciclos | Se retuvo la F declarada tras confirmar y revocar la raíz. E004 persiste en el autorreporte aprobado. Solicitar la aprobación de un miembro de un ciclo no rompe el ciclo. El subordinado hereda el bloqueo sin convertirse en miembro. |
| Cruces y áreas homónimas | Los índices distinguen D de F y separan áreas por C. Se conservan el vínculo entre divisiones y E009. |

## Comparación de comportamiento

Antes de editar el lector o la jerarquía se ejecutaron las 215 pruebas existentes. Se tomó además una referencia en memoria con `matrixRows()` y `workbook` de las pruebas, 857 registros ficticios y un relleno regional en la primera fila de datos.

Se compararon filas, incidencias, aviso de estilos, revisión completa excluyendo los índices nuevos, y objetos retornados por `buildOrganizationView`. Se probaron dos configuraciones de raíces (ninguna y la primera raíz de la matriz), alcance directo y completo, vistas corporativa y nacional, las 14 divisiones y la primera área de cada una. Las 120 combinaciones de vistas y las demás salidas comparadas dieron el mismo resumen SHA-256 de sus serializaciones antes y después.

La suite mantiene las pruebas existentes de alcance, distribución, modelo visual y PowerPoint. La evidencia permite concluir que **no se observaron regresiones en los escenarios verificados**. La comparación no cubre todos los libros posibles ni sustituye la revisión visual en aplicaciones de escritorio.

## Ensayo de conservación de Excel

Ejecutar `npm.cmd test -- tests/excelFidelity.test.ts` para repetir la prueba. El libro en memoria contiene columnas en orden inverso, dos filas, un DNI como texto y otro numérico con formato, siete rellenos regionales, negrita y centrado, una fórmula con valor almacenado, autofiltro en la hoja FTE y una hoja auxiliar con combinación de celdas y tabla estructurada.

| Característica | Regenerar con SheetJS CE 0.20.3 y estilos | Reempaquetar con CFB | Editar solo el texto literal de A3 en la muestra |
|---|---|---|---|
| Orden, valores de filas y encabezados | Conservados | Conservados | Solo cambia el texto previsto |
| Ceros iniciales y formato numérico | Conservados | Conservados | Conservados |
| Fórmula y valor almacenado | Conservados | Conservados | Conservados |
| Relleno amarillo regional | Se pierde la marca | Conservado | Conservado |
| Negrita y centrado | Se pierden en la muestra | Conservados | Conservados |
| Hoja auxiliar, combinación y autofiltro de la hoja FTE | Conservados | Conservados | Conservados |
| Tabla estructurada y su relación | Se pierden | Conservadas | Conservadas |

El reempaquetado sin edición mantuvo el contenido exacto de todas las partes XML y de relaciones comprobadas. La edición de una celda de texto literal es específica de la muestra. El ensayo no implementa un exportador de producción ni valida la inserción de filas, referencias de fórmulas, cadenas compartidas, ampliación de tablas y filtros, protecciones, firmas o archivos con estructuras distintas. No se ha realizado una apertura manual en Excel de escritorio.

**Impedimento para la copia FTE** · Una reescritura genérica con la biblioteca actual puede alterar el significado regional y perder la tabla. Antes de entregar la copia, validar una edición acotada de OOXML con detección de estructuras incompatibles, pruebas de relectura y comprobación de escritorio. Preservar los rellenos. Para pendientes, evaluar bordes o notas diferenciados. No usar amarillo regional para correcciones.

## Comprobaciones y riesgos pendientes

| Comando | Resultado |
|---|---|
| `npm.cmd test` | 234 pruebas aprobadas en 16 archivos. Se conservan las 215 originales y se añaden 19. |
| `npm.cmd run lint` | Correcto |
| `node_modules\.bin\tsc.cmd -p tsconfig.tests.json` | Correcto |
| `npm.cmd run build` | Correcto |
| `git diff --check` | Sin errores |
| `git status --short --branch` | Rama autorizada. Cuatro archivos modificados y seis nuevos, sin preparar para commit. |

La evidencia incrementa la memoria por registro. El acceso al XML usa partes de SheetJS y se limita a la verificación de resultados ambiguos en XLSX convencionales. En archivos no cubiertos, tratar la incertidumbre como pendiente. Medir memoria en libros grandes antes de conectar la interfaz. La política de líderes externos con cero FTE y la remediación de dependencias de PowerPoint continúan pendientes de aprobación independiente.

## Fase 3 propuesta, pendiente de autorización

1. Implementar funciones puras de diagnóstico global sobre `sheet.trace`, `reviewSheet` y `indexes`. Clasificar lectura, identidad, coincidencias de D y F y excepciones sin añadir otro grafo.
2. Agrupar menciones compatibles como solicitudes de revisión. Diferenciar ficha ausente, incompleta, rechazada, ambigua, posible errata y procedencia pendiente. Reutilizar los vínculos de V2 para ciclos, componentes y afectados directos e indirectos.
3. Conciliar métricas y severidades con los efectos de las vistas existentes. Mantener separadas las limitaciones del generador, sin cambiar sus permisos ni sus FTE. Añadir pruebas de invariancia ante permutaciones, carga mensual, causas compartidas y cadenas profundas.
4. Entregar los resultados del motor y sus pruebas para revisión antes de introducir interfaz o exportaciones.
