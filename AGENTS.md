# Organigrama Perú — instrucciones para Codex

Aplicación web React + TypeScript + Vite para generar organigramas a partir de un FTE mensual. El usuario trabaja por fases. Idioma de interfaz, documentación y respuestas: español; identificadores de código: inglés.

## Antes de cada tarea
- Lee solo la sección pertinente de `docs/REQUIREMENTS.md`, `docs/BUSINESS_RULES.md` y `docs/ARCHITECTURE.md`; consulta estas fuentes cuando haya dudas.
- Implementa únicamente el alcance del prompt actual. No reconstruyas módulos existentes, no añadas dependencias ni rediseñes la interfaz sin necesidad.
- Conserva cambios ajenos. Si un requisito es ambiguo, deja una pregunta concreta o una opción explícita de configuración; nunca inventes relaciones de reporte.
- Usa datos totalmente ficticios. No busques, leas, copies, registres ni transmitas FTE reales, DNI, nombres reales, fotografías ni configuraciones corporativas privadas. No incluyas archivos privados en Git.
- La ejecución es determinista, local al navegador, sin IA, API externa, telemetría, backend ni almacenamiento persistente de nóminas.
- TypeScript estricto; evita any, lógica duplicada y dependencias innecesarias. Motor puro separado de UI, lectura de Excel y exportación.
- Ejecuta las comprobaciones pertinentes (tests cuando existan, npm run lint, npm run build). No afirmes que pasaron si no se ejecutaron. Reporta errores existentes por separado.
- Responde brevemente: cambios, archivos afectados, comandos/pruebas y pendientes. No pegues archivos completos en la respuesta.
- No publiques, hagas push ni crees commits sin autorización expresa. No desactives protecciones o cambies permisos globales.

## Orden de implementación
1. Tipos, importación y validación de Excel con pruebas ficticias.
2. Jerarquía, excepciones, niveles, filtros y agrupaciones.
3. Interfaz de carga y validación.
4. Modelo visual y layout, vistas navegables.
5. Exportación editable y validación.
No avances a una fase posterior sin solicitud explícita.
