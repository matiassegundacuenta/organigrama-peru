# Validador FTE · Reporte de pendientes

**Descargar reporte de pendientes** genera [Reporte_Pendientes_FTE.xlsx](Reporte_Pendientes_FTE.xlsx) con un clic. El ejemplo enlazado usa exclusivamente datos sintéticos. Recursos Humanos decide qué información contrastar y cómo actualizar su maestro.

## Uso

1. En **Cargar FTE**, seleccione el archivo mensual y la hoja si hay varias compatibles.
2. Abra **Validador FTE**. Los apartados **Jefes faltantes o incompletos** y **Colaboradores sin vincular** conservan sus tablas y detalles.
3. Pulse **Descargar reporte de pendientes**. La descarga incluye todos los casos de la hoja analizada, aunque haya una búsqueda activa, se haya elegido una división o se esté viendo otra página.

El reporte es independiente. Contiene exactamente dos hojas y carece de fichas del maestro, gráficos, estadísticas o códigos técnicos. El archivo de trabajo sigue siendo el maestro de Recursos Humanos.

## Contenido del Excel

| Hoja | Columnas |
| --- | --- |
| Jefaturas por revisar | Nombre del jefe, división relacionada, problema detectado e información faltante o por confirmar. |
| Colaboradores sin vincular | Nombre del colaborador, división, jefe directo registrado, división del jefe, motivo de la desconexión e información o relación por revisar. |

Cada hoja comienza con encabezados blancos sobre azul oscuro, filtros sobre todo el rango y una fila de encabezados inmovilizada. Las columnas tienen anchos diferenciados, ajuste de texto y filas alternas. Si una sección carece de pendientes conserva solo sus encabezados y filtros.

- **Jefaturas.** Se utiliza la agrupación del validador. Las menciones de un mismo jefe en varias divisiones comparten una fila. Una jefatura ausente requiere verificar identidad y vínculo con Perú. Una ficha incompleta muestra los campos pendientes. La confirmación de un jefe principal se distingue de una ausencia de ficha. Los nombres parecidos y homónimos requieren verificación.
- **Colaboradores.** Se conserva una fila por colaborador propio identificado por V2. Se incluyen las ramas desconectadas, los casos sin nivel y los estados pendientes o bloqueados aunque tengan nivel. Los elementos externos de contexto y las jefaturas provisionales de cero FTE quedan fuera del recuento. Dos personas distintas pueden compartir nombre.
- **Relaciones entre divisiones.** Una jefatura de otra división por sí sola no genera una incidencia. Si la rama queda desconectada, el reporte pide confirmar la ubicación del equipo. Se conserva el jefe registrado en el Excel. La división queda vacía cuando la referencia es ambigua o no está disponible. Una ficha rechazada con coincidencia única puede aportar su división declarada sin validar el vínculo.

## Procesamiento local

El botón recibe las listas completas de `buildTasks` antes de aplicar filtros y paginación. El exportador recibe los resultados del diagnóstico. La sesión conserva el nombre del archivo y los datos de la revisión, sin retener el objeto `File` para la descarga. El maestro se lee al importar. La descarga no lo vuelve a abrir ni modifica sus celdas.

`src/exporters/fte/report.ts` selecciona las diez columnas del reporte. `src/exporters/fte/workbook.ts` crea un paquete XLSX nuevo en memoria mediante las utilidades CFB de la dependencia `xlsx` ya instalada. Los nombres y demás valores se escriben como texto literal, incluso si comienzan por signos de fórmula. Se omiten valores de DNI, filas ajenas a la revisión, fórmulas, metadatos y hojas auxiliares del origen. Puede aparecer la palabra DNI cuando sea un campo pendiente.

`Download.tsx` inicia la descarga mediante una URL local temporal y la libera después. El proceso no envía archivos ni datos a servidores. Se retiraron la selección de altas, la edición del paquete original, la ampliación de tablas y filtros del maestro y los cambios de formato o de filas en la base. Se mantienen la importación, las 26 reglas, el cálculo FTE, la generación V2 y PowerPoint.

## Pruebas y resultados

Se conservaron las 311 pruebas anteriores al exportador, incluida la cobertura de diagnóstico y generación. Se adaptó la expectativa visual del botón. Las 20 pruebas del exportador sustituido cubrían la edición y reimportación de una copia del maestro. Se reemplazaron por 15 pruebas de reporte independiente en `tests/exportWorkbook.test.ts`. Los ensayos históricos de fidelidad de Excel se conservan en `tests/excelFidelity.test.ts`.

| Verificación | Resultado |
| --- | --- |
| `npm.cmd test` | 326 pruebas aprobadas en 22 archivos. |
| `npm.cmd run lint` | Sin errores. |
| `node_modules\.bin\tsc.cmd -p tsconfig.tests.json` | Sin errores. |
| `npm.cmd run build` | Compilación de producción correcta. |
| `git diff --check` | Sin errores en los cambios rastreados. |
| `node scripts/check-validator.mjs --captures` | Descargas reales en Chrome, verificación de contenido y capturas de escritorio y móvil. |

- **Integridad.** Se compararon los bytes de entrada y las fichas en memoria antes y después de descargas repetidas. Permanecieron idénticos, incluida la marca regional. El importador rechazó el reporte como base FTE por tener encabezados de informe.
- **Coherencia.** En la muestra de 857 registros y 14 divisiones coincidieron los 29 pendientes con V2. En la división de 182 personas hubo 180 vinculados a la referencia provisional, una sola jefatura por revisar y dos colaboradores sin vincular. Se verificaron ambos jefes y sus divisiones.
- **Filtros y paginación.** Con una sola persona visible entre cinco y con una búsqueda sin resultados, Chrome descargó exactamente las mismas filas que en la vista inicial. Desde la segunda página de una muestra de 2.000 personas se obtuvieron 2.000 nombres sintéticos distintos. También se descargó un reporte sin pendientes.
- **Privacidad.** En Chrome se comprobaron ausencia de solicitudes inesperadas de la página, mensajes de consola y cambios en la URL. Los almacenamientos local y de sesión terminaron vacíos. El reporte contiene nombres y relaciones laborales y debe compartirse solo con las personas autorizadas.
- **Microsoft Excel de escritorio 16.0, Windows.** Se abrió el ejemplo con automatización local, en modo de solo lectura y con macros deshabilitadas. Excel reconoció las dos hojas y sus filtros en A1:D4 y A1:F9. Se comprobaron los encabezados, el ajuste de texto, los anchos y la ausencia de fórmulas. El ejemplo tiene tres jefaturas y ocho colaboradores pendientes. No se ha probado en otras aplicaciones de escritorio.

## Ejemplo y capturas

El ejemplo está en `docs/Reporte_Pendientes_FTE.xlsx`. Git excluye los archivos XLSX. Para reproducirlo cuando no exista, ejecute `node scripts/create-validator-example.mjs` con Node 24. El script utiliza `tests/exportCases.ts` y conserva cualquier archivo existente en esa ubicación.

![Descarga directa desde el validador](validador-exportacion-resumen.png)

![Una persona visible por filtro y cinco incluidas en la descarga](validador-exportacion-filtrado.png)

![Vista móvil del reporte de pendientes](validador-exportacion-pendientes-movil.png)
