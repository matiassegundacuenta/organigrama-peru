# Validador FTE · Fase 4

## 1. Resumen ejecutivo

Recursos Humanos puede abrir **Validador FTE** después de cargar el Excel mensual. La pantalla muestra las causas que requieren atención, los campos que debe revisar y la ubicación de los datos en el libro. Al cambiar de módulo se mantiene la misma carga. Al sustituir el archivo o cambiar de hoja se reinician las decisiones y los filtros.

La implementación está en `feat/validador-fte`. Se conservaron las fases anteriores. Las 281 pruebas pasaron. Las capturas y verificaciones se hicieron con registros ficticios. Las dos descargas previstas siguen pendientes.

## 2. Arquitectura de integración

1. `App` mantiene la sesión y descarta respuestas tardías mediante un número de carga. `openXlsx` conserva en memoria el selector de hojas compatibles cuando hay varias. Seleccionar otra hoja extrae sus filas del libro abierto. `importXlsx` mantiene su contrato para los consumidores anteriores.
2. `Review` comparte el resultado de `reviewSheet` y su grafo con el generador. React conserva la revisión mientras sigan vigentes la hoja y las raíces aprobadas. Cambiar la selección tentativa de raíces no equivale a confirmarla.
3. `ValidatorSession` carga el motor al entrar en el módulo. Muestra el estado de procesamiento y usa `diagnoseReview` para hojas procesadas o `diagnoseFte` para resultados previos, incluida la selección pendiente. Una extensión no admitida se informa antes de la lectura. El diagnóstico se asocia al objeto de revisión vigente. Una revisión nueva invalida la anterior.
4. `buildModel` prepara textos de búsqueda y proyecciones por división a partir de `FteDiagnosis`. `filterCauses` solo filtra y ordena esas filas. Cambiar de módulo conserva el panel ya calculado. La identidad de la carga reinicia el componente al cambiar de hoja o archivo.
5. `CauseDetail` usa las solicitudes, evidencias e impactos del motor. `pathFor` se invoca al pulsar **Ver cadena**. No hay un segundo cálculo de jerarquía ni un mecanismo adicional para aprobar raíces.

## 3. Archivos creados y modificados

| Archivos de esta fase | Función |
| --- | --- |
| `src/App.tsx`, `src/App.css` | Navegación, sesión, cambio de hoja y reinicio de carga. |
| `src/services/importXlsx.ts` | Selección de hojas en memoria y compatibilidad de la entrada anterior. |
| `src/components/Review.tsx`, `src/components/Icon.tsx` | Integración con la revisión y los iconos corporativos. |
| `src/components/validator/ValidatorSession.tsx`, `Validator.tsx` | Ciclo de evaluación, estados, resumen, filtros, incidencias, divisiones y registros. |
| `src/components/validator/model.ts`, `Elements.tsx`, `CauseDetail.tsx`, `validator.css` | Proyecciones, etiquetas, paginación, detalle y estilos adaptables. |
| `tests/chartPreview.test.tsx`, `tests/validatorUi.test.tsx` | Expectativa actualizada del menú y once pruebas nuevas. |
| `scripts/check-validator.mjs` | Prueba de navegador con Chrome, Vite y Node, sin instalar paquetes. |
| `docs/VALIDADOR_FTE_FASE_4.md` y `docs/validador-*.png` | Informe y tres capturas sintéticas. |

El estado de Git incluye también los archivos pendientes de las fases 2 y 3. No se tocaron las dependencias, la plantilla ni los exportadores.

## 4. Funcionalidades implementadas

- Seis indicadores globales muestran registros evaluados, personas afectadas únicas, nombres de líderes sin ficha que requieren confirmación, causas críticas, causas pendientes y divisiones afectadas. **Ver todos los indicadores** separa fichas, menciones, observaciones, identidades sin verificar y registros sin evaluar.
- Las incidencias se agrupan por causa. Se pueden buscar nombres, jefaturas, divisiones, áreas, tipos y campos. Hay filtros combinables de severidad, división y tipo, orden por prioridad o por impacto y una acción para limpiar filtros.
- El detalle distingue datos ausentes, correcciones y confirmaciones. Muestra hoja, fila física, columna, celda, encabezado original y valor disponible. Ante una ficha inexistente se identifica la columna conocida sin inventar una fila. Los DNI se ocultan.
- Se separan afectados directos e indirectos, declaraciones de jefatura y filas sin identidad verificable. El impacto en cada vista y los códigos técnicos se consultan en apartados independientes.
- **Divisiones** contabiliza a cada persona verificada en su división de origen. Una causa compartida puede figurar en varias divisiones. El enlace **Consultar** abre las incidencias de la división. **Registros** permite revisar el estado prioritario de cada fila.
- La interfaz contempla ausencia de carga, archivo ilegible, encabezados incorrectos, selección pendiente, hoja sin registros, rechazo total, lectura parcial, revisión sin correcciones y búsqueda sin coincidencias.

## 5. Diseño de la interfaz

Se conserva la navegación azul, la tipografía y la iconografía de la aplicación. Se priorizan los indicadores y la lista de acciones. Los controles usan etiquetas, foco visible, botones nativos y secciones desplegables. En paneles estrechos se reorganizan los filtros y cada fila se presenta en bloque.

| Señal | Interpretación |
| --- | --- |
| Rojo con alerta | Hay un error crítico que requiere corrección. |
| Amarillo con reloj | Se requiere confirmación humana. |
| Azul con información | La observación aporta contexto, por ejemplo una relación válida entre divisiones. |
| Verde con marca de verificación | El registro evaluado está libre de incidencias. |
| Gris con guion | Faltan datos para evaluar. |

El estado estructural se expresa como completo, incompleto, recuperado por excepción, pendiente de confirmación o sin evaluar. La severidad general y el bloqueo de una vista se muestran por separado.

## 6. Capturas con datos sintéticos

Las tres imágenes se generaron en Chrome a 1440 × 990 con `Simulado.xlsx` creado en memoria. La muestra contiene diez filas y dos divisiones.

![Indicadores y primeras acciones de Recursos Humanos](validador-resumen.png)

![Detalle de una jefatura ausente y sus referencias de origen](validador-detalle.png)

![Estado estructural de las dos divisiones](validador-divisiones.png)

## 7. Ejemplos de incidencias

| Caso sintético | Acción para Recursos Humanos |
| --- | --- |
| Líder Delta aparece en F3 y F4 de Mensual. Afecta a dos personas directas y dos indirectas. | Revisar la escritura y confirmar la pertenencia. Si corresponde incorporarlo y falta su ficha, completar una única fila. Las menciones no acreditan una identidad. |
| Equipo Zeta tiene el puesto vacío en G7. | Completar la ficha existente. La fila rechazada se identifica aparte de las personas verificadas. |
| Líder Faro carece de jefe directo. | Corregir la referencia o, si es autoridad máxima, confirmar la raíz en Organigramas. |
| Un nombre coincide con varias fichas. | Contrastar las filas antes de elegir la identidad correcta. El validador no elige una por similitud. |
| Una jefatura pertenece a otra división. | Conservar el enlace válido y revisar separadamente su impacto en cada vista. |

## 8. Resultados de pruebas

| Comprobación ejecutada | Resultado |
| --- | --- |
| `npm.cmd test` antes de integrar | 270 pruebas en 18 archivos. |
| `npm.cmd test` al finalizar | 281 pruebas en 19 archivos, todas aprobadas. |
| `npm.cmd run lint` | Correcto. |
| `node_modules\.bin\tsc.cmd -p tsconfig.tests.json` | Correcto. |
| `npm.cmd run build` | Compilación de producción correcta. |
| `node scripts/check-validator.mjs --captures` | Recorrido de Chrome aprobado con las tres capturas. |
| `git diff --check` | Sin errores en las diferencias rastreadas. |
| `git status --short --branch` | Rama `feat/validador-fte`, con cambios locales de las fases anteriores y la actual. |

Se mantuvieron los 270 casos originales. Uno exigía exactamente dos botones de navegación. Se actualizó para exigir los tres destinos autorizados y se conservó la comprobación de que no aparezcan accesos ajenos al alcance.

Las once pruebas nuevas cubren navegación y estados iniciales, selección del libro, agrupación, búsquedas, filtros, indicadores, evidencia física, DNI, fichas rechazadas, raíces, registros limpios, etiquetas y paginación. Para probar una lista literalmente vacía se proporcionó al componente un diagnóstico sintético sin causas. En el recorrido real con una estructura válida el motor conserva una observación informativa de raíz aprobada. Se verificó el registro verde y la ausencia de correcciones pendientes.

Chrome ejercitó los tres módulos, teclado con Tab y Enter, archivo inválido, hoja vacía, rechazo total y parcial, búsqueda sin resultados, limpieza, filtros, orden, apertura de detalle, campos faltantes, afectados, cadena, paginación, divisiones, confirmación de raíz, cambio de hoja en ambos sentidos y reemplazo de archivo. Se comprobó el reinicio de filtros y la desaparición de datos del caso anterior. El detalle abierto no desbordó el ancho de página a 1366, 1100, 1024, 820 y 390 píxeles.

## 9. Verificación de privacidad

El navegador abre el archivo y mantiene la sesión en memoria. La aplicación no reescribe el Excel. La búsqueda se realiza en el cliente y excluye el identificador de la ficha. Las claves de agrupación se usan internamente. Los datos no se pasan como parámetros de navegación.

La prueba observó las solicitudes de la página durante el recorrido. Solo admitió lecturas GET al servidor local de recursos, sin consultas ni marcadores sintéticos del archivo. No detectó mensajes de consola ni excepciones en la página. La URL permaneció igual y los almacenamientos local y de sesión terminaron vacíos. La prueba de duplicados comprobó la ocultación del identificador. Las capturas contienen exclusivamente la muestra ficticia. El perfil temporal de Chrome se elimina al terminar la prueba.

## 10. Verificación de rendimiento

En una ejecución local de la compilación de producción, con 2.000 filas ficticias ya importadas y una jefatura ausente compartida, transcurrieron **141 ms** desde la entrada al validador hasta detectar los indicadores en el DOM y **9 ms** para buscar y desplegar la causa. Las cifras incluyen la automatización y el sondeo del DOM. El motor ya se había descargado. Son observaciones de esta máquina y este caso, sin garantía para otros equipos o topologías.

Se presentan ocho causas por página, doce registros o divisiones y listas de detalle de ocho elementos o cinco evidencias físicas. Se comprobó que se puede pasar a la segunda página de afectados. La prueba de renderizado limitó una lista de 3.000 elementos a ocho iniciales. El diagnóstico sigue siendo síncrono una vez cargado el motor. Los filtros reutilizan el resultado y el índice de búsqueda.

## 11. Protección del generador V2

Se compararon antes y después las filas importadas, los hallazgos, la revisión y **120 vistas sobre 857 registros sintéticos** con y sin raíz aprobada, con reportes directos y completos, para ámbitos corporativo, nacional, de división y área. La huella SHA-256 de la serialización coincidió en ambas ejecuciones.

`d3f60d184c28bbe0770e1ba851eb81d17465e5427083f6b97a11de483e28e2e5`

Se mantuvieron las reglas de conteo, la clasificación de externos, el grafo, la plantilla y las restricciones de exportación. El cambio de archivo u hoja descarta también los superiores seleccionados. Las decisiones de la carga actual se gestionan en V2. La comprobación estructural no autoriza por sí sola la exportación a PowerPoint.

## 12. Limitaciones pendientes

- La pertenencia a Perú, la identidad ambigua y el alta de una ficha requieren validación humana. La interfaz indica la acción y no registra decisiones de afiliación ni edita el Excel.
- El resumen evalúa los ámbitos predeterminados del motor. Los filtros de presentación y superiores opcionales de una vista particular siguen en Organigramas. El usuario debe comprobar allí el resultado concreto.
- La prueba de teclado y anchos de pantalla es parcial. Quedan pendientes la validación humana con lector de pantalla, zoom y otros navegadores. No se certifica conformidad integral de accesibilidad.
- Las descargas del reporte y del Excel para completar están identificadas como futuras. No se implementaron botones de descarga ni exportadores.

## 13. Procedimiento de validación manual

Los siguientes pasos permiten repetir la revisión y ampliar las comprobaciones de accesibilidad pendientes.

1. Desde la raíz del proyecto, ejecutar `npm.cmd run dev` y abrir la dirección local indicada. Si Vite ya está activo, reutilizar esa sesión. Entrar sin archivo al validador y utilizar **Cargar FTE**.
2. Usar exclusivamente un libro ficticio con dos hojas compatibles. Incluir una jefatura sin ficha, dos reportes directos, un reporte indirecto y una ficha sin puesto. Seleccionar la primera hoja.
3. Abrir el diagnóstico. Comparar los indicadores con el Excel, buscar sin tildes, cambiar filtros y ordenar por impacto. Verificar que los indicadores no cambien. Limpiar filtros.
4. Abrir cada causa. Contrastar hoja, encabezado y dirección. Revisar afectados y **Ver cadena**. Confirmar que la ficha rechazada solo requiera corregir sus campos y que el DNI no se exponga.
5. Abrir **Divisiones**, consultar una de ellas y revisar el filtro aplicado. En **Registros**, comparar los estados y el número de filas.
6. En **Organigramas**, elegir **Corporativa**, abrir **Opciones avanzadas** y confirmar exclusivamente una autoridad máxima ficticia. Volver al diagnóstico y verificar el cambio. Cambiar de hoja, regresar y sustituir el archivo. Comprobar que no sobrevivan filtros, detalles ni decisiones anteriores.
7. Repetir con un archivo inválido, una hoja con solo encabezados y otra con todas las fichas rechazadas. Verificar la explicación y la ausencia de un resultado verde.
8. Con teclado, recorrer los controles en ambas direcciones, usar Enter y Espacio y comprobar el foco. Con lector de pantalla, verificar etiquetas, resultados, encabezados y expansión. Probar zoom al 200 % y revisar que el contenido siga siendo legible.
9. Para repetir la prueba automatizada, ejecutar `npm.cmd run build` y `node scripts/check-validator.mjs` con Node 24 y Chrome instalado. Puede indicarse el ejecutable en `CHROME_PATH`. El argumento opcional `--captures` regenera las tres capturas con la muestra sintética.

## 14. Propuesta para la fase 5 · Reporte de incidencias

Previa aprobación, definir con Recursos Humanos el alcance del reporte, el formato, los campos permitidos y la identificación de filtros aplicados. Se propone generar localmente un archivo independiente con resumen, causas, acciones, evidencia y afectados relacionados mediante referencias propias del reporte. Excluir DNI completos y mantener diferenciados los datos por completar y los que requieren confirmación.

Verificar la conciliación de totales, la trazabilidad de celdas, el tratamiento de texto que Excel podría interpretar como fórmula y la apertura del archivo generado. Conservar intactos el original y el exportador de PowerPoint. La plantilla de Excel para completar queda como entrega independiente sujeta a aprobación.
