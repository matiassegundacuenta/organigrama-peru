# Arquitectura — v0.1

## Stack y límites
React + TypeScript + Vite, CSS, ESLint (plantilla inicial), Git. SheetJS CE para XLSX desde fuente oficial verificada, Vitest para pruebas, React Flow (@xyflow/react) para navegación, ELK.js para layout, PptxGenJS para PowerPoint. Instalar dependencias solo cuando una fase las necesite, revisar licencias y fijar versiones mediante package-lock.json. No backend, Redux, Tailwind, Docker ni IA en MVP. No enviar datos a servicios externos ni persistirlos por defecto.

## Estructura objetivo (crear según necesidad)
- src/types: Employee, HierarchyEmployee, ValidationIssue, configuración, modelo visual.
- src/services: importación XLSX, selección de hoja, esquema y filas.
- src/engine: normalización, validación, grafo, niveles, reportes, filtros, agrupación.
- src/config: reglas configurables con ejemplos ficticios; sin configuración real.
- src/layout: distribución y modelo visual independiente de React.
- src/components, src/pages, src/styles: carga, validación, navegación visual, exportación.
- src/exporters: pptx, xlsx.
- tests/fixtures y tests: casos ficticios y pruebas.
- docs y AGENTS.md: referencia de alcance.
- README.md: instrucciones reales de ejecución y limitaciones.

## Contratos conceptuales
Employee: id, fullName, division, divisionManager, area, directManager, position (strings).
HierarchyEmployee: referencia al original, managerId y nivel (nullable), reportes directos/indirectos, estado. Separar relaciones funcionales y entidades externas; no usar IDs inventados como si fueran DNI.
ValidationIssue: código, severidad, fila/id, descripción y estado; evitar registrar información personal en logs.
VisualModel: nodos (id estable, etiqueta, tipo persona/grupo/contexto, miembros, nivel, posición, dimensiones), aristas (origen, destino, tipo jerárquica/funcional y ruta). El modelo visual es compartido entre React Flow y PPTX. El grafo original nunca se altera por layout.

Review conserva los filtros y las raíces en memoria entre Cargar FTE y Organigramas. Cada carga crea una nueva instancia de Review. App conserva en memoria un mapa de división normalizada a ID del superior confirmado. Review comprueba cada selección contra el grafo vigente al cambiar el archivo o las raíces. Si deja de ser válida, se avisa y se usa la vista original mientras la selección sea inválida. Se puede restablecer incluso si desaparece la división. No se conservan vínculos de cargas anteriores.

organizationView separa los descendientes de las jefaturas originales del camino contextual hasta el superior. Calcula los niveles y estados locales sin escribir en HierarchyResult. La lista de incidencias de vista y el total de las restantes se derivan del mismo grafo y la configuración funcional. visualModel calcula los saltos de línea de las notas de procedencia para pantalla y PowerPoint.

En gerencia, `findRoots` distingue la ausencia en el índice global de nombres de una entrada ambigua o rechazada. Para un único nombre ausente en D, `provisionalRoot` consulta `affectedById`, que `hierarchy` propaga por los vínculos de F. Cada cadena de la división debe terminar en un E002 que declare exactamente ese nombre normalizado en F. Solo se copian los empleados de esos extremos para asignarles el identificador local. Las demás relaciones, la configuración funcional y la revisión general siguen usando los datos originales.

`assembleView` comprueba la cobertura de las ramas y los bloqueos de la vista completa antes de aplicar «Reportes directos». Si falla, se descarta la propuesta y se construye la vista habitual. Si se acepta, se excluyen localmente esos E002 y se añade E010 después de calcular el total de incidencias generales. El nodo `ProvisionalLeader` tiene identificador determinista por división y responsable sin colisiones con los ID del FTE o jefes funcionales externos, lista de miembros vacía, cantidad cero, función separada del puesto y nivel corporativo nulo. `visualModel` lo representa con la caja de líder habitual y enlaza los reportes por su clave local. Ningún estado provisional se guarda entre cargas.

## Orden técnico
Entrada XLSX -> normalización -> validación -> grafo completo -> vista/agrupación -> layout -> pantalla/exportación.
El motor debe funcionar independientemente del navegador mediante funciones puras. Las pruebas verifican IDs, relaciones y conteos, sin necesidad de UI. Ordenación estable y configuración explícita. No mezclar grafo y colocación. Aplazar biblioteca visual y exportadores hasta su fase.
El botón y el exportador comparten powerPointLayout. Calcula una escala uniforme a partir del modelo completo y sus rutas, reserva el marco, el título y el resumen, y centra la vista en una diapositiva 16:9. El aviso de legibilidad es independiente de los errores técnicos y de integridad. PptxGenJS genera cajas con texto y trazados editables sin anclajes automáticos.

## Distribución híbrida

1. `layoutOrganization` envía los árboles únicos de varias generaciones directamente al motor híbrido. ELK conserva la distribución de filas simples legibles y calcula los desfases entre raíces en vistas con varias entradas. `layoutHorizontal` sigue disponible como referencia. El ajuste compartido con PowerPoint es `min(1222 / ancho, 605 / alto, 1.25)` para el lienzo de 1280 × 720. El tamaño físico del papel y el zoom de la pantalla quedan fuera de la decisión.
2. `compactLayout` recorre exclusivamente las relaciones jerárquicas visibles. La profundidad empieza en 1 en cada raíz visible, incluido el superior contextual. Un responsable es una caja con hijos visibles. En cada rama se reservan espacios independientes para responsables y terminales. Se prueban una fila, listas verticales y columnas equilibradas según la altura acumulada. Las cajas de responsables se alinean por arriba y la más alta determina el inicio de los equipos de esa fila.
3. Desde las hojas hacia arriba se calcula el rectángulo completo de cada alternativa. Por altura disponible se conserva el menor ancho ponderado por el coste visual. Se muestrean hasta 64 planes por rama y se evitan los productos cartesianos de hijos. La puntuación final divide la escala entre 1 más los costes de organización y desequilibrio de aspecto. Los pesos de `compactLayout.ts` priorizan conservar la fila de responsables y las listas terminales manejables. También se consideran los huecos, la longitud de la barra y la cantidad de ramales. El procedimiento es determinista y no garantiza el óptimo global.
4. Solo si la fila de responsables por sí sola necesita una escala inferior a 0,40 se permite evaluar columnas de equipos completos. Esta alternativa recibe una penalización mayor en las dos primeras generaciones. Una columna nunca mezcla responsables y terminales. Cada columna de hermanos comparte un ramal lateral con entradas independientes por la izquierda. Las columnas unitarias reciben la línea por arriba. `functionalRoutes` busca un camino punteado libre directo, por un lateral o por los bordes de las ramas hasta el ancestro común. Sin ancestro común utiliza el margen superior. Pueden coincidir segmentos de varios reportes funcionales en vistas densas.
5. React Flow en ambos modos y el exportador consumen las mismas coordenadas y polilíneas del modelo. La altura en pantalla no define niveles. La exportación conserva una forma editable por relación visual, aun cuando varias compartan tramos.

### Separaciones y contenido

`chartSpacing` en `src/config/chartDesign.ts` centraliza las distancias en píxeles del modelo.

| Elementos | Distancia |
|---|---:|
| Hermanos en columna | 20 |
| Terminales en fila o columnas del mismo equipo | 36 |
| Equipos independientes | 68 |
| Responsable y equipo desde la tercera generación | 44 |
| Dos primeras transiciones jerárquicas | 48 |
| Tronco lateral y cajas terminales | 18 |
| Holgura mínima del eje de una ruta respecto de cajas ajenas | 6 |
| Margen exterior de cajas, incluido el espacio para el tronco | 26 |

La caja de referencia mide 224 × 70 px para dos líneas. Cuando una fila de hojas excedería el ancho útil al zoom legible, `visualModel` mide las líneas ya envueltas, incluidas las notas, y ajusta el ancho uniforme entre 184 y 224 px. Conserva 12 px de relleno horizontal por lado y reserva hasta 8 px adicionales para diferencias de medición. El relleno vertical pasa de 14 a 9 px por lado, con 21 px por línea. El exportador deduce el relleno vertical de la altura real y el número de líneas. No se reducen las fuentes base ni se eliminan etiquetas.

### Verificación y comparación

Las pruebas en `tests/hybridCases.ts`, `distributionCases.ts`, `distribution.test.ts`, `visualModel.test.ts`, `chartPreview.test.tsx` y `powerPoint.test.ts` usan estructuras sintéticas. Para repetir la comparación con ELK y medir la versión actual sobre los patrones corporativos, ejecutar desde PowerShell en la raíz del proyecto.

```powershell
$env:LAYOUT_REPORT = '1'
npm.cmd test -- tests/powerPoint.test.ts -t 'compara ELK' --disableConsoleIntercept
npm.cmd test -- tests/powerPoint.test.ts -t 'exporta la distribución corporativa' --disableConsoleIntercept
Remove-Item Env:LAYOUT_REPORT
```

El informe mide el modelo en píxeles y lee en el XML los puntos de cada línea de texto de las cajas, incluidas las notas. Excluye título y pie. La medición de prueba usa 8 px por carácter para ambos algoritmos. Las columnas `standardMin` y `standardMedian` expresan los puntos equivalentes a 13⅓ × 7½ pulgadas antes del redondeo y del límite de 1 pt. La mejora porcentual es `100 × (escala nueva / escala anterior − 1)`.

La siguiente referencia compara el motor híbrido inicial medido antes de modificarlo con la segunda iteración. Las cuatro parejas usan el mismo papel de 13⅓ × 7½ pulgadas. La tercera prueba exige una sola columna de seis personas y la integrada deja los equipos en paralelo. Ambas decisiones cuestan más escala que la simple ampliación de espacios.

| Caso | Dimensiones px | Escala | Fuente mínima pt | Mediana pt | Distancia entre ramas px | Responsables apilados | Tiempo ms |
|---|---|---|---|---|---|---|---|
| A · 81 personas | 1604 × 762 → 1748 × 672 | 0,762 → 0,699 | 8,57 → 7,86 | 8,855 → 8,125 | 16 → 68 | 0 → 0 | 31,83 → 0,35 |
| B · 49 personas | 1304 × 612 → 960 × 696 | 0,937 → 0,869 | 10,54 → 9,78 | 10,895 → 10,105 | 40 → 68 | 0 → 0 | 32,02 → 0,21 |
| C · 13 personas | 794 × 504 → 488 × 728 | 1,200 → 0,831 | 13,50 → 9,35 | 13,95 → 9,66 | 40 → 68 | 0 → 0 | 32,02 → 0,065 |
| Integrado · 141 personas | 1940 × 1020 → 3008 × 752 | 0,593 → 0,406 | 6,67 → 4,57 | 6,895 → 4,725 | 16 → 68 | 2 → 0 | 32,02 → 0,36 |

En los cuatro casos la distancia mínima entre cajas pasó de 16 a 20 px. Ambas versiones tuvieron cero solapamientos y cero relaciones atravesando cajas ajenas. `tests/distributionMetrics.ts` mide la distancia mínima entre los rectángulos de ramas hermanas si al menos una tiene subordinados. Cuenta como apilado al responsable situado por debajo de la caja de otro responsable del mismo jefe. En A, la caja desplazada era terminal. Los tiempos son medianas locales de 15 llamadas a `layoutOrganization` tras tres de calentamiento en Node, sin renderizado ni exportación. Incluyen la espera asíncrona de ELK cuando se utiliza. Los archivos de la comparación local se guardaron en `tests/ejemplos-hibrido-v2.local/`, excluida de Git.

## Seguridad
Usar solo fixtures sintéticos en PC personal y repositorio. No copiar FTE, plantillas originales con datos reales ni transcripciones a la carpeta de desarrollo. Si se requieren activos corporativos, usar recursos aprobados por TI y almacenarlos según política. Excluir archivos privados y .env en .gitignore; no publicar ni hacer push sin autorización. Alojamiento estático corporativo, acceso autorizado y prueba de privacidad antes de implantación.
