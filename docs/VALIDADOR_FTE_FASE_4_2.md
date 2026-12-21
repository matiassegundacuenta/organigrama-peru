# Validador FTE · Fase 4.2

## Resultado

Recursos Humanos puede consultar **Divisiones → Ver detalle → Colaboradores pendientes de vincular**. Para cada persona se muestra el jefe directo, su división cuando la ficha se puede identificar y el motivo por el que aún no aparece bajo el jefe principal. La referencia de Excel y el motivo original del generador se consultan al desplegar el detalle de esa persona.

Se reprodujo el caso de **182 colaboradores, 180 vinculados y 2 pendientes**. El jefe provisional permite mostrar a los 180 vinculados. Las otras dos personas tienen jefes registrados en otras divisiones y sus líneas de reporte no llegan al jefe principal de su propia división. V2 las deja sin nivel local. RR. HH. debe confirmar dónde mostrarlas y conservar las relaciones correctas.

En esta muestra hay **cero fichas por corregir** y tres acciones en la división. Una corresponde al nombre del jefe provisional por confirmar y las otras dos a la ubicación de cada colaborador pendiente. El jefe provisional aporta cero FTE. Los avisos comunes a la empresa se muestran aparte.

## Cómo se usa

- **Casos** muestra quién necesita revisión, qué sucede y qué hacer. El detalle incluye el impacto en el organigrama, los datos faltantes y dónde corregirlos. Se conservan las observaciones, las recomendaciones originales, las referencias físicas y los códigos en apartados cerrados.
- **Divisiones** tiene cinco columnas. Se ordena primero por colaboradores pendientes y luego por acciones locales. **Ver detalle** abre el mismo tipo de panel lateral que los casos. Las listas empiezan cerradas y están paginadas.
- **Registros** permite filtrar por **Pendientes de vincular** en toda la hoja. El filtro es independiente de **Fichas por corregir** y **Campos por revisar**.
- Una relación válida puede pasar por otra división y llegar de nuevo al jefe principal. En ese caso el colaborador queda vinculado. Un nombre ambiguo requiere contrastar las fichas antes de atribuir una división al jefe.

## Criterios de lectura

| Dato | Qué cuenta |
| --- | --- |
| Registros | Filas evaluadas en la división, incluidas las rechazadas que pudieron leerse. |
| Total de colaboradores | Personas aceptadas que pertenecen a la división, según `scopeCount` de V2. Los jefes que solo se muestran como contexto no aumentan esta cifra. |
| Colaboradores vinculados | Valor `linkedCount` de V2 para la división completa. |
| Pendientes | Personas en `view.pending`. Se comprueba que vinculados más pendientes sea igual al total de colaboradores. Un guion indica que no hay recuento disponible. |
| Jefes no registrados por confirmar | Nombres distintos que el motor incluye en `missingNames`, mencionados en la división como jefe directo o de división y con efecto local. Las menciones repetidas no se suman. |
| Fichas por corregir | Filas de la propia división con datos obligatorios en blanco, DNI repetido o un problema de lectura verificable. Se mantiene el criterio de la fase 4.1. |
| Acciones pendientes | Casos críticos o por confirmar con origen en la división y efecto local. Un mismo caso se cuenta una vez por división. Los avisos informativos y las dependencias indirectas por sí solas no añaden acciones. |
| Avisos generales y de otras divisiones | Casos relacionados cuya corrección corresponde a otra división o cuya incidencia está fuera del organigrama local. Se consultan por separado. |

Las cifras de la parte superior corresponden a toda la hoja. Las de cada panel corresponden a la división seleccionada. El número de personas afectadas indirectamente por un jefe sin ficha puede superar el número de pendientes de vincular. V2 puede situar a esas personas bajo un jefe provisional.

| Estado mostrado | Criterio |
| --- | --- |
| Completa | V2 completa la vista y no hay observaciones propias que mostrar. Puede haber avisos generales. |
| Completa con observaciones | La vista está completa con jefe provisional o con avisos o acciones locales que no la impiden. |
| Por revisar | El diagnóstico de la vista indica `pending`. Puede faltar una confirmación o la ubicación de colaboradores. |
| Incompleta | El diagnóstico indica `incomplete`, por ejemplo ante una ficha rechazada o un jefe directo sin resolver. |
| Sin evaluar | No hay una vista con colaboradores aceptados para evaluar la división. |

**Por revisar** no implica que se pueda exportar. El indicador global de divisiones incompletas conserva la categoría `incomplete`. Las divisiones por revisar se consultan aparte. El generador mantiene la decisión sobre PowerPoint.

## Contraste con el generador

Se verificaron dos libros sintéticos independientes.

1. En Chrome se cargaron 184 filas de prueba. Operaciones tiene 182 colaboradores y Comercial y Servicios aportan una ficha cada una. **Equipo Luna** declara a **Líder Sur**, de Servicios. **Equipo Sol** declara a **Líder Norte**, de Comercial. Se comprobaron los dos nombres y sus jefes en la lista de pendientes de Organigramas y en el panel del validador. La vista de V2 mostró 180 vinculados.
2. En la matriz de 857 registros se reconstruyó por separado cada vista de V2 para contrastarla con el validador. Se compararon totales, identificadores internos de los pendientes y sus jefes, motivos originales y personas sin nivel. En el sector 9, las dos personas pendientes reportan a jefes de los sectores 7 y 6. Se verificaron las celdas de origen con columnas reordenadas.

| Sector sintético | Total | Vinculados | Pendientes | Estado |
| --- | ---: | ---: | ---: | --- |
| 1 | 1 | 1 | 0 | Completa |
| 2 | 32 | 31 | 1 | Incompleta |
| 3 | 12 | 12 | 0 | Completa |
| 4 | 24 | 24 | 0 | Completa |
| 5 | 94 | 84 | 10 | Incompleta |
| 6 | 36 | 24 | 12 | Por revisar |
| 7 | 51 | 47 | 4 | Por revisar |
| 8 | 213 | 213 | 0 | Completa |
| 9 | 182 | 180 | 2 | Por revisar |
| 10 | 142 | 142 | 0 | Completa |
| 11 | 13 | 13 | 0 | Completa |
| 12 | 27 | 27 | 0 | Completa |
| 13 | 26 | 26 | 0 | Completa con observaciones |
| 14 | 4 | 4 | 0 | Completa |
| **Total** | **857** | **828** | **29** | |

Los nueve casos nuevos también cubren el paso por otra división con retorno, un subordinado de una persona pendiente, una jefatura ausente, una ficha rechazada, la falta de jefe principal, una relación ambigua, una ubicación acordada distinta del jefe declarado, una observación general y la independencia de los filtros de presentación.

## Capturas de Chrome

![Tabla con las tres divisiones del libro de 184 filas](validador-4-2-divisiones.png)

![Detalle de Operaciones con las dos personas pendientes y sus jefes](validador-4-2-pendientes.png)

![Panel de división en una pantalla de 390 píxeles de ancho](validador-4-2-movil.png)

![Casos por revisar de la muestra mensual](validador-4-2-resumen.png)

![Detalle de un jefe no registrado con los apartados cerrados](validador-4-2-detalle.png)

## Integración y archivos

- `src/types/fteValidation.ts` y `src/engine/fteValidation/views.ts` conservan en la evaluación la lista de pendientes de la vista predeterminada de cada división. Se convierten los identificadores de V2 en filas de la hoja y se guarda el motivo original. Se reutiliza la evaluación existente. Abrir un panel no vuelve a leer el libro ni reconstruye el organigrama.
- En `src/components/validator/`, `language.ts` reúne los textos de las 26 reglas. `divisions.ts` y `model.ts` preparan la información por división. `DivisionTable.tsx`, `Validator.tsx`, `ValidatorSession.tsx`, `Elements.tsx`, `CauseDetail.tsx` y `validator.css` presentan los resultados.
- `tests/validatorDivisions.test.tsx` contrasta el diagnóstico con V2. `scripts/check-validator.mjs` prueba la interfaz completa y genera capturas con un perfil temporal.
- Los cambios se realizaron en `feat/validador-fte`. Se conservaron las fases anteriores, las 26 reglas, el generador, la contabilización FTE, la plantilla, las restricciones de exportación, el formato Excel y las dependencias.

## Verificaciones ejecutadas

| Comando | Resultado |
| --- | --- |
| `npm.cmd test` antes de los cambios | 288 pruebas aprobadas en 19 archivos. |
| `npm.cmd test` al finalizar | 297 pruebas aprobadas en 20 archivos. Se conservaron las 288 anteriores. |
| `npm.cmd run lint` | Sin errores. |
| `node_modules\.bin\tsc.cmd -p tsconfig.tests.json` | Sin errores. |
| `npm.cmd run build` | Compilación correcta. |
| `git diff --check` | Sin errores en las diferencias rastreadas. |
| `node scripts/check-validator.mjs --captures` | Recorrido de Chrome aprobado. Cinco capturas sintéticas. |

Se comprobó la apertura del panel con Enter, el uso de Tab, el cierre con Escape, el retorno del foco al botón inicial, la consulta de referencias y el filtro de pendientes. Se revisaron capturas de escritorio y de pantalla estrecha. La prueba no detectó solicitudes de red inesperadas de la página, mensajes de consola ni cambios de URL. Los almacenamientos local y de sesión terminaron vacíos.

En la última ejecución con 2.000 filas ya importadas, la entrada al validador hasta mostrar los indicadores tardó 139 ms y la búsqueda y apertura de un caso tardaron 14 ms. Son mediciones locales con automatización y el módulo ya cargado.

## Límites

El resumen usa el organigrama predeterminado de cada división con todos los niveles. Una selección de presentación adicional no sustituye esa referencia. Cuando V2 usa una ubicación local diferente, el detalle conserva por separado la declaración de Excel. La pertenencia, la identidad dudosa y la ubicación de personas pendientes requieren confirmación humana. Este panel no escribe cambios en el libro ni crea relaciones.

La comprobación visual se realizó en Chrome. Siguen pendientes las pruebas con otros navegadores, lector de pantalla y zoom al 200 %. Las exportaciones nuevas quedan fuera de esta fase.
