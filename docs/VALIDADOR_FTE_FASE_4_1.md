# Validador FTE · Fase 4.1

## Resultado

El botón **Ver** abre un panel lateral con la persona o jefatura, las divisiones afectadas, el problema principal, una recomendación, los campos pertinentes y los recuentos de afectados directos e indirectos. La tabla mantiene su posición. El panel ocupa el ancho disponible en pantallas pequeñas.

Las referencias de Excel, las listas de personas, las declaraciones de jefatura de división, las filas sin identidad verificable, la evidencia adicional y los códigos comienzan cerrados. El resumen del impacto está visible y los efectos por vista se pueden desplegar. Cada cadena se consulta con **Ver cadena** dentro de la lista correspondiente. Al cerrar y volver a abrir se restablece el resumen.

Las celdas repetidas se agrupan por hoja y dirección en **Referencias y celdas del Excel**. **Evidencias adicionales** conserva las observaciones originales, sus recomendaciones y sus respectivas referencias, incluso si comparten celda. Las listas extensas de personas, filas candidatas, sugerencias, celdas, observaciones y vistas conservan la paginación. Se mantienen ocultos los valores de DNI.

## Auditoría de las cifras

La coincidencia entre personas afectadas y registros analizados puede ser correcta. En el caso sintético de la hoja **Provisional**, dos personas reportan a Líder Delta y tres dependen de una de ellas. Las cinco fichas son aceptadas. Una única jefatura sin ficha afecta a toda la rama. La vista de Operaciones se recupera con una referencia provisional de cero FTE y la vista Corporativa sigue incompleta.

| Registros analizados | Fichas por corregir | Líderes sin ficha por confirmar | Personas afectadas indirectamente | Divisiones incompletas | Divisiones con observaciones |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 5 | 0 | 1 | 3 | 0 | 1 |

El resumen ampliado mantiene el total original de cinco personas afectadas únicas, dos directas y tres indirectas. En la segunda muestra, **Mensual**, hubo diez registros analizados, una ficha por corregir, un nombre de líder por confirmar, cinco afectados indirectos, una división incompleta y dos con observaciones.

La auditoría revisó `context.ts`, `structure.ts`, `managers.ts`, `views.ts` y `diagnose.ts` del motor. Las causas azules por sí solas no añaden personas al conjunto de afectados directos. Una referencia válida entre divisiones puede añadir divisiones con observaciones. Si una rama queda sin ubicación local, el motor puede emitir además una solicitud de confirmación independiente. Las afectaciones indirectas se propagan por los vínculos efectivos. Se mantienen las 26 reglas y todos sus resultados.

## Definiciones de los indicadores principales

| Indicador | Unidad y criterio |
| --- | --- |
| Registros analizados | Filas cuyo estado es distinto de gris, según `metrics.evaluated`. Incluye fichas rechazadas si sus datos permiten evaluarlas. |
| Fichas por corregir | Filas existentes evaluadas con evidencia propia de campos obligatorios vacíos (V03), DNI duplicado (V04) o error de lectura o fórmula sin resultado verificable (V24). Cada número de fila cuenta una vez. En un duplicado se incluyen todas las filas por conciliar, sin decidir cuál debe conservarse. |
| Líderes sin ficha por confirmar | Nombres normalizados distintos que el motor considera candidatos a una ficha previa confirmación, según `metrics.missingLeaderNames`. Una mención repetida cuenta una vez. La identidad y la pertenencia a Perú siguen pendientes. Los posibles errores de escritura o coincidencias externas que el motor excluye del alta requieren contraste. |
| Personas afectadas indirectamente | Personas verificadas que dependen de una causa en su cadena, según `metrics.indirect`. El cálculo global retira a quienes también figuran como directos en alguna causa. Una afectación indirecta por sí sola no suma una ficha por corregir. |
| Divisiones incompletas | Divisiones distintas cuya vista predeterminada recibe el estado estructural `incomplete`. Se separan los estados `pending`, `recovered`, `complete` y `not-evaluated`. Se usa la categoría que asigna el motor, incluso si una vista pendiente también tiene la marca interna de incompletitud. |
| Divisiones con observaciones | Unión de divisiones normalizadas asociadas a las causas de cualquier severidad, según `metrics.divisionsWithIssues`. Incluye las informativas, las recuperadas con observaciones y las que tienen restricciones. No se suman los dos indicadores de divisiones. |

El criterio de **Fichas por corregir** es una proyección de la interfaz. Una jefatura por confirmar, una referencia ambigua o un ciclo requieren determinar qué dato debe cambiar. Contar todas las fichas vinculadas como erróneas atribuiría un defecto a personas cuya información puede ser correcta. En **Registros** se pueden filtrar las fichas por corregir, los campos por revisar y el impacto indirecto. Los filtros mantienen intactos los indicadores globales.

## Indicadores ampliados

| Grupo | Criterio |
| --- | --- |
| Importados, aceptados y rechazados | Filas importadas y resultados de la revisión vigente. Los registros sin identidad verificable se contabilizan aparte del conjunto de personas verificadas. |
| Lectura parcial y sin evaluar | Filas con problemas de lectura y filas grises, respectivamente. Pueden coincidir y no deben sumarse. |
| Personas directas y afectadas únicas | Unión de los directos y unión de directos e indirectos, respectivamente. Una persona puede aparecer en varias causas. Los recuentos de cada panel son locales a esa causa. |
| Menciones y jefes con ficha incompleta | Referencias registradas por el motor en los campos de jefatura y filas de líderes existentes con datos pendientes o rechazados, respectivamente. |
| Otras fichas con campos por revisar | Filas evaluadas que tienen solicitudes de datos o contraste con número de fila y quedan fuera de **Fichas por corregir**. No se cuentan campos condicionales de una ficha aún inexistente. |
| Causas y observaciones | Cada causa agrupada cuenta una vez por su severidad principal, crítica, pendiente o informativa. Las observaciones cuentan todas las incidencias originales asociadas. |
| Divisiones declaradas, pendientes y recuperadas | Divisiones del índice de la revisión y conteos de vistas de división con estado `pending` o `recovered`, respectivamente. |
| Registros sin incidencias | Filas con estado verde del motor. Una observación azul puede existir en una ficha válida. |

## Prioridad, acción y estructura

La columna **Datos** conserva la severidad global. **Qué hacer** indica la acción de Recursos Humanos y muestra los campos de alta solo como condicionales cuando falta una ficha. El impacto se deriva de los efectos que el motor atribuye a la causa en cada vista. Una vista puede estar incompleta por una causa distinta.

El orden inicial sitúa primero las causas críticas sin recuperación local, después las pendientes, luego las recuperadas localmente sin otro bloqueo de división para esa causa y por último las informativas. Dentro de cada grupo se priorizan las acciones de RR. HH. y el número de personas. La opción **Mayor impacto** antepone el número de afectados. La recuperación local no elimina el aviso general ni oculta una restricción corporativa. El generador conserva la decisión sobre la exportación.

## Capturas de Chrome

Las imágenes provienen de libros sintéticos creados en memoria. Se conservaron las capturas de la fase 4.

![Resumen ejecutivo de la hoja Mensual](validador-4-1-resumen.png)

![Panel lateral al abrir una causa](validador-4-1-detalle.png)

![Vista local recuperada y restricción corporativa de la misma causa](validador-4-1-provisional.png)

![Panel a 390 píxeles de ancho](validador-4-1-movil.png)

## Verificación

| Comprobación | Resultado |
| --- | --- |
| `npm.cmd test` antes del cambio | 281 pruebas aprobadas. |
| `npm.cmd test` al finalizar | 288 pruebas aprobadas en 19 archivos. Se conservaron las 281 y se añadieron siete. |
| `npm.cmd run lint` | Sin errores. |
| `node_modules\.bin\tsc.cmd -p tsconfig.tests.json` | Sin errores. |
| `npm.cmd run build` | Compilación correcta. |
| `git diff --check` | Sin errores en las diferencias rastreadas. |
| `node scripts/check-validator.mjs --captures` | Recorrido de Chrome aprobado con perfil temporal y cuatro capturas. |

Las pruebas nuevas cubren el caso de una división entera afectada, la recuperación local con restricción corporativa, los cruces válidos de división, la deduplicación por fila, las decisiones pendientes, la presentación de evidencia y el orden de revisión.

Chrome comprobó apertura con Enter, foco inicial, navegación con Tab, apertura de una sección, cierre con Escape, retorno al botón de origen y reapertura con las secciones cerradas. También se probaron filtros, campos por corregir, cadenas, consulta de la segunda página de evidencias y de afectados, raíces de V2, sustitución de carga y cambio de hoja. Se comprobó que el panel y la página no desbordaran horizontalmente con una cadena abierta a 1366, 1100, 1024, 820 y 390 píxeles.

En la última ejecución con 2.000 filas ya importadas, la entrada al diagnóstico hasta detectar los indicadores tardó 138 ms. La búsqueda y apertura del panel tardaron 11 ms. Los tiempos incluyen automatización local y se midieron con el módulo ya descargado. La prueba no detectó solicitudes inesperadas de la página, mensajes de consola ni cambios de URL. El almacenamiento local y de sesión terminó vacío.

## Archivos y límites

Se actualizaron `src/components/validator/Validator.tsx`, `CauseDetail.tsx`, `model.ts` y `validator.css`, junto con `tests/validatorUi.test.tsx` y `scripts/check-validator.mjs`. Se añadieron este informe y las cuatro capturas. La rama de trabajo es `feat/validador-fte`. Los cambios de las fases anteriores permanecen en el árbol de trabajo.

La verificación de accesibilidad cubre el recorrido descrito en Chrome. Queda pendiente la comprobación con lector de pantalla, otros navegadores y zoom al 200 %. Los casos de identidad, pertenencia y autoridad requieren criterio humano. Esta fase no modifica el motor, el generador V2, las dependencias, la contabilización FTE ni las reglas de exportación. La fase 5 sigue pendiente de aprobación.
