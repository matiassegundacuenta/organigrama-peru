# Validador FTE · Fase 3

Organigrama Perú · 20 de diciembre de 2026 · Rama `feat/validador-fte` · Base `e92bc30` con los cambios de fase 2 conservados.

## 1. Resumen ejecutivo

El motor analiza una hoja completa y produce solicitudes de revisión, observaciones, evidencia física, personas afectadas, cadenas y estados de las vistas. Se ejecuta localmente y utiliza el grafo que ya emplea el generador. Las decisiones humanas y las limitaciones de cobertura se señalan por separado. Las 26 reglas cuentan con tratamiento y pruebas dentro del alcance descrito en la sección 4.

Pasaron 270 pruebas, incluidas las 234 anteriores. La comparación de 120 vistas no mostró cambios en V2. La interfaz, las descargas, la política de externos con cero FTE y la edición de libros de producción siguen fuera de esta fase.

## 2. Arquitectura implementada

- `diagnoseFte(result, options)` acepta el resultado de `importXlsx`, incluidos los estados previos a una hoja procesada. Para analizar una carga independiente se le pasan los IDs de raíces aprobadas en `approvedRootIds`.
- `diagnoseReview(sheet, report, options)` reutiliza directamente el resultado vigente de `reviewSheet` y comprueba que las fichas procedan de la misma carga. Es la entrada recomendada para la futura integración. No relee el XLSX ni reconstruye la jerarquía.
- Las opciones incluyen `loadKey`, configuración funcional, confirmaciones externas explícitas por fila, campo y nombre esperado, y vistas adicionales. Las confirmaciones se aportan para la carga vigente. No se guardan ni modifican F, D o la pertenencia administrativa.
- Primero se contrastan todos los registros y sus índices con la traza. Luego se agrupan menciones compatibles y se recorre iterativamente el enlace efectivo de V2 para identificar componentes y propagar efectos. Los recorridos por fila se reconstruyen con `pathFor(row)`. Solo se guarda el circuito cerrado de cada ciclo.
- Finalmente se consulta `buildOrganizationView` para la estructura corporativa, la directiva nacional y las gerencias declaradas. Las áreas y otros filtros se consultan mediante `extraViews`. Su evaluación adicional no cambia las causas ni los indicadores globales. Cada impacto conserva las opciones concretas que lo produjeron.
- `FteDiagnosis` extiende el contrato de la fase 2. `causes` agrupa `issues` y acciones. `mentions` incluye los resultados de cotejar las menciones no vacías de D y F. `components`, `views`, `recordStates` y `metrics` permiten consultar el resultado sin alterar el generador. Los códigos E conservan su estado y severidad en `originalIssue` cuando existe evidencia de V2.

## 3. Archivos de esta fase

| Ruta | Cambio |
|---|---|
| `src/types/fteValidation.ts` | Ampliación aditiva de los tipos de evidencia, peticiones de campo, causas, recorridos, componentes, vistas y métricas. |
| `src/engine/fteValidation/diagnose.ts` | Entradas del motor, estados insuficientes, agrupación final y métricas. |
| `src/engine/fteValidation/context.ts` | Asociación de filas físicas, incidencias de V2, severidades y acciones. |
| `src/engine/fteValidation/records.ts` | Identidad, campos, errores de lectura y estilos. |
| `src/engine/fteValidation/managers.ts` | Candidatos globales, escritura, revisión de jefaturas, cruces y pertenencia. |
| `src/engine/fteValidation/structure.ts` | Componentes, ciclos, propagación y consulta de recorridos. |
| `src/engine/fteValidation/views.ts` | Evaluación de ámbitos mediante V2, configuración, excepciones y conciliación. |
| `tests/fteDiagnosis.test.ts` | 33 pruebas de aceptación y combinaciones de reglas. |
| `tests/ftePerformance.test.ts` | Tres escenarios sintéticos de volumen y rendimiento. |
| `docs/VALIDADOR_FTE_FASE_3.md` | Informe y límites operativos. |

Solo se amplió el archivo de tipos preexistente. Las otras nueve rutas de esta tabla son nuevas. El estado de Git también muestra los cambios sin commit de la fase 2.

## 4. Matriz de cobertura

«Condicionada» indica que el motor informa de la evidencia disponible y deja la resolución final pendiente de datos externos, confirmación o verificaciones posteriores. Los códigos E se conservan como evidencia técnica. La severidad de V2 no se sustituye por los colores de diagnóstico.

| Regla | Cobertura y evidencia comprobada |
|---|---|
| V01 | E006 por ausencia o duplicación, hoja y cabecera física. No se inventa dirección para una columna inexistente. |
| V02 | Archivo inválido, hoja desconocida, selección pendiente, hoja vacía o sin fichas aceptadas. Las vistas quedan sin evaluar si falta base estructural. |
| V03 | E007 en A, B, C, E y G. Agrupación por ficha con campos y direcciones precisas. |
| V04 | E001 en todas las filas. Diferencia entre registros idénticos, variantes y contradicciones campo a campo. |
| V05 | Homónimos incluso sin referencias. La identificación definitiva requiere confirmación. |
| V06 | Condicionada. Equivalencias de V2 y sugerencias conservadoras por una inserción, supresión, sustitución o intercambio adyacente. No se resuelven alias ni se asignan jefes por semejanza. |
| V07 | F vacía, E007 y excepción de raíz. Nunca se copia D a F. |
| V08 | Ausencia de la referencia de F en B global, E002, solicitudes consolidadas y campos condicionados a confirmación. |
| V09 | E002 con ficha rechazada. Conecta al rechazo y evita solicitar otra alta. D también se contrasta. Una ficha pendiente con enlace válido conserva su relación. |
| V10 | Varios candidatos en B, incluidos los rechazados. E003 para F cuando V2 lo emite. Ninguna elección automática. |
| V11 | D vacía, pendiente salvo exención de V2. No propaga subordinación. |
| V12 | D sin ficha. Se conserva cada declarante y se comparte la causa con F cuando procede. |
| V13 | Declaraciones rivales y excepción de la propia ficha del candidato según la selección de V2. No se vota por mayoría. |
| V14 | Condicionada. E004 pendiente de confirmar autoridad o corregir F. Tras la aprobación queda evidencia informativa sin arista. |
| V15 | E005 por miembro, causa única por circuito cerrado, ciclos mutuos e indirectos entre divisiones. |
| V16 | Propagación por F efectiva, ruptura, último enlace válido y subordinados indirectos. |
| V17 | Componentes con raíz aprobada, ciclo o extremo sin resolver. No se fuerza la unión entre estructuras independientes. |
| V18 | E009 y liderazgo entre divisiones. El cruce se conserva. Se pide confirmación de ubicación cuando V2 detecta una rama local pendiente. |
| V19 | E008 de configuración funcional y ubicaciones locales. Se distingue la configuración que generaría un ciclo del ciclo real en F. |
| V20 | E010 obtenido de la vista. Se asocia a la solicitud global y se distingue recuperación completa de previsualización con pendientes. |
| V21 | Condicionada. Se distinguen marca regional, vínculos funcionales explícitos, confirmaciones externas o internacionales y pertenencia desconocida. |
| V22 | Marca parcial, lectura sin estilos o relleno no interpretable. El significado de otros colores no se deduce. |
| V23 | Condicionada. Contrasta coincidencias de referencias externas y fichas, conflictos de identificación y repetición de miembros que contribuyen a una vista. No determina la política laboral de externos. |
| V24 | Errores, fórmulas sin resultado o sin verificación, fichas parciales y filas de solo evidencia. Sin evaluación de fórmulas. |
| V25 | Conserva la F declarada que omite una aprobación de raíz. No propone incorporar al superior omitido por esa declaración. |
| V26 | Condicionada. Restricciones estructurales según V2. La distribución, legibilidad, geometría y descarga de PowerPoint quedan expresamente sin evaluar. |

## 5. Ejemplo estructurado

Caso sintético de la prueba A/D/E/I. Cabecera en la fila 3, campos invertidos y una columna auxiliar. Dos divisiones mencionan la misma jefatura sin ficha. La tercera persona reporta a la primera. Extracto del resultado con las propiedades relevantes.

```json
{
  "metrics": {
    "imported": 3,
    "accepted": 3,
    "direct": 2,
    "indirect": 1,
    "uniqueAffected": 3,
    "missingLeaderNames": 1,
    "critical": 1
  },
  "missingNames": ["lider sintetico"]
}
```

La causa roja comparte V08, V12, V16, V17, V20 y V21. La evidencia de F conserva el texto original «Líder sintético», E002 y su severidad original. Las vistas de gerencia recuperadas tienen E010. El mismo nombre agrupa una consulta sin certificar que haya una única identidad.

```json
{
  "affected": {
    "direct": [4, 5],
    "indirect": [6],
    "declarants": [4, 5, 6]
  },
  "action": {
    "newRecord": "requires-confirmation"
  }
}
```

`pathFor(6)` devuelve las filas [6, 4], último enlace válido [6, 4] y ruptura en C4. La referencia de la fila 6 ya es válida. Las tres menciones administrativas no se suman al total de personas.

## 6. Mensajes para Recursos Humanos

| Situación | Ejemplo de mensaje del motor |
|---|---|
| Ausencia | El jefe directo indicado no aparece registrado con ese nombre. Verifique la escritura y la pertenencia a la plantilla. Solo si corresponde y falta la ficha, complete una única fila. |
| Ficha rechazada | La jefatura sí está registrada, pero su ficha fue rechazada. Corrija los campos señalados de la ficha existente. No cree otra fila. |
| Autorreporte | La persona figura como su propio jefe. Confirme si es una autoridad máxima. En caso contrario, corrija la jefatura declarada. |
| Cruce | La persona reporta a un jefe de otra división. Conserve la relación si es correcta. Otra división no implica pertenencia externa a Perú. |
| Subordinados | Corrija el origen de la interrupción. No cambie los enlaces válidos de los subordinados. |

Cada observación incluye descripción, recomendación y evidencia. La causa reúne los campos y la acción prioritaria. La futura pantalla podrá mostrar nombre, división, área, puesto, jefatura, hoja y celda a partir de `subject` y `cell` sin presentar identificadores internos.

## 7. Identificación de campos

- En el ejemplo anterior ya se conoce el nombre mencionado. La eventual ficha requiere DNI, división, jefe de división, área, jefe directo y puesto. Las columnas físicas son H, F, E, D, C y B, respectivamente. No se atribuye un número de fila nuevo. La pertenencia y las excepciones deben confirmarse antes de incorporar datos.
- En el caso G la ficha está en la fila 5 y únicamente falta el puesto. La solicitud apunta a B5. Se excluye el alta de otra ficha.
- Una ficha con DNI, área y puesto vacíos identifica H5, D5 y B5 en la muestra reordenada. Una fórmula sin resultado en G3 se incluye entre las correcciones de lectura. Los valores verificados quedan disponibles como evidencia.
- `action.missing` contiene datos ausentes. `action.corrections` recoge valores existentes que requieren contraste o reparación. Una propuesta de alta condicionada no escribe en el libro ni suma FTE.

## 8. Agrupación y afectados

| Caso sintético | Resultado |
|---|---|
| A y D · Ausencia compartida | Una solicitud conservadora, todas las referencias y ambos ámbitos. |
| B y C · Cruces con otra ausencia simultánea | Dos vínculos interdivisionales conservados y una sola persona afectada por la ausencia en esa prueba. |
| E · Provisional | Dos gerencias recuperadas localmente en el caso compartido. La incidencia global continúa abierta. |
| F · Autoridad máxima | E004 amarillo en diagnóstico sin aprobación y azul con aprobación válida. E004 conserva su severidad original en la evidencia. |
| G · Rechazo | Dos personas con referencia al mismo jefe, una ficha rechazada, una solicitud del puesto y cero altas. |
| H · Gerencias coexistentes | La vista sana y su área permanecen completas. La causa ajena queda fuera de ese ámbito. |
| I · Procedencia desconocida | La ausencia no acredita empleo en Perú ni condición de externo. Una confirmación puntual exige fila, campo y nombre esperado. |
| J · Cadena extensa | Una persona directa y 11 999 indirectas. Las 12 000 filas se recuperan bajo demanda. |

Los indicadores cuentan por separado causas por severidad máxima, observaciones, filas de origen e identidades verificadas. Los directos prevalecen sobre los indirectos al unir causas. Se distinguen declarantes administrativos, filas sin identidad y observaciones azules. Una fila de solo evidencia queda gris y fuera del universo importado de V2. El verde requiere evaluación sin incidencias. Las divisiones se agrupan por C normalizada y los nombres ausentes dudosos quedan fuera de las propuestas de alta.

## 9. Pruebas y comprobaciones

| Comando | Resultado |
|---|---|
| `npm.cmd test` antes del trabajo | 234 pruebas en 16 archivos. |
| `npm.cmd test` al cierre | 270 de 270 en 18 archivos. Se añadieron 33 pruebas de diagnóstico y 3 de volumen. |
| `npm.cmd run lint` | Correcto. |
| `node_modules\.bin\tsc.cmd -p tsconfig.tests.json` | Correcto en aplicación y pruebas. |
| `npm.cmd run build` | Correcto. TypeScript y Vite 8.4.4, 68 módulos. |
| `git diff --check` | Sin errores. |
| `git status --short --branch` | Rama autorizada y cambios locales de las fases 2 y 3 sin preparar. |

Las pruebas incluyen inversión del orden, duplicidad de identidades, localización de las cabeceras, coexistencia de problemas, decisiones de raíz, rechazo de una revisión de otra carga, invariancia de totales al consultar otro filtro e igualdad de vistas antes y después de diagnosticar.

## 10. Mediciones de rendimiento

Tiempo de `diagnoseReview` en Vitest local sobre la revisión ya construida, con evaluación de vistas predeterminadas. Se midió la mediana de cinco ejecuciones tras una de calentamiento. Se excluyen lectura XLSX, construcción inicial del grafo, interfaz y PowerPoint. Son mediciones de esta máquina y ejecución, sin garantía de latencia en navegador.

| Escenario | Resultado | Mediana |
|---|---|---:|
| Cadena de 12 000 niveles | Un solo extremo faltante, sin recorridos completos precalculados | 438,82 ms |
| Matriz sintética de 857 registros | 14 gerencias, corporativa y directiva nacional | 89,81 ms |
| 857 filas con incidencias múltiples | 40 nombres ausentes, 78 rechazos, 779 personas verificadas afectadas sin repetición | 57,53 ms |

Para repetir las mediciones en una sesión de PowerShell de prueba, ejecutar desde la raíz del proyecto.

```powershell
$env:FTE_TIMINGS = '1'
npm.cmd test -- tests/ftePerformance.test.ts --disableConsoleIntercept
Remove-Item Env:FTE_TIMINGS
```

Solo se imprimen etiquetas sintéticas y tiempos agregados. El motor no registra fichas ni envía información a servicios externos.

## 11. Comparación de V2

Se repitió la comprobación de fase 2 antes y después del diagnóstico. Se usaron los 857 registros sintéticos con una marca regional, sin raíces y con la primera raíz aprobada, modos directo y completo, corporativa, nacional, 14 divisiones y la primera área de cada una. Coincidieron las filas importadas, las incidencias, el aviso de estilos, la revisión de V2 sin los índices añadidos y las 120 vistas serializadas.

La huella SHA-256 de ambos conjuntos fue `d3f60d184c28bbe0770e1ba851eb81d17465e5427083f6b97a11de483e28e2e5`. En esa variante con raíz aprobada el diagnóstico obtuvo 30 afectados directos, 384 indirectos y 414 únicos. Estas cifras corresponden exclusivamente a la muestra. No se cambiaron recuentos, selección de raíces, dibujo, exportador ni dependencias.

## 12. Reglas que necesitan información adicional

- V05, V06, V10, V13 y V14 requieren confirmación cuando el Excel no desambigua personas, discrepancias o autoridad. La similitud solo compara textos normalizados de 5 a 80 caracteres sin dígitos. No cubre todas las abreviaturas, transliteraciones ni inversiones de nombres.
- V19 y V21 dependen de la configuración y de las confirmaciones suministradas. La evaluación de ubicaciones locales corresponde al ámbito que V2 efectivamente evalúa. No se asigna carácter funcional por un cruce de división.
- V22 y V24 dependen de la cobertura de lectura de fase 2. No hay verificación del cálculo de las fórmulas ni reconstrucción de estilos perdidos.
- V23 identifica riesgos y discrepancias verificables. La inclusión laboral de líderes externos queda pendiente de aprobación. V26 informa de las vistas consultadas. Las áreas no solicitadas y las comprobaciones visuales o de exportación siguen sin evaluar.

## 13. Limitaciones y riesgos

La agrupación por nombre ayuda a organizar consultas pero puede reunir personas distintas. Mantener disponibles las menciones y sus grafías originales. Los índices, las claves de causa y los resultados contienen información de la carga y deben permanecer en memoria. Evitar incluirlos en registros, URL o almacenamiento persistente. Las claves de fila no se reutilizan entre periodos.

Las comprobaciones de vista usan las funciones de V2 y su coste aumenta con el número de ámbitos y la cantidad de ramas afectadas. El recorrido de componentes es iterativo. Los conjuntos de afectados y la matriz de impactos pueden ocupar memoria considerable en casos densos. No se midió memoria máxima ni comportamiento de la futura interfaz. El ensayo de 12 000 niveles corresponde a una ruptura compartida y no demuestra el mismo rendimiento en un ciclo de ese tamaño.

Las pruebas automatizadas no sustituyen la validación de escritorio. Persisten el riesgo de pérdida de formato XLSX documentado en fase 2 y la revisión de dependencias de PowerPoint pendiente desde la auditoría. No se implementaron correcciones sobre archivos, cambios de paquetes ni descargas.

## 14. Propuesta para la fase 4

1. Incorporar «Validador FTE» al menú lateral y compartir la sesión y revisión ya vigentes. Reconstruir solo cuando cambien los datos o decisiones aplicables.
2. Presentar indicadores globales y por división, filtros locales y una fila por causa. Separar personas, menciones, fichas y alcances sin evaluación.
3. Expandir las solicitudes con evidencia, celdas físicas, datos pendientes, candidatos, afectados y recorrido bajo demanda. Mostrar estados estructurales de V2 y mantener la decisión de descarga en su exportador.
4. Probar accesibilidad, navegación entre módulos, reemplazo de archivo, privacidad y tiempos de interacción con datos sintéticos. Mantener las exportaciones de producción y la clasificación laboral de externos para autorizaciones separadas.

**Cierre** · Fase 3 concluida. La integración de interfaz queda a la espera de aprobación expresa.
