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

App conserva en memoria un mapa de división normalizada a ID del superior confirmado. Review comprueba cada selección contra el grafo vigente al cambiar el archivo o las raíces. Si deja de ser válida, se avisa y se usa la vista original mientras la selección sea inválida. Se puede restablecer incluso si desaparece la división. No se conservan vínculos de cargas anteriores.

organizationView separa los descendientes de las jefaturas originales del camino contextual hasta el superior. Calcula los niveles y estados locales sin escribir en HierarchyResult. La lista de incidencias de vista y el total de las restantes se derivan del mismo grafo y la configuración funcional. visualModel calcula los saltos de línea de las notas de procedencia para pantalla y PowerPoint.

## Orden técnico
Entrada XLSX -> normalización -> validación -> grafo completo -> vista/agrupación -> layout -> pantalla/exportación.
El motor debe funcionar independientemente del navegador mediante funciones puras. Las pruebas verifican IDs, relaciones y conteos, sin necesidad de UI. Ordenación estable y configuración explícita. No mezclar grafo y colocación. Aplazar biblioteca visual y exportadores hasta su fase.
Comprobar temprano en la fase de exportación la viabilidad de conectores PPTX editables y anclados, paginación y texto; documentar limitaciones y no fingir editabilidad.

## Seguridad
Usar solo fixtures sintéticos en PC personal y repositorio. No copiar FTE, plantillas originales con datos reales ni transcripciones a la carpeta de desarrollo. Si se requieren activos corporativos, usar recursos aprobados por TI y almacenarlos según política. Excluir archivos privados y .env en .gitignore; no publicar ni hacer push sin autorización. Alojamiento estático corporativo, acceso autorizado y prueba de privacidad antes de implantación.
