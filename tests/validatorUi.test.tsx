import { renderToStaticMarkup as render } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { utils, write } from 'xlsx'
import App from '../src/App'
import { CauseDetail } from '../src/components/validator/CauseDetail'
import { FileChecks } from '../src/components/validator/FileChecks'
import { Badge, PagedList } from '../src/components/validator/Elements'
import { buildModel, filterCauses, initialFilters, states } from '../src/components/validator/model'
import { Validator } from '../src/components/validator/Validator'
import { ValidatorSession } from '../src/components/validator/ValidatorSession'
import { diagnoseFte, diagnoseReview } from '../src/engine/fteValidation/diagnose'
import { importXlsx, openXlsx } from '../src/services/importXlsx'
import { reviewSheet } from '../src/services/review'
import { headers, type Employee } from '../src/types/employee'
import type { RecordState, RuleCode } from '../src/types/fteValidation'
import { employee, name } from './provisionalCases'
import { workbook } from './styledWorkbook'

const navigate = vi.fn()
const sample = [employee('A'), employee('B', undefined, { division: 'Otra' }), employee('C', name('A'))]
const root = employee('R', '', { divisionManager: name('R') })
const child = employee('S', name('R'), { divisionManager: name('R') })

function setup(rows: Employee[] = sample, roots: string[] = []) {
  const sheet = importXlsx(workbook(rows))
  if (sheet.status !== 'processed') throw new Error(sheet.status)
  const report = reviewSheet(sheet, roots)
  const diagnosis = diagnoseReview(sheet, report)
  const model = buildModel(diagnosis, sheet)
  const props = { diagnosis, sheet, navigate }
  function detail(code: RuleCode) {
    const item = model.causes.find(c => c.types.includes(code))!
    return render(<CauseDetail {...props} item={item} />)
  }
  return { props, model, detail, html: render(<Validator {...props} filename="Prueba.xlsx" />) }
}

it('integra los tres destinos y ofrece la carga sin archivo', () => {
  expect(render(<App />)).toMatch(/Cargar FTE.*Validador FTE.*Organigramas/s)
  const empty = render(<ValidatorSession active navigate={navigate} />)
  expect(empty).toContain('Carga un Excel')
  expect(empty).toContain('Cargar FTE')
  expect(render(<ValidatorSession active navigate={navigate} result={{ status: 'invalid-file' }} />))
    .toContain('role="status"')
})

it('presenta archivo inválido y hoja vacía sin sugerir una evaluación favorable', () => {
  const diagnosis = diagnoseFte(importXlsx(new ArrayBuffer(1)))
  const invalid = render(<Validator diagnosis={diagnosis} navigate={navigate} />)
  expect(invalid).toContain('Sin evaluar')
  expect(invalid).toContain('Ir a Cargar FTE')
  const empty = setup([]).html
  expect(empty).toContain('No hay registros legibles')
  expect(empty + invalid).not.toMatch(/vt-green|Análisis completado|vt-stats/)
})

it('mantiene la selección del libro en memoria y el contrato de importación', () => {
  const book = utils.book_new()
  for (const key of ['Uno', 'Dos']) {
    utils.book_append_sheet(book, utils.aoa_to_sheet([Object.values(headers), Object.values(employee(key))]), key)
  }
  const bytes = write(book, { bookType: 'xlsx', type: 'array' })
  const selection = openXlsx(bytes)
  if (selection.status !== 'selection-required') throw new Error(selection.status)
  expect(importXlsx(bytes)).toEqual({ status: 'selection-required', sheets: ['Uno', 'Dos'] })
  expect(selection.select('Uno')).toMatchObject({ sheet: 'Uno', rows: [{ original: { fullName: name('Uno') } }] })
  expect(selection.select('Dos')).toMatchObject({ sheet: 'Dos', rows: [{ original: { fullName: name('Dos') } }] })
  expect(selection.select('X')).toEqual({ status: 'unknown-sheet' })
})

it('agrupa las menciones y usa las identidades únicas de la revisión', () => {
  const { model, props, html } = setup()
  expect(html).toContain('Prueba.xlsx')
  expect(render(<FileChecks {...props} model={model} />)).toContain('Simulación')
  expect(html).not.toMatch(/ID-TEST-|>V\d\d<|>E\d\d\d</)
  expect(model.causes).toHaveLength(props.diagnosis.causes.length)
  expect(model.divisions.reduce((sum, g) => sum + g.affected, 0)).toBe(3)
  expect(model.divisions.every(g => g.status === 'recovered')).toBe(true)
  expect(props.diagnosis.metrics).toMatchObject({ missingLeaderNames: 1, uniqueAffected: 3 })
})

it('busca por persona, jefe, división, área, tipo o campo sin alterar los totales', () => {
  const { model, props } = setup()
  const metrics = { ...props.diagnosis.metrics }
  for (const query of ['Ficha C', 'lider sintetico', 'otra', 'area ficticia', 'jefe directo sin ficha', 'DNI']) {
    const result = filterCauses(model.causes, { ...initialFilters, query, severity: 'red', type: 'V08' })
    expect(result, query).toHaveLength(1)
    expect(result[0].people).toBe(3)
  }
  const division = '+' + model.divisions[0].key
  expect(filterCauses(model.causes, { ...initialFilters, division, order: 'impact' })[0].people).toBe(3)
  expect(filterCauses(model.causes, { ...initialFilters, query: 'sin coincidencias' })).toHaveLength(0)
  expect(props.diagnosis.metrics).toEqual(metrics)
})

it('separa afectados, evidencia y códigos sin reconstruir cadenas al desplegar la causa', () => {
  const { props, detail } = setup()
  const path = vi.spyOn(props.diagnosis, 'pathFor')
  const html = detail('V08')
  expect(html).toContain('Directas (2)')
  expect(html).toContain('Indirectas (1)')
  expect(html).toContain('Ficha C')
  expect(html).toContain('Ver cadena')
  expect(path).not.toHaveBeenCalled()
  expect(html).toContain('Simulación · Fila 4 · Columna C · C4')
  expect(html).toContain('Jefe de Area')
  expect(html).toMatch(/<details><summary>Información técnica<\/summary>.*V08.*E002/)
  expect(html).toContain('Datos faltantes')
  expect(html).not.toContain('H4')
})

it('solicita completar únicamente el puesto de una ficha rechazada que ya existe', () => {
  const { detail, html, props, model } = setup([root, { ...child, position: '' }, employee('C', name('S'))], [root.id])
  expect(html).toContain('Puesto')
  expect(render(<FileChecks {...props} model={model} />)).toContain('Fichas rechazadas · 1')
  const output = detail('V09')
  expect(output).toContain('Puesto</strong> · B5')
  expect(output).toContain('No cree otra fila')
  expect(output).not.toContain('ID-TEST-')
})

it('distingue las correcciones y oculta el valor de los identificadores duplicados', () => {
  const { html, detail } = setup([child, { ...child, fullName: name('Z') }])
  expect(html).toContain('Sin fichas aceptadas')
  const output = detail('V04')
  expect(output).toContain('Valores por corregir o confirmar')
  expect(output).toContain('Identificador oculto')
  expect(output).not.toContain(child.id)
})

it('refleja decisiones de V2 y distingue un registro limpio de una rama informativa', () => {
  const before = setup([root, child])
  const after = setup([root, child], [root.id])
  expect(before.props.diagnosis.metrics.pending).toBeGreaterThan(after.props.diagnosis.metrics.pending)
  expect(after.model.records).toContainEqual({ row: 5, state: 'green' })
  expect(after.html).toContain('No hay jefes pendientes de revisión.')
  expect(render(<FileChecks {...after.props} model={after.model} />)).toContain('Información')
})

it('presenta el estado sin causas si el diagnóstico no tiene observaciones', () => {
  const { props } = setup([root, child], [root.id])
  const diagnosis = { ...props.diagnosis, causes: [], metrics: { ...props.diagnosis.metrics,
    observations: 0, informative: 0, divisionsWithIssues: 0, clean: 2 } }
  const html = render(<Validator {...props} diagnosis={diagnosis} />)
  expect(html).toContain('No hay jefes pendientes de revisión.')
  expect(html.match(/<b>0<\/b>/g)).toHaveLength(2)
  expect(html).not.toContain('vt-causes')
})

it('incluye texto en los cinco estados y limita los elementos montados por página', () => {
  for (const state of Object.keys(states) as RecordState[]) {
    const html = render(<Badge state={state} />)
    expect(html).toContain(states[state].text)
    expect(html).toContain('<svg')
  }
  const html = render(<PagedList items={Array.from({ length: 3000 }, (_, i) => i)} render={n => n} />)
  expect(html.match(/<li>/g)).toHaveLength(8)
  expect(html).toContain('Siguiente')
  expect(html).toContain('aria-live')
})

it('separa la dependencia de toda una división de los errores de sus fichas', () => {
  const { model, props, html } = setup()
  expect(props.diagnosis.metrics).toMatchObject({ evaluated: 3, uniqueAffected: 3, direct: 2, indirect: 1 })
  expect(model.actions.corrections.size).toBe(0)
  expect([...model.actions.indirect]).toEqual([6])
  expect(model.incomplete).toBe(0)
  expect(props.diagnosis.metrics.divisionsWithIssues).toBe(2)
  expect(html).not.toMatch(/Fichas por corregir|Personas afectadas indirectamente/)
  expect(html).toMatch(/Jefes faltantes o incompletos.*Colaboradores sin vincular/s)
})

it('separa la recuperación local de un bloqueo corporativo sin rebajar la severidad de los datos', () => {
  const { model, detail } = setup()
  const missing = model.causes.find(row => row.types.includes('V08'))!
  expect(missing.recovered).toBe(true)
  expect(missing.cause.severity).toBe('red')
  expect(missing.impact).toContain('provisional')
  expect(missing.impact).toContain('Corporativa')
  expect(detail('V08')).toContain('Resuelto en esta vista')
  expect(detail('V08')).toContain('E010')
})

it('los vínculos válidos entre divisiones solo informan y no suman fichas incorrectas', () => {
  const { model, props } = setup([root, { ...child, division: 'Otra' }], [root.id])
  const links = model.causes.filter(row => row.types.includes('V18'))
  expect(links.length).toBeGreaterThan(0)
  expect(links.every(row => row.people === 0 && row.cause.severity === 'blue')).toBe(true)
  expect(model.actions.corrections.size).toBe(0)
  expect(props.diagnosis.metrics).toMatchObject({ uniqueAffected: 0, divisionsWithIssues: 2 })
})

it('cuenta una sola ficha con varios defectos aunque haya reportes dependientes', () => {
  const { model } = setup([root, { ...child, area: '', position: '' }, employee('C', name('S'))], [root.id])
  expect([...model.actions.corrections]).toEqual([5])
  expect(model.actions.corrections.has(6)).toBe(false)
  const duplicate = setup([child, { ...child, position: 'Otra función' }])
  expect([...duplicate.model.actions.corrections]).toEqual([4, 5])
})

it('una autoridad pendiente y las personas de una cadena circular requieren contraste previo', () => {
  const { model } = setup([root, child])
  expect([...model.actions.confirmations]).toEqual([4])
  expect(model.actions.corrections.size).toBe(0)
  const cycle = setup([employee('A', name('B')), employee('B', name('A'))])
  expect(cycle.model.actions.confirmations.size).toBe(2)
  expect(cycle.model.actions.corrections.size).toBe(0)
})

it('mantiene la evidencia completa en secciones cerradas y una sola recomendación inicial', () => {
  const { detail, html } = setup()
  const output = detail('V08')
  expect(html).toContain('aria-haspopup="dialog"')
  expect(html).not.toContain('vt-expanded')
  expect(output).toContain('<dialog')
  expect(output).not.toMatch(/<details[^>]* open/)
  expect(output).toContain('Referencias y celdas del Excel')
  expect(output).toContain('Evidencias adicionales')
  expect(output).toContain('Declaraciones de jefe de división')
  expect(output.split('<details')[0]).not.toMatch(/V08|E002|E010|cadena se interrumpe/)
  expect(output.split('<details')[0]).toContain('Si se confirma el alta')
  expect(output).toContain('El jefe directo indicado no aparece registrado')
  expect(output).toContain('1–5 de 10')
})

it('prioriza una corrección de ficha sobre la recuperación local y permite ordenar por impacto', () => {
  const { model } = setup([...sample, employee('Z', '', { division: 'Tercera', position: '', divisionManager: '' })])
  const ordered = filterCauses(model.causes, initialFilters)
  const recovered = ordered.findIndex(row => row.recovered)
  expect(recovered).toBeGreaterThan(0)
  expect(ordered[0].types).toContain('V03')
  expect(filterCauses(model.causes, { ...initialFilters, order: 'impact' })[0].types).toContain('V08')
})
