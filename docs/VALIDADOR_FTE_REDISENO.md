# Validador FTE · Rediseño de la fase 4

La revisión se concentra en dos decisiones de Recursos Humanos. Primero, qué jefaturas requieren información o confirmación. Segundo, qué personas siguen pendientes en su organigrama y por qué. La rama de trabajo es `feat/validador-fte`.

## Uso local

Con las dependencias existentes, ejecute `npm.cmd run dev` desde el proyecto y abra la dirección local que indica Vite. En **Cargar FTE**, seleccione el archivo y la hoja compatible. Abra **Validador FTE**. La revisión incluye todas las divisiones de la hoja seleccionada, aunque se estuviera consultando una sola en Organigramas.

La cabecera muestra el nombre del archivo, los registros analizados y las divisiones revisadas. **Descargar Excel para completar** es un rótulo con la indicación «Próximamente». Carece de enlace, botón y controlador de descarga. El validador mantiene intacto el libro original.

- **Jefes faltantes o incompletos** muestra el nombre, las divisiones relacionadas, la información pendiente y qué hacer. El detalle especifica los campos y la ubicación real de las celdas.
- **Colaboradores sin vincular** muestra el nombre, la división, el jefe directo, el motivo y la acción. Se puede buscar por colaborador o jefe y filtrar por división. Los filtros mantienen los totales de la hoja.
- **Ver detalle** abre un panel lateral. Las referencias, personas, cadenas, declaraciones, evidencias y códigos permanecen cerrados. Los listados largos mantienen la paginación.
- **El nombre del archivo** despliega el resumen de aceptación, las observaciones y los controles para consultar divisiones y filas. Allí se conservan los hallazgos de las 26 reglas, incluidos los que quedan fuera de ambos listados. Una hoja sin fichas aceptadas muestra la advertencia correspondiente.

## Qué cuenta cada indicador

Los registros analizados son las filas evaluadas del diagnóstico, incluidas las rechazadas evaluables. Las divisiones revisadas corresponden a los nombres de división distintos del índice de la hoja. Una división sin fichas aceptadas se identifica en el detalle como «Sin evaluar». Estos totales describen la revisión del archivo y se mantienen separados del cálculo de FTE de V2.

### Jefes faltantes o incompletos

Se cuenta una tarea de revisión por nombre de jefatura normalizado, juntando las menciones de jefe directo y jefe de división en toda la hoja. Una división cuya jefatura sigue sin resolverse por declaraciones contradictorias o vacías puede aportar una decisión común para las celdas aún sin cubrir. La cifra indica revisiones pendientes. Solo algunas pueden terminar en altas.

| Situación | Acción que se presenta |
| --- | --- |
| Nombre ausente sin coincidencia dudosa | Confirmar pertenencia a Perú y necesidad de incorporación. El nombre está disponible en la mención. El detalle enumera los otros seis campos que se solicitarían si corresponde el alta. |
| Ficha existente incompleta o rechazada | Completar o contrastar únicamente los campos señalados en esa ficha. Se respeta la posición física de las columnas del libro. |
| Homónimos o posible errata | Comparar fichas o menciones. Se muestra una sugerencia si existe y las demás evidencias se conservan en el detalle. La semejanza por sí sola no asigna identidades. |
| Jefe registrado sin superior o con su propio nombre como jefe | Confirmar si es la autoridad principal en Organigramas o revisar el valor. Se respetan las confirmaciones de V2. |
| Jefatura externa confirmada | Mantener la referencia externa sin proponer una nueva ficha por esa mención. |

Se mantienen los siete campos originales de la plantilla. En el orden habitual son A DNI, B Apellidos y nombres, C División, D Jefe de división, E Área, F Jefe directo y G Puesto. Se muestran las referencias del DNI sin revelar su valor.

### Colaboradores sin vincular

Se cuenta cada fila propia aceptada una sola vez en la unión de dos conjuntos de la vista completa predeterminada de su división.

1. Personas que V2 incluye en `view.pending` por quedar fuera de la estructura principal.
2. Miembros propios de `view.nodes` con estado pendiente, bloqueado o sin nivel que no aparecían en la lista anterior.

Se excluyen los elementos de contexto y los de cantidad cero. Una mención de otra división, una advertencia corporativa o una dependencia indirecta por sí solas no añaden filas. Los colaboradores que V2 vincula correctamente a un jefe provisional quedan fuera de este listado. El panel conserva el jefe declarado, su división cuando se identifica, la eventual ubicación local distinta y el motivo original. Para una relación válida entre divisiones se pide confirmar la ubicación sin alterar el jefe.

**Diferencia entre estado y nivel.** Una persona que figura como su propio jefe puede recibir el nivel 1 en V2 y seguir pendiente. En esa prueba `view.pending` está vacío. El segundo conjunto permite encontrar a la persona y el panel indica el nivel asignado. El detalle de división conserva por separado las cifras originales de vinculados y pendientes de V2 y muestra estos otros casos. Los dos indicadores principales pueden compartir a una persona y no deben sumarse como una cifra de errores.

## Implementación y comprobación con V2

`src/engine/fteValidation/views.ts` conserva los estados al evaluar cada división mediante `buildOrganizationView`. `src/types/fteValidation.ts` describe los datos adicionales. Se reutilizan las relaciones, declaraciones y recorridos existentes. Las selecciones de área, presentación o reportes directos no reemplazan el resultado completo de la división.

En `src/components/validator/`, `divisions.ts` y `model.ts` enlazan las filas con las evidencias. `tasks.ts` agrupa solicitudes e indexa las observaciones por fila. `Validator.tsx`, `TaskDetail.tsx` y `FileChecks.tsx` presentan las dos tablas, el panel y la consulta secundaria. `CauseDetail.tsx` comparte la evidencia y el recorrido corporativo bajo demanda.

### Escenario obligatorio

Se usaron 184 filas ficticias en tres divisiones. Operaciones aporta 182 colaboradores. Comercial y Servicios aportan una ficha de jefe cada una. Los dos jefes registrados se confirmaron en V2 como autoridades sin superior. Antes de confirmarlos había tres revisiones de jefatura, una por el jefe ausente y dos por las fichas existentes con el jefe directo vacío. La confirmación deja **una jefatura faltante y dos colaboradores sin vincular**.

| Resultado en Operaciones | Revisión |
| --- | --- |
| 180 vinculados a Líder Delta | Una única consulta sobre el jefe provisional de cero FTE. Se conservan las 180 fichas. |
| Equipo Luna, sin nivel | Reporta a Líder Sur, de Servicios. Su línea de reporte no llega al jefe de Operaciones. Confirmar su ubicación. |
| Equipo Sol, sin nivel | Reporta a Líder Norte, de Comercial. Su línea de reporte no llega al jefe de Operaciones. Confirmar su ubicación. |

La prueba de Chrome abrió el organigrama y comprobó los dos nombres y jefaturas. En otra muestra, con 857 registros y 14 divisiones, coincidieron las 29 identidades pendientes de V2 y del validador. También se comprobó un vínculo válido entre divisiones que vuelve al jefe principal y queda fuera de ambos listados.

Se repitió la comparación de 120 vistas documentada en la [fase 3](VALIDADOR_FTE_FASE_3.md). La huella de importación, revisión y vistas con y sin confirmación coincidió con la referencia `d3f60d184c28bbe0770e1ba851eb81d17465e5427083f6b97a11de483e28e2e5`. Se conservaron el generador, sus reglas de exportación, la contabilización FTE, la plantilla PowerPoint y las dependencias.

## Verificación

| Comprobación | Resultado |
| --- | --- |
| `npm.cmd test` | 311 pruebas aprobadas en 21 archivos. Se conservaron las 297 anteriores y se añadieron 14 en `tests/validatorRedesign.test.tsx`. |
| `npm.cmd run lint` | Sin errores. |
| `node_modules\.bin\tsc.cmd -p tsconfig.tests.json` | Sin errores. |
| `npm.cmd run build` | TypeScript y compilación de producción correctos. |
| `git diff --check` | Sin errores en las diferencias rastreadas. |
| `git status --short --branch` | Rama `feat/validador-fte`. Se conservan los cambios locales acumulados y archivos sin seguimiento. |
| `node scripts/check-validator.mjs --captures` | Chrome local, perfil temporal, seis capturas sintéticas y recorrido completo aprobado. |

Las expectativas visuales de `tests/validatorUi.test.tsx` se actualizaron para comprobar el nuevo resumen, los estados vacíos y los datos trasladados al detalle del archivo. Se mantuvieron las comprobaciones de diagnóstico y recuentos.

El recorrido de Chrome cubrió uso de teclado, foco al cerrar, panel, filtros, referencias, paginación, cambio de hoja, reemplazo del archivo, confirmaciones, casos sin datos válidos y anchos de 390 a 1440 píxeles. Con 2.000 filas ya importadas se midieron 145 ms hasta mostrar el listado y 11 ms para la interacción con paginación, búsqueda y apertura. Son mediciones locales orientativas. La página no realizó solicitudes inesperadas ni emitió mensajes de consola. La URL permaneció sin datos y los almacenamientos local y de sesión terminaron vacíos.

## Capturas sintéticas

![Resumen de jefaturas de una hoja con dos divisiones](validador-rediseno-resumen.png)

![Panel con los campos necesarios si se confirma el alta](validador-rediseno-jefe.png)

![Una jefatura pendiente en la prueba de Operaciones](validador-rediseno-provisional.png)

![Dos colaboradores con jefes de otras divisiones](validador-rediseno-pendientes.png)

![Detalle individual y decisión de ubicación](validador-rediseno-colaborador.png)

![Consulta móvil a 390 píxeles](validador-rediseno-movil.png)

## Límites y cierre

La revisión corresponde a la hoja seleccionada. Las identidades dudosas, la pertenencia a la plantilla y la ubicación de equipos requieren confirmación humana. Un resultado sin tareas en ambos listados puede coexistir con otras observaciones del archivo. Se verificó Chrome con datos sintéticos. Quedan pendientes otros navegadores, lector de pantalla y zoom al 200 %. La descarga de Excel y la fase 5 quedan pendientes de aprobación.
