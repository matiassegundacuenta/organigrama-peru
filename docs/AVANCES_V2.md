# Registro de implementación en mejora/organigramas-v2

Base local 0972df5, coincidente con main y origin/main local al inicio. Sin cambios previos. No se consultó ningún archivo privado. Pruebas exclusivamente sintéticas. Node 26.15, TypeScript 6.0.3, React 19.3.1, Vite 8.4.4, Vitest 5.1.2, XLSX 0.20.3 y PptxGenJS 4.0.1.

## 1. Diagnóstico verificado

`npm.cmd test` pasó 178 pruebas en 10 archivos. Después, las cinco reproducciones en `tests/scope.test.ts` fallaron. La selección incluía cada nombre de D, recorría descendientes sin delimitar C, evaluaba entradas de área antes del contexto y descartaba íntegramente la recuperación provisional ante un cruce sin retorno.

Recorrido revisado en src: services/importXlsx → engine/validation → services/review → engine/hierarchy y functionalReports → engine/organizationView → layout/visualModel y layoutOrganization → components/OrganizationChart y exporters/powerPointLayout y powerPoint. La importación ya mapea encabezados y conserva texto. El índice global ya conserva rechazados y detecta ciclos.

Pendientes al cierre de fase 1: identidad y validación, ámbitos, resumen nacional, presentación y exportación, matriz y cierre.

## 2. Identidad y validación verificadas

En engine/organizationView, issueImpacts y localPlacements y types/functionalReports y organizationView se comprueba D excluyendo solo al candidato, se separan efectos locales y se revalida el lote opcional de ubicaciones contra F, división, identidad, versión, duplicados y ciclos. Se conserva el grafo original. Pasaron 52 pruebas de importación, jerarquía y reportes funcionales, tres de scope (elección, rivalidad y ubicación) y tsc -b. Las otras tres reproducciones siguen pendientes para la fase 3.

## 3. Ámbitos verificados

engine/organizationView, types/organizationView, components/OrganizationChart y tests/scope, organizationView, provisionalLeader, hybridCases y powerPoint. Pasaron 186 pruebas y tsc -b. COR-003/004 sustituyen expectativas de conteo de ajenos. COR-005 deja el contexto confirmado por encima de N1, por lo que las pruebas de geometría de N4 con superior piden niveles corporativos explícitos. COR-008 mide desde el contexto común. COR-010/012 conservan fragmentos antes ocultos y siguen bloqueando casos inválidos. Se comprobaron ciclos, dos salidas con retorno y filtros consecutivos. Pendientes las fases 4 a 6.

## 4. Dirección y resumen verificados

engine/hierarchy y organizationView, types/hierarchy y organizationView, components/OrganizationChart, tests/national, review y hierarchy. Pasaron tsc -b y 189 pruebas. COR-013 exige que E004 siga consultable tras aprobar una raíz, por eso dos expectativas ahora incluyen el aviso. Se verificaron el bloqueo sin aprobación, la separación del equipo nacional y el vínculo funcional sin efecto jerárquico. Pendientes presentación, XLSX con estilos, PowerPoint y matriz.

## 5. Presentación y PowerPoint verificados

Cambios en services/importXlsx, engine/validation, hierarchy y organizationView, types/employee, hierarchy, organizationView y visualModel, config/chartDesign, layout/visualModel, components/Review, ChartCanvas, OrganizationChart y CSS, exporters/powerPoint. Se activó cellStyles y se comprobó el relleno de los siete campos. Se preservan las marcas al revalidar raíces. Se adaptó tests/powerPoint al texto visible Provisional (COR-009), manteniendo la exclusión de la clave interna. tests/regional genera OOXML en memoria. Se corrigió la creación de filas vacías para cumplir la firma de SheetJS. Pasaron 76 pruebas específicas y tsc -p tsconfig.tests.json, configuración estricta nueva que incluye src y tests. Pendiente fase 6 con matriz, navegador y controles finales.

## 6. Aceptación y entrega

Pruebas añadidas en `tests/matrixCases.ts`, `tests/matrix.test.ts`, `tests/styledWorkbook.ts`, `tests/regional.test.tsx`, `tests/national.test.ts` y `tests/scope.test.ts`. Se actualizaron REQUIREMENTS, BUSINESS_RULES y ARCHITECTURE en docs. La revisión final reforzó el bloqueo de ciclos aun con aprobación, la separación de hermanos con enlace funcional entre sí, la explicación del impacto de E009, el aviso de hoja sin estilos y la estabilidad de las claves visuales.

| Corrección | Causa y solución aplicada |
|---|---|
| COR-001 | Un superior ausente podía aparecer como segunda raíz por D. Se corta la dependencia por encima del líder resuelto y se conserva E002 general. |
| COR-002 | Las columnas no explican discrepancias con una lámina. F se conserva por defecto. Solo una ubicación explícita, versionada y revalidada modifica la copia de la gerencia. |
| COR-003 | El recorrido descendente incluía equipos ajenos. El conjunto propio sale de C o C + E, incluidos pendientes. |
| COR-004 | El contexto podía contar en la gerencia receptora. Cada identidad se representa una vez y cada referencia aporta cero. |
| COR-005 | El superior externo podía desplazar N1 y ampliar ramas. Se conserva E009 y solo el camino opcional confirmado, sin cambiar N1. |
| COR-006 | Los cambios de raíz y marcas confundían los grupos. Se cuentan saltos reales y se separan responsables, áreas locales y marcas incompatibles. |
| COR-007 | Se admitía todo valor de D como raíz. Solo se exceptúa la fila del candidato y se rechazan rivales. G13 y G14 conservan 26 y 4 propios. |
| COR-008 | Se contaban entradas de área antes del contexto. Un responsable común produce una raíz de cero FTE. |
| COR-009 | Se omitían los rellenos y la identificación visual. Se comparten etiquetas, paleta, leyenda y trazados editables. |
| COR-010 | Un intermedio ausente podía dejar personas invisibles. Se conservan la rama, el motivo y el bloqueo. |
| COR-011 | El recorte perdía puentes o arrastraba ramas hermanas. Se retienen los tramos externos necesarios y solo la jefatura inmediata sin retorno. |
| COR-012 | La recuperación era íntegra o se descartaba. Ahora se admite la previsualización demostrada con salidas externas verificadas. Las ausencias injustificadas siguen impidiéndola. |
| COR-013 | Aprobar una raíz borraba E004 y podía ocultar E005. Se conserva el aviso y se impide cortar ciclos entre personas. |
| COR-014 | Faltaba una selección de directivos. Se identifican por división y se separan plantilla, referencias provisionales y enlaces sin confirmar. |

### Evidencia sintética

- Matriz conjunta XLSX en memoria con 857 propios, 13 líderes registrados, 79 en N2, 272 en N3, 462 en N4+ y 31 salidas estrictas. De 29 cruces directos registrados, 7 están sobre líderes y 22 debajo. A estos últimos se suman 7 indirectos y 2 supervisores ausentes para explicar las 31 salidas. Se comprobaron por separado 14 rellenos completos.
- G05 pasa de 82 estrictos a 84 vinculados y 10 pendientes. Una variante autorizada deja 93 vinculados y una ausencia. G09 muestra 180 vinculados y 2 pendientes. La variante con dos supervisores desconocidos no obtiene E010. G08 reconcilia 176 hojas por jefe y puesto. Se compararon las identidades de los 14 ámbitos con las filas de origen.
- Chrome sin ventana, perfil temporal independiente y servidor local de prueba. Tras una desconexión del entorno restringido se completó la prueba de dos meses ficticios, el reemplazo de provisional por registrado, incidencias generales, selección, ambas profundidades, bloqueo de autorreporte, área, presentación, descarga PPTX y resumen nacional. Se retiraron los perfiles, la descarga y el guion temporales.
- XML de PPTX sintéticos verificado en memoria para una lámina, formas nativas, textos, tamaños, geometría, colores y rutas. Se comprobó la ausencia de identificadores de prueba en el paquete y el rechazo de exportación directa cuando había pendientes.
- Resultado final de `npm.cmd test`: 215 pruebas en 14 archivos. Pasaron `npm.cmd run build`, `npm.cmd run lint` y `node_modules\.bin\tsc.cmd -p tsconfig.tests.json`. Sin instalaciones, cambios de paquetes, commits, publicaciones ni cambios en main.

### Revisión manual pendiente, de menor a mayor dificultad

1. Con ejemplos ficticios, revisar una gerencia de cuatro propios y un área con tres propios más una referencia. Confirmar nombres, cargo, nivel y leyenda.
2. Cambiar de mes y comprobar E010, aprobación de raíz, pendientes y bloqueo incluso al filtrar a directos.
3. Revisar visualmente en PowerPoint de escritorio una vista sencilla y otra densa. Editar texto y mover una caja. Las rutas son formas independientes y pueden requerir ajuste manual.
4. Antes de uso real, RR. HH. debe cotejar el periodo de las fuentes y confirmar autoridades, ubicaciones locales alternativas, vínculos funcionales y marcas como verde o SSC. La paleta es una propuesta. Las diferencias gráficas o numéricas no autorizan reasignaciones. No hubo validación con archivos reales.
