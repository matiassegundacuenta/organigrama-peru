# Reglas de negocio — borrador v0.1

## RN01–02. Datos e identidad
Encabezados originales y campos internos:
| Excel | TypeScript |
|---|---|
| Dni | id |
| Apellidos y Nombres | fullName |
| Division | division |
| Jefe de Division | divisionManager |
| Area | area |
| Jefe de Area | directManager |
| Puesto | position |

ID como texto, conservando ceros iniciales disponibles; no inferir dígitos perdidos. Leer valores con espacios recortados para validar sin alterar el nombre mostrado. Comparar encabezados/nombres ignorando mayúsculas, espacios redundantes y tildes. No usar coincidencias difusas automáticas ni seleccionar arbitrariamente homónimos. Detectar encabezados ausentes/repetidos y múltiples hojas compatibles (pedir selección); ignorar filas totalmente vacías. Validar identidad, cargo y clasificación; jefe vacío requiere revisión, excepto raíz explícitamente aprobada. No usar el nombre de hoja como fecha ni inventar el periodo.

## RN03. Jerarquía
Construir el grafo de toda la empresa antes de filtrar. El jefe directo proviene de Jefe de Area; resolver nombre normalizado a un único ID. Jefe de Division identifica a la gerencia y no sustituye automáticamente al jefe directo. No inferir por título de cargo, área o división. Conservar reportes entre áreas/divisiones y notificar. Las raíces corporativas y los líderes externos requieren aprobación. RN08 permite representar localmente una jefatura de división ausente. Mantener un único jefe jerárquico por empleado. Detectar ciclos, autorreportes y ramas afectadas; conservar datos originales, sin borrar filas silenciosamente.

## RN04–05. Niveles y agrupación
La raíz corporativa aprobada tiene nivel 1. Hasta nivel 3 nombre completo y cargo. Desde nivel 4, mostrar puesto y cantidad. Agrupar por mismo jefe directo, cargo normalizado y nivel; en filtros por área/división no mezclar empleados de distintos ámbitos. Contar IDs distintos; cargos diferentes no se fusionan. La agrupación es visual y no modifica el grafo. Si hay subordinados, preservar identidades y relaciones internamente; como propuesta inicial mantener cajas separadas de líderes con personal (puesto y cantidad 1 cuando aplique), evitando perder ramas; validar con RR. HH. Gerencias y áreas reinician por defecto en nivel 1 desde la raíz de vista. El jefe contextual de un área queda fuera de su numeración. Se puede elegir la numeración corporativa, que requiere niveles corporativos resueltos. Si falta la raíz local, la estructura queda pendiente.

## RN06. Reportes funcionales
Configurar por ID con autorización: jefe jerárquico local y jefe funcional regional (interno o externo aprobado). Línea sólida para jerarquía; punteada para función. La función no determina nivel ni duplica headcount. La base de siete columnas no distingue ambos; proponer configuración separada y versionada. Los ajustes de jerarquía local deben justificarse y revisarse al cargar un FTE nuevo; nunca sobreescribir cambios mensuales silenciosamente. No asignar relaciones funcionales por suposición. Configuración inicial ficticia o vacía.

## RN07. Anomalías
| Código | Situación | Acción |
|---|---|---|
| E001 | ID duplicado | Bloquear identidad conflictiva |
| E002 | Jefe no encontrado | Pendiente hasta validación/excepción |
| E003 | Nombre ambiguo | Pendiente, no resolver al azar |
| E004 | Autorreportes | Revisar si raíz aprobada |
| E005 | Ciclo | Bloquear rama afectada |
| E006 | Encabezado faltante/duplicado | Rechazar hoja |
| E007 | Campo obligatorio vacío | Reportar fila |
| E008 | Configuración funcional incompleta o desactualizada | Revisar |
| E009 | Reporte entre divisiones | Aviso; conservar relación |
| E010 | Jefe de división provisional | Aviso único de la gerencia recuperada, sin bloqueo |
Conservar todos los IDs válidos, incluso pendientes; distinguir registros válidos, pendientes y rechazados; si hay errores bloqueantes, impedir exportación de la estructura afectada como final. Un jefe aprobado externo no cuenta como empleado FTE.

## RN08. Vistas
Corporativa: raíz/raíces aprobadas y descendientes. Gerencia: líder de división identificado y sus relaciones reales; conservar subordinados de otras divisiones cuando corresponda. Área: filtrar por división + área, sin cambiar padres; incluir contexto de jefe externo al filtro sin contarlo como miembro del área. Si hay múltiples líderes o discrepancias entre clasificación y grafo, mostrarlo. Reportes directos vs todos, siempre mismo grafo base.

En gerencias se puede confirmar un superior común a las jefaturas identificadas siguiendo exclusivamente los vínculos de jefe directo. Se conserva el camino completo hasta ese superior y se excluyen sus otras ramas. «Reportes directos» sigue filtrando desde las jefaturas originales. El superior confirmado ocupa el nivel relativo 1. Los superiores del camino ajenos a la división son contexto de cantidad cero. Los subordinados de otra división se cuentan una sola vez si aparecen en el alcance visible. Ambos indican su división de origen.

La validación relativa evalúa toda la rama local incluso en modo directo. Los pendientes heredados desde fuera y la falta de jefe por encima de una jefatura de división identificada no impiden exportar. Se consultan en Cargar FTE → Ver incidencias del archivo. Una entrada de área sin jefe conocido sigue pendiente salvo que sea la propia jefatura de división. Ciclos internos, rechazos del ámbito, jefaturas sin resolver, raíces locales múltiples sin un superior común confirmado y miembros fuera de rama impiden exportar. E009 es informativa.

### Raíz provisional de gerencia

1. Evaluar toda la división normalizada, incluidos los pendientes, antes de limitar la profundidad. Cada fila debe declarar el mismo nombre no vacío en D según RN01–02. Una fila rechazada de esa división impide la recuperación.
2. Buscar el nombre en B en todo el FTE. Una ficha válida de cualquier división conserva su identidad, puesto, relaciones, recuento y superiores elegibles. Una coincidencia rechazada o ambigua impide considerar ausente al líder.
3. Solo si falta la ficha, comprobar que todas las cadenas de F acaben en un reporte directo explícito al nombre de D. Conservar los cruces existentes y excluir ramas que solo comparten el nombre del responsable. Una jefatura intermedia ausente deja una cadena sin verificar, aunque D sea unánime. Tampoco se admiten ciclos, ambigüedades, otros extremos, miembros fuera de rama ni otros bloqueos locales. Ante cualquier fallo se conserva la vista habitual completa o pendiente, sin recuperación parcial.
4. El líder provisional aporta cero FTE. Se muestra el nombre original de D y la función «Jefe de división», sin atribuir puesto oficial, DNI, área, superior o reporte funcional. Ocupa el nivel local 1. Sus reportes explícitos ocupan el 2 y los demás siguen sus vínculos originales y las agrupaciones de RN04–05. Si se solicitan niveles corporativos, se avisa que solo se conocen los locales.
5. Solo en la gerencia recuperada se sustituyen los E002 de esos reportes por un único E010. Se conservan E009 y las incidencias generales del archivo. La vista completa y la de reportes directos permiten exportar si toda la estructura local es válida y se cumplen los límites técnicos. Se cuentan los empleados visibles según RN08. Esta regla no afecta a la vista corporativa, las áreas ni las demás gerencias.

En cada reemplazo mensual se vuelve a comprobar la regla. Si el líder ya tiene ficha válida, se usa el registro real con su puesto y recuento habitual, sin E010 ni una segunda caja.

## RN09. Diseño
Referencia: plantilla corporativa autorizada; cajas rectangulares, niveles horizontales, líneas ortogonales, colores azules y encabezado. No usar logos/fotos reales sin autorización. Estilo inicial aproximado; confirmar colores y tipografía. En PowerPoint, ajustar toda la vista a una sola diapositiva. Los umbrales de legibilidad activan un aviso y permiten continuar. Se mantienen los bloqueos por integridad de la vista. Las relaciones funcionales se visualizan diferenciadas sin confundirlas con jerárquicas.

En vistas anchas se pueden combinar filas de responsables con una o varias columnas de reportes del mismo jefe. Cada columna lleva una línea lateral común con entradas individuales. La posición en una columna no cambia el nivel, la agrupación ni el jefe de ninguna persona. Ambas vistas web y el PowerPoint usan la misma distribución automática.

## RN10–12. Actualización, exportación, determinismo
Cada carga completa reemplaza el FTE vigente en memoria. Reconstruir desde cero, sin reutilizar conexiones antiguas. Exportar PPTX editable y XLSX de estructura/alertas según fase. Incluir contexto, fecha/periodo si lo proporciona el usuario, recuentos y estado. Mantener el orden estable por claves explícitas y configuración versionada; el mismo conjunto de filas en distinto orden debe producir la misma jerarquía y representación equivalente (no exigir bytes idénticos de PPTX). Verificar que los conectores editables permanezcan anclados al mover las cajas; si no es posible, declarar limitación.

## Validaciones pendientes de negocio
- Raíces corporativas y supervisores ausentes (externos, alias, errores).
- Reportes funcionales/regionales exactos, responsable de actualizar configuración.
- Agrupación de líderes con subordinados y recuento por filtros.
- Alcance exacto de cada vista, tratamiento de vacantes registradas, estilo final.
No sustituir estas decisiones por datos inventados. Probar con datos ficticios y validar con RR. HH. antes de uso real.
