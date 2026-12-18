# Requerimientos — borrador v0.1

## Objetivo
Permitir a People & Culture de ManpowerGroup Perú cargar un FTE completo mensual y generar organigramas consistentes, con mínima intervención manual. El motor no usa IA. El mismo archivo, versión y configuración producen la misma estructura.

## Alcance
- RF01–06: cargar XLSX, validar encabezados y filas, identificar colaboradores y jefaturas, construir jerarquías, informar duplicados y anomalías.
- RF07–09: vistas corporativa, gerencia/división, área y Estructura directiva Perú; alcance de reportes directos o todos los descendientes.
- RF10–13: niveles 1–3 con nombre y puesto; desde nivel 4 puesto y cantidad; reportes funcionales/regionales configurados con líneas punteadas.
- RF14–15: presentación corporativa coherente, navegación, zoom y filtros; legibilidad.
- RF16: PPTX editable con cajas, texto y conectores en una sola diapositiva 16:9. Avisar si el ajuste reduce la legibilidad y permitir la descarga de vistas completas dentro de los límites técnicos.
- RF17–18: Excel jerárquico y resumen/alertas (segunda prioridad). Columnas: ID empleado, nombre, cargo, ID y nombre del jefe directo, división, área, nivel y estado de validación. Indicadores: líder, total, reportes directos e indirectos, profundidad, recuentos por área y anomalías.
- RF19–20 (futuro): comparación entre meses y fotografías de líderes. Historial, SharePoint, backend y autenticación de aplicación se evalúan después; el alojamiento y acceso corporativo requieren aprobación de TI antes de producción.

## Flujo
- **Cargar FTE** valida automáticamente el Excel mensual tras seleccionar la hoja compatible. Muestra el resumen y «Ver incidencias del archivo». «Ver organigramas» abre la vista por gerencia en la primera visita.
- **Organigramas** actualiza el gráfico y la validación local al cambiar la vista, la gerencia, el área o el alcance. «Ver detalles» muestra las incidencias de la selección. Una estructura incompleta bloquea «Exportar PowerPoint (.pptx)».
- Al navegar se conservan el archivo y las selecciones. Para usar niveles corporativos, abrir «Opciones avanzadas», buscar y confirmar las raíces. «Cambiar raíces» permite revisarlas. El reemplazo del archivo reinicia las raíces y los filtros.

## Aceptación
- Procesa XLSX con los siete campos de BUSINESS_RULES.md sin depender del nombre mensual de hoja.
- No inventa personas, vacantes ni dependencias; no muestra DNI en organigramas.
- Una jerarquía estable, sin duplicar empleados, con recuentos comprobables.
- En Organigramas → Por gerencia, elegir la gerencia, abrir «Opciones avanzadas», seleccionar el líder superior y pulsar «Confirmar líder». Para cambiarlo, seleccionar otro y pulsar «Confirmar cambio». «Restablecer líder» recupera la vista original. La selección por gerencia se revalida al reemplazar el Excel y se pierde al recargar la página.
- Gerencias y áreas pueden consultarse y exportarse sin confirmar raíces corporativas si la estructura local está completa. El reinicio de niveles está activo por defecto. Al desmarcarlo se solicitan los niveles corporativos. La web y el PPTX distinguen contexto y procedencia de otras divisiones.
- En «Por gerencia», si toda la división declara al mismo jefe en D, no existe coincidencia en B (incluidas filas rechazadas) y todas las cadenas de F llegan a él sin otros bloqueos, se muestra automáticamente una raíz provisional según RN08. Se ve un único aviso E010 y los E002 originales siguen en «Ver incidencias del archivo». Una jefatura intermedia ausente mantiene el bloqueo, incluso al elegir «Reportes directos».
- En gerencia se cuenta C y en área la pareja C + E. Los jefes de contexto aportan cero FTE. Una salida con retorno conserva todos los enlaces intermedios y una salida sin retorno queda en «Pendientes de vinculación», con nombre, jefe declarado y motivo. Cambiar a directos o agrupar conserva los bloqueos de la vista completa.
- El equipo puede identificar por D un líder registrado que declara una autoridad distinta. La gerencia termina en ese líder. Seleccionar un superior opcional no altera N1. Un área con tres miembros y un único jefe externo muestra cuatro cajas y tres FTE.
- Cuando existe evidencia directa de F y las únicas excepciones son jefaturas externas verificables, la vista provisional puede mostrar las ramas demostradas junto con las pendientes. Exigir ubicación confirmada antes de exportar.
- El resumen nacional distingue directivos representados y plantilla nacional. La dirección requiere aprobación explícita como raíz. Un autorreporte conserva E004 y jamás se dibuja. Mantener visibles las jefaturas sin enlace.
- El relleno sólido amarillo en los siete campos se indica como Regional. Probar estilos parciales, campos reordenados y marcas combinadas con contexto. Compartir leyenda, marcas y modelo geométrico con el PPTX. Solo los vínculos funcionales confirmados se dibujan punteados.
- Con raíz provisional se usan niveles locales y se avisa si se solicitaron niveles corporativos. La vista interactiva, la presentación 16:9 y el PowerPoint editable muestran el nombre y «Jefe de división». Con 13 directos y 12 indirectos de nivel 3 deben verse 26 cajas y 25 FTE. Al limitar a directos quedan 14 cajas y 13 FTE. El líder aporta cero FTE y cada carga reevalúa su ausencia. Su ficha válida tiene prioridad y elimina el aviso.
- Cambio mensual de jefe, cargo, alta o baja reflejado al cargar el archivo completo vigente.
- Vista web y PowerPoint se basan en el mismo modelo visual; sin cajas superpuestas, texto cortado ni conectores engañosos.
- Solo datos ficticios en desarrollo; sin envío de registros a servidores externos.
- Las pruebas y ejemplos deben cubrir excepciones, mismas entradas en distinto orden, agrupaciones, reportes externos, ciclos y duplicados.

## Fuentes y estado
Base FTE (esquema de siete columnas), prompt maestro corporativo y reunión del 14/12/2026. La reunión precisa la regla de niveles y reportes funcionales. Las prioridades, la solución web y opciones técnicas son decisiones propuestas del proyecto. Las excepciones reales, raíces y alcance exacto de niveles están pendientes de confirmación de RR. HH.
