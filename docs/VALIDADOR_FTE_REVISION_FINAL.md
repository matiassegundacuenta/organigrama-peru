# Organigrama Perú · Revisión final del Validador FTE

**21 de diciembre de 2026 · Rama `feat/validador-fte` · Listo con observaciones**

Las 326 pruebas pasaron. El recorrido en Chrome terminó con un organigrama de tres personas y un PowerPoint descargado después de corregir y recargar el Excel. La comparación con V2 coincidió en las vistas, diseños y decisiones de exportación evaluados.

**Recomendación.** Antes de publicar, resolver o aceptar expresamente el riesgo de las dos alertas altas de npm, validar la configuración del proyecto de Vercel y completar la aceptación visual de RR. HH. El módulo afectado quedó fuera de la compilación web comprobada. La auditoría no incluyó instalación limpia en Linux ni ejecución remota. No se publicaron cambios.

## Qué se verificó

| Apartado | Alcance |
| --- | --- |
| Cargar FTE | Importación local de los siete campos existentes, selección de hoja, conservación de referencias, estilos y valores, rechazo de entradas inválidas y sustitución de la sesión. |
| Validador FTE | Jefes faltantes o incompletos, colaboradores sin vincular, detalle, búsqueda, filtros, paginación, observaciones por división y descarga local de las dos listas completas. |
| Organigramas | Confirmación de raíces, vistas de división, de área, corporativa y Directiva Perú, alcance directo y completo, presentación 16:9 y exportación a PowerPoint. |

Se revisaron las instrucciones del proyecto, las reglas y la arquitectura de V2, los documentos de las [fases 2](VALIDADOR_FTE_FASE_2.md), [3](VALIDADOR_FTE_FASE_3.md), [4](VALIDADOR_FTE_FASE_4.md), [4.1](VALIDADOR_FTE_FASE_4_1.md), [4.2](VALIDADOR_FTE_FASE_4_2.md), el [rediseño](VALIDADOR_FTE_REDISENO.md) y el [reporte definitivo](VALIDADOR_FTE_EXPORTACION.md). Las capturas de etapas anteriores documentan diseños históricos.

## Resultados de ejecución

Windows, Node 24.13.0, dependencias ya instaladas. Se usaron exclusivamente datos ficticios.

| Verificación | Resultado |
| --- | --- |
| `npm.cmd test` | 22 archivos, **326 aprobadas, 0 fallidas** en Vitest. |
| `npm.cmd run lint` | Sin errores ni advertencias. |
| `node_modules\.bin\tsc.cmd -p tsconfig.tests.json` | Sin errores. |
| `npm.cmd run build` | `tsc -b && vite build` generó `dist`. Se sirvió esa compilación para probarla. |
| `node scripts/check-validator.mjs --final` | Chrome local automatizado, perfil temporal, descargas reales, capturas inspeccionadas y cero excepciones, mensajes de consola o solicitudes inesperadas de la página. |
| Excel y PowerPoint de escritorio | Apertura automatizada mediante COM en modo de solo lectura. Se detallan las muestras más adelante. |
| `npm.cmd audit` y `npm.cmd audit --omit=dev --json` | Ambos terminaron con código 1. Dos hallazgos altos y cero críticos. |
| `git diff --check` | Sin errores. Revisión adicional de espacios finales en archivos nuevos. |
| `git status --short --branch` y `git diff --stat` | `feat/validador-fte`, 9 archivos seguidos modificados, 184 inserciones y 65 eliminaciones. 69 nuevos, incluido este informe. Nada preparado en el índice. |

El total de 326 corresponde a Vitest. Los controles de navegador, Office y comparación entre versiones se ejecutaron por separado.

## Recorrido y pruebas visuales

- **Entradas inválidas.** Chrome recibió bytes inválidos con extensión XLSX, una hoja con una sola cabecera, una hoja con títulos sin filas y otra con todas las fichas rechazadas. La interfaz no presentó estos casos como una revisión satisfactoria. Se comprobaron también filas aceptadas junto con rechazadas y el cambio entre dos hojas compatibles.
- **Muestra pequeña.** El detalle mostró referencias de celda, evidencias y personas dependientes. Se comprobaron apertura, cierre, retorno del foco, navegación por teclado, búsqueda sin tildes y filtros por división y tipo de caso. Se probaron anchos de 390 a 1440 píxeles y el panel sin desbordamiento horizontal.
- **Muestra mediana.** En 184 registros de tres divisiones, Operaciones tuvo 182 propios, 180 vinculados y dos pendientes. El validador, el reporte y V2 identificaron a Equipo Luna con Líder Sur de Servicios y Equipo Sol con Líder Norte de Comercial. La jefatura provisional mantuvo un único pendiente de revisión. No se añadió una persona al FTE.
- **Muestra grande.** Desde la segunda página se descargaron los 2.000 colaboradores distintos de la muestra. En la última ejecución, abrir el validador y mostrar el listado tardó unos 144 ms y buscar y abrir el detalle unos 9 ms. Estas mediciones locales excluyen la lectura inicial del archivo. Vitest probó por separado una cadena de 12.000 niveles en el motor.
- **Corrección y recarga.** Con el mismo nombre `Simulado.xlsx` y la misma hoja `Mensual` se pasó de dos jefaturas por revisar y una persona sin vincular a una jefatura y cero personas al añadir la ficha ficticia faltante. Tras confirmar la raíz, ambas listas quedaron vacías, el reporte conservó solo los encabezados y el organigrama mostró tres personas. El XML del PowerPoint descargado contenía los tres nombres esperados y ninguna de las referencias anteriores comprobadas. Al recargar la página volvió el estado inicial.
- **Inspección visual.** Se revisaron las capturas de [pendientes en móvil](validador-exportacion-pendientes-movil.png), [resultado corregido](validador-final-corregido.png) y [organigrama corporativo](validador-final-organigrama.png). El móvil se simuló en Chrome de escritorio. La comprobación de Office se hizo sin interacción manual.

## Diagnóstico y consistencia del reporte

`tests/fteDiagnosis.test.ts` ejercita los 26 códigos detallados en la [matriz de reglas](VALIDADOR_FTE_FASE_3.md). Se verificaron V01–V02 para archivo y hoja, V03–V06 para fichas e identidad, V07–V15 para jefaturas, ambigüedades y ciclos y V16–V26 para jerarquías, cruces, referencias externas, estado e impacto por vista. Las pruebas de índices, divisiones, interfaz, rendimiento y exportación amplían esos casos.

- Se cuentan identidades únicas dentro de cada categoría. Las categorías pueden coincidir y no se deben sumar como si fueran personas distintas. Se verificaron menciones repetidas, personas con varias causas y homónimos con identidades diferentes. La afectación indirecta no convierte la ficha en incorrecta.
- Se conserva la diferencia entre ficha faltante, datos incompletos, identidad dudosa, confirmación de la raíz y jefatura provisional. Los cruces válidos que alcanzan al jefe principal se respetan. La desconexión local puede requerir confirmación aunque exista el jefe. Se conserva el criterio de pendientes de V2 incluso cuando existe un nivel asignado.
- En la matriz ficticia de **857 registros y 14 divisiones** se comparó la unión de las personas pendientes de todas las vistas divisionales de V2 con la descarga. Coincidieron las 29 personas y se obtuvieron tres jefaturas distintas. En el ejemplo de dos divisiones hubo ocho personas y tres jefaturas distintas. Se cotejaron nombres, divisiones, jefe registrado, problema, motivo y revisión con las tareas del validador. El reporte puede ampliar la explicación de un cruce o añadir el nivel.
- `Reporte_Pendientes_FTE.xlsx` se genera con un clic y dos hojas, **Jefaturas por revisar** y **Colaboradores sin vincular**. Se compararon las filas antes y después de filtrar, incluso con cero coincidencias. No se copian la base, sus columnas privadas ni sus metadatos. Los textos que parecen fórmulas se escriben como texto. Las pruebas verificaron que los bytes del maestro y la marca regional se conservaran tras descargas repetidas.
- El ejemplo local coincidió byte por byte con el generado por `tests/exportCases.ts`. Microsoft Excel 16.0 abrió el archivo con filtros en `A1:D4` y `A1:F9`, encabezados con color, anchos diferenciados, ajuste de texto y sin fórmulas. Las pruebas del libro comprobaron también los encabezados inmovilizados. El ejemplo ignorado por Git se puede regenerar con `node scripts/create-validator-example.mjs`.

## Comparación directa con V2

`HEAD` y `origin/main` apuntaban a `e92bc301a31aca23e4ba1ead43024ceab3ea754e`. Se confirmó la misma referencia remota con `git ls-remote`. La comparación se hizo contra los archivos de trabajo, incluidos los nuevos. Se cargaron los módulos de referencia en memoria con `git show` y Node, sin cambiar de rama. Se usaron las mismas dependencias, datos y opciones en ambas ejecuciones.

| Comparación | Resultado |
| --- | --- |
| Importación y revisión de 857 filas, una marcada como regional | Coincidieron filas, incidencias, señal de estilo y revisión global al excluir los índices nuevos. |
| 120 vistas | Coincidieron jerarquías, niveles, FTE, contexto, regionales, nodos, pendientes y demás campos de las vistas. Se cruzaron dos estados de aprobación y dos alcances con corporativa, Directiva Perú, 14 divisiones y un área por división. |
| Prueba adicional | Coincidieron los resultados comprobados de nueve entradas pequeñas y las tres vistas del caso de 182 + 2 registros. |
| 17 diseños | Se compararon los modelos de distribución de ELK y el ajuste a PowerPoint de las 14 divisiones, corporativa, Directiva Perú y un caso provisional adicional. Tres vistas tenían jefatura provisional. Se usó la misma medida de texto determinista de 8 unidades por carácter. |
| Criterios y plantilla | En ambas versiones se generaron 10 presentaciones y se bloquearon las otras 7. Coincidieron los XML de presentación, primera diapositiva, patrón y tema. Los bloqueos previstos por V2 no son fallos de prueba. |

Huellas SHA-256 iguales en ambas ejecuciones, calculadas sobre las series ordenadas de resultados.

| Serie | Huella |
| --- | --- |
| Importación, revisión y vistas | `d3f60d184c28bbe0770e1ba851eb81d17465e5427083f6b97a11de483e28e2e5` |
| Diseños y ajuste | `3aa7c6d1277a7b730970b4a198060fbe8a923de85f92d7d7a3f69f4031f8aa82` |
| XML seleccionados | `9e0318d97f6a0070340daf3610ea40f38b96f8160c125878807ac0a7d858f3c9` |

En una comprobación independiente, PowerPoint 16.0 abrió una presentación de tres colaboradores generada por el mismo exportador. Se verificaron una diapositiva 16:9, 15 formas, cinco elementos de texto y el pie de tres colaboradores. La comparación de XML excluyó fechas y empaquetado ZIP. No acredita igualdad píxel a píxel en todas las fuentes y equipos.

**Diferencias respecto de V2.** La aplicación incorpora la tercera pestaña, navegación adaptada y un nuevo análisis por carga, hoja o aprobación. La importación conserva trazas de celdas, estilos y resultados de fórmulas y permite seleccionar hojas del libro abierto en memoria. `hierarchy.ts` expone índices de candidatos y registros mediante `buildIndexedHierarchy`. `buildHierarchy` sigue devolviendo el mismo grafo y `reviewSheet` añade índices a la revisión. Se adaptó la prueba de navegación. Los archivos de construcción de vistas, diseño, reglas de exportación, plantilla y exportador de PowerPoint no tienen cambios. No se detectaron diferencias funcionales del generador en los casos comparados.

## Privacidad, seguridad y limpieza

La lectura de `File.arrayBuffer()`, el análisis y la creación del nuevo libro se hacen en el navegador. La descarga usa un `Blob` local con URL temporal. El archivo original se lee sin permiso de escritura. La selección de otra hoja o archivo sustituye la revisión anterior. En la revisión de código no se encontraron envíos del FTE, telemetría ni almacenamiento persistente de la nómina.

Chrome solo registró solicitudes GET a recursos locales de la página sin parámetros ni datos de prueba. La URL no cambió. Al finalizar estaban vacíos los almacenamientos local y de sesión, las cookies accesibles a la página, IndexedDB y Cache Storage. El alcance se limita a la aplicación probada. Los libros y presentaciones descargados permanecen en el equipo y deben protegerse y compartirse solo con personas autorizadas. Extensiones, sincronización de carpetas y servicios añadidos por el alojamiento quedan fuera de esta prueba.

Se inspeccionaron los cambios seguidos y los archivos nuevos. Se revisaron las extensiones, rutas, patrones de secretos y correos, los ejemplos numéricos de formato con ceros y las 26 capturas sintéticas mediante reconocimiento de texto local. No se encontraron datos reales, rutas de usuario, credenciales ni archivos confidenciales en el inventario propuesto. La ruta predeterminada de Chrome en el script es genérica y permite `CHROME_PATH`. Las búsquedas por patrón y el reconocimiento de texto tienen límites.

### Alertas de dependencias

El árbol instalado conserva `pptxgenjs@4.0.1` → `image-size@1.2.1`. npm señala dos paquetes afectados por la misma cadena. Hay dos avisos de denegación de servicio por bucles al procesar imágenes malformadas, uno para [JXL y HEIF](https://github.com/advisories/GHSA-5p2g-fcmc-qvqq) y otro para [ICNS](https://github.com/advisories/GHSA-w3rx-r6r6-pgpr). Ambos indican la corrección en `2.0.3`, fuera del rango `^1.2.1` de la dependencia actual.

**Exposición estimada baja en la web evaluada.** El mapa de navegador de `pptxgenjs` excluye `image-size`. Se inspeccionaron los módulos de los archivos de producción de Vite con `write: false`. De 89 módulos, uno pertenecía a `pptxgenjs` y ninguno a `image-size`, documentación o pruebas. El generador utiliza formas y texto. No se identificó un flujo de imágenes aportadas por el usuario hacia esa biblioteca. El riesgo del árbol instalado sigue vigente para usos que sí carguen el analizador, especialmente en Node.

npm propone regresar a `pptxgenjs@4.0.0` con un cambio que marca como incompatible. No se ejecutó una corrección forzada ni se cambió ninguna versión. Recomiendo evaluar por separado una combinación compatible corregida y repetir auditoría, comparación de V2 y pruebas de Office antes de aprobar el cambio. El resultado de npm tampoco garantiza la cobertura completa de paquetes distribuidos fuera del registro, como SheetJS 0.20.3.

### Limpieza y cambios específicos de esta fase

- No se encontraron componentes activos de selección de altas, inserción de filas ni modificación de copias del maestro que debieran retirarse. Se conservaron la lectura de estilos y fórmulas, las pruebas de fidelidad y `tests/exportWorkbook.test.ts`, que comprueba el reporte independiente actual.
- Solo se amplió `scripts/check-validator.mjs` y se añadieron este documento y las dos capturas finales. Se corrigió una suposición del nuevo control automático que buscaba el campo de búsqueda cuando ya no había colaboradores pendientes. La interfaz lo oculta en ese estado. La repetición completa pasó.
- Se conservaron los cambios de fases anteriores, sin alterar la aplicación ni sus dependencias durante la auditoría. No hubo commit, push, merge ni despliegue.

## Publicación y aceptación pendiente

La configuración local usa Vite con React, entrada `index.html`, navegación interna sin rutas de servidor, dos SVG en `public` y salida estática en `dist`. No se encontraron variables de entorno requeridas por la aplicación ni configuración particular de Vercel. Para una futura publicación, seleccionar la raíz que contiene `package.json`, el [ajuste de Vite en Vercel](https://vercel.com/docs/frameworks/frontend/vite), `npm run build`, salida `dist` y [Node 24.x](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions). El archivo de bloqueo contempla los binarios Linux x64 de Rolldown y Lightning CSS. La instalación necesitará acceso al registro npm y a `cdn.sheetjs.com`.

**Tareas pendientes para la aprobación.** Ninguna de estas comprobaciones manuales se da por hecha.

1. Revisar con TI los dos avisos y decidir si se acepta el riesgo residual o se autoriza probar una actualización por separado.
2. En los equipos de destino, validar con una muestra sintética el lenguaje de las jefaturas por confirmar y las relaciones entre divisiones. Revisar en Excel los textos largos, filtros y ajuste de filas al zoom habitual.
3. Abrir en PowerPoint una vista pequeña y otra densa permitida por V2. Revisar fuentes, líneas, cajas y legibilidad proyectada. Al mover cajas, comprobar el ajuste manual de las líneas.
4. Confirmar la audiencia y la protección del acceso, las integraciones y los registros del alojamiento. Tras autorizar una vista previa, comprobar instalación limpia, compilación remota, red y descargas con datos sintéticos. El build local por sí solo no demuestra que esa configuración remota funcione.

## Inventario propuesto para el futuro commit

75 rutas en total, 9 modificadas y 66 nuevas. Incluir las rutas explícitas tras revisar de nuevo el estado y el contenido preparado. El resumen normal de Git omite los archivos sin seguimiento.

### Modificados (9)

```text
src/App.css
src/App.tsx
src/components/Icon.tsx
src/components/Review.tsx
src/engine/hierarchy.ts
src/services/importXlsx.ts
src/services/review.ts
src/types/employee.ts
tests/chartPreview.test.tsx
```

### Código, scripts y pruebas nuevos (35)

```text
scripts/check-validator.mjs
scripts/create-validator-example.mjs
src/components/validator/CauseDetail.tsx
src/components/validator/DivisionTable.tsx
src/components/validator/Download.tsx
src/components/validator/Elements.tsx
src/components/validator/FileChecks.tsx
src/components/validator/TaskDetail.tsx
src/components/validator/Validator.tsx
src/components/validator/ValidatorSession.tsx
src/components/validator/divisions.ts
src/components/validator/language.ts
src/components/validator/model.ts
src/components/validator/tasks.ts
src/components/validator/validator.css
src/engine/fteValidation/context.ts
src/engine/fteValidation/diagnose.ts
src/engine/fteValidation/managers.ts
src/engine/fteValidation/records.ts
src/engine/fteValidation/structure.ts
src/engine/fteValidation/views.ts
src/engine/reviewIndexes.ts
src/exporters/fte/report.ts
src/exporters/fte/workbook.ts
src/services/formulaCache.ts
src/types/fteValidation.ts
tests/excelFidelity.test.ts
tests/exportCases.ts
tests/exportWorkbook.test.ts
tests/fteDiagnosis.test.ts
tests/ftePerformance.test.ts
tests/fteTrace.test.ts
tests/validatorDivisions.test.tsx
tests/validatorRedesign.test.tsx
tests/validatorUi.test.tsx
```

### Documentos y capturas referenciadas (31)

```text
docs/VALIDADOR_FTE_EXPORTACION.md
docs/VALIDADOR_FTE_FASE_2.md
docs/VALIDADOR_FTE_FASE_3.md
docs/VALIDADOR_FTE_FASE_4.md
docs/VALIDADOR_FTE_FASE_4_1.md
docs/VALIDADOR_FTE_FASE_4_2.md
docs/VALIDADOR_FTE_REDISENO.md
docs/VALIDADOR_FTE_REVISION_FINAL.md
docs/validador-4-1-detalle.png
docs/validador-4-1-movil.png
docs/validador-4-1-provisional.png
docs/validador-4-1-resumen.png
docs/validador-4-2-detalle.png
docs/validador-4-2-divisiones.png
docs/validador-4-2-movil.png
docs/validador-4-2-pendientes.png
docs/validador-4-2-resumen.png
docs/validador-detalle.png
docs/validador-divisiones.png
docs/validador-exportacion-filtrado.png
docs/validador-exportacion-pendientes-movil.png
docs/validador-exportacion-resumen.png
docs/validador-final-corregido.png
docs/validador-final-organigrama.png
docs/validador-rediseno-colaborador.png
docs/validador-rediseno-jefe.png
docs/validador-rediseno-movil.png
docs/validador-rediseno-pendientes.png
docs/validador-rediseno-provisional.png
docs/validador-rediseno-resumen.png
docs/validador-resumen.png
```

### Excluir del commit y conservar localmente (3)

```text
docs/validador-exportacion-movil.png
docs/validador-exportacion-relectura.png
docs/validador-exportacion-seleccion.png
```

Estas tres capturas sin enlaces muestran el flujo anterior. También quedan fuera `docs/Reporte_Pendientes_FTE.xlsx` y cualquier libro, presentación, salida de compilación, dependencia local, registro, configuración privada o archivo temporal. Git ignora `*.xlsx`, `*.pptx`, `dist` y `node_modules`. No forzar su inclusión. Revisar por separado cualquier archivo nuevo con otra extensión antes de añadirlo.
