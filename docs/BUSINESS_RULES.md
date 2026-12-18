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
La raíz corporativa aprobada tiene nivel 1. Hasta nivel 3 nombre completo y cargo. Desde nivel 4, mostrar puesto y cantidad. Agrupar por mismo jefe directo, cargo normalizado, nivel y marca regional compatible; en filtros por área/división no mezclar empleados de distintos ámbitos. Contar IDs distintos; cargos diferentes no se fusionan. La agrupación es visual y no modifica el grafo. Si hay subordinados, preservar identidades y relaciones internamente; como propuesta inicial mantener cajas separadas de líderes con personal (puesto y cantidad 1 cuando aplique), evitando perder ramas; validar con RR. HH. Gerencias y áreas reinician por defecto en nivel 1 desde la raíz de vista. La jefatura contextual única de área ocupa el nivel local 1 con cero FTE. Confirmar un superior de gerencia mantiene el nivel 1 del líder local. Se puede elegir la numeración corporativa, que requiere niveles corporativos resueltos. Si falta la raíz local, la estructura queda pendiente.

## RN06. Reportes funcionales
Configurar por ID con autorización: jefe jerárquico local y jefe funcional regional (interno o externo aprobado). Línea sólida para jerarquía; punteada para función. La función no determina nivel ni duplica headcount. La base de siete columnas no distingue ambos; proponer configuración separada y versionada. Los ajustes de jerarquía local deben justificarse y revisarse al cargar un FTE nuevo; nunca sobreescribir cambios mensuales silenciosamente. No asignar relaciones funcionales por suposición. Configuración inicial ficticia o vacía. Una ubicación alternativa requiere una entrada explícita en `localPlacements`, con división, empleado propio o jefe externo inmediato, jefe vigente esperado y nuevo jefe propio. Revalidar el lote en cada carga. Un fallo de alcance, vigencia, unicidad o ciclo conserva F y genera E008 para la gerencia. Una ubicación cambia solo la jerarquía local y nunca implica una relación funcional.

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
| E008 | Configuración de ubicación o funcional incompleta o desactualizada | Revisar |
| E009 | Reporte entre divisiones | Aviso; conservar relación |
| E010 | Jefe de división provisional | Aviso único de la gerencia recuperada, sin bloqueo |
Conservar todos los IDs válidos, incluso pendientes; distinguir registros válidos, pendientes y rechazados; si hay errores bloqueantes, impedir exportación de la estructura afectada como final. Un jefe aprobado externo no cuenta como empleado FTE.

## RN08. Vistas
- **Corporativa** conserva la estructura completa. E004 queda visible incluso para una raíz aprobada, como aviso sin enlace. Sin aprobación exige revisión. Una aprobación nunca corta un ciclo entre personas (E005).
- **Por gerencia** incluye los registros válidos de C. Resolver D por identidad única en el índice global, incluidos los rechazos. Solo se permite que discrepe la propia fila del candidato. Dos candidatos válidos, homónimos o declaraciones contradictorias impiden elegir por frecuencia. Para una sola ficha comprobar su D y la validez de la raíz. F sigue determinando las ramas.
- **Por área** exige C y E. Incorporar los jefes de entrada antes de contar las raíces. Con varios responsables sin enlace demostrado se mantienen los fragmentos y se bloquea la exportación.
- **Estructura directiva Perú** reúne las raíces aprobadas y los líderes identificables, sin duplicar identidades ni expandir equipos. Mostrar los enlaces F comprobados entre ellos, las jefaturas sin enlace confirmado y las divisiones pendientes. Distinguir directivos representados de plantilla nacional válida. Ninguna cuota determina personas ni tipos de enlace.

Seguir F desde los propios y conservar los tramos externos con retorno, incluso de varios saltos. Una referencia cuenta cero FTE. Si falta la unión, conservar la rama y su jefe inmediato en «Pendientes de vinculación». No incluir el resto de equipos ajenos. El superior opcional de gerencia solo añade contexto comprobado. Un E002 por ausencia o E009 por encima de N1 queda disponible en la revisión general y no impide exportar una vista local completa. Bloquear ante ciclo relevante, autorreporte pendiente, rechazos locales, ambigüedad, ubicación pendiente o configuración inválida del ámbito.

Antes de agrupar o filtrar, propios = vinculados + pendientes sin solapamiento. Los directos son propios a un salto de la raíz y los indirectos a dos o más, conservando saltos por contexto. El filtro directo conserva la raíz y el primer salto sin promover reportes. Los totales del ámbito, FTE visibles, referencias, rechazos y cajas se presentan por separado. La validación del ámbito completo sigue vigente en ambos filtros.

### Raíz provisional de gerencia

1. Evaluar toda la división normalizada, incluidos los pendientes, antes de limitar la profundidad. Cada fila debe declarar el mismo nombre no vacío en D según RN01–02. Una fila rechazada de esa división impide la recuperación.
2. Buscar el nombre en B en todo el FTE. Una ficha válida de cualquier división conserva su identidad, puesto, relaciones, recuento y superiores elegibles. Una coincidencia rechazada o ambigua impide considerar ausente al líder.
3. Solo si falta la ficha, exigir un extremo F explícito hacia el nombre de D. Recuperar las cadenas demostradas, incluidos los retornos. Si las únicas excepciones salen a responsables registrados inequívocos sin ubicación local, mantener la previsualización y bloquear la exportación. Una mayoría sola es insuficiente. Un intermedio ausente, un ciclo relevante, una identidad ambigua, la falta de evidencia o un bloqueo adicional impiden la recuperación. Mostrar los fragmentos verificables.
4. El líder provisional aporta cero FTE. Se muestra el nombre original de D y la función «Jefe de división», sin atribuir puesto oficial, DNI, área, superior o reporte funcional. Ocupa el nivel local 1. Sus reportes explícitos ocupan el 2 y los demás siguen sus vínculos originales y las agrupaciones de RN04–05. Si se solicitan niveles corporativos, se avisa que solo se conocen los locales.
5. Solo en la gerencia recuperada se sustituyen los E002 de esos reportes por un único E010. Se conservan E009 y las incidencias generales del archivo. La vista completa y la de reportes directos permiten exportar si toda la estructura local es válida y se cumplen los límites técnicos. Se cuentan los empleados visibles según RN08. En el resumen nacional la jefatura provisional se indica sin conexión presunta.

En cada reemplazo mensual se vuelve a comprobar la regla. Si el líder ya tiene ficha válida, se usa el registro real con su puesto y recuento habitual, sin E010 ni una segunda caja.

## RN09. Diseño
Convención propuesta para la aplicación (pendiente de confirmación visual). Líder #355B9B, persona #3D7295, grupo #739BC2, contexto #929292, acento regional #F5D76E. Rotular Contexto, Regional y Provisional de manera combinable. La marca regional procede del relleno sólido FFFF00 en los siete campos mapeados, con o sin alfa. Una marca parcial o ilegible genera un aviso acotado. El amarillo nunca determina jefe, país ni vínculo secundario. Confirmar el significado de verde y SSC con RR. HH.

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
