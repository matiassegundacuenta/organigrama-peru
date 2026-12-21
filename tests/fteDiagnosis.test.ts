import { expect, it } from 'vitest'
import { utils, write } from 'xlsx'
import { diagnoseFte, diagnoseReview, type DiagnosisOptions } from '../src/engine/fteValidation/diagnose'
import { buildOrganizationView } from '../src/engine/organizationView'
import { importXlsx } from '../src/services/importXlsx'
import { reviewSheet } from '../src/services/review'
import { fields, headers, type Employee } from '../src/types/employee'
import type { FteDiagnosis, RuleCode } from '../src/types/fteValidation'
import { employee, name, leaderName } from './provisionalCases'
import { workbook } from './styledWorkbook'

const team = (id: string, boss: string, changes: Partial<Employee> = {}) =>
  employee(id, boss, { divisionManager: name('R'), ...changes })
const root = team('R', '')
const approved = { approvedRootIds: [root.id] }

function read(rows: Employee[], marks?: RegExp) {
  const sheet = importXlsx(workbook(rows, marks))
  if (sheet.status !== 'processed') throw new Error(sheet.status)
  return sheet
}
function analyze(rows: Employee[], options: DiagnosisOptions & { approvedRootIds?: string[] } = approved) {
  return diagnoseFte(read(rows), options)
}
const all = (d: FteDiagnosis, code: RuleCode) => d.causes.filter(c => c.issues.some(i => i.code === code))
function cause(d: FteDiagnosis, code: RuleCode) {
  const found = all(d, code)
  expect(found.length, code).toBeGreaterThan(0)
  return found[0]
}
const issue = (d: FteDiagnosis, code: RuleCode) => cause(d, code).issues.find(i => i.code === code)!
function raw(data: unknown[][]) {
  const book = utils.book_new()
  utils.book_append_sheet(book, utils.aoa_to_sheet(data), 'Control')
  return diagnoseFte(importXlsx(write(book, { type: 'array', bookType: 'xlsx' })))
}
const labels = fields.map(f => headers[f])

it('V01 conserva E006, la fila real, las dos cabeceras duplicadas y el encabezado faltante', () => {
  const d = raw([[], [...labels.slice(0, 6), 'Área']])
  expect(d.status).toBe('not-evaluated')
  const c = cause(d, 'V01')
  expect(c.action.missing.map(m => m.field)).toEqual(['position'])
  expect(c.issues[0].evidence.map(e => e.cell?.address)).toEqual([undefined, 'E2', 'G2'])
  expect(c.issues[0].evidence[0].originalIssue).toMatchObject({ code: 'E006', severity: 'error' })
})

it.each(['invalid-file', 'unknown-sheet', 'selection-required', 'empty'] as const)('V02 evita falsos verdes en %s', status => {
  const d = status === 'empty' ? raw([labels]) : diagnoseFte(status === 'selection-required'
    ? { status, sheets: ['A', 'B'] } : { status })
  expect(issue(d, 'V02').severity).toBe(status === 'selection-required' ? 'yellow' : 'red')
  expect(d.views.every(v => v.status === 'not-evaluated')).toBe(true)
  expect(d.metrics.clean).toBe(0)
})

it('V03 agrupa solo los campos vacíos de una ficha rechazada en columnas físicas', () => {
  const d = analyze([root, team('A', name('R'), { position: '', area: '', id: '' })])
  const c = cause(d, 'V03')
  expect(c.action.missing.map(m => m.address).sort()).toEqual(['B5', 'D5', 'H5'])
  expect(c.affected.unidentified).toEqual([5])
  expect(d.metrics).toMatchObject({ imported: 2, evaluated: 2, accepted: 1, rejected: 1, unverified: 1 })
})

it('V04 contrasta todos los registros del mismo DNI y conserva E001 por fila', () => {
  const a = team('A', name('R'))
  const d = analyze([root, a, { ...a, position: 'Otra función' }, a])
  const c = cause(d, 'V04')
  expect(c.affected.unidentified).toEqual([5, 6, 7])
  expect(c.issues[0].description).toContain('Puesto')
  expect(c.issues[0].evidence.filter(e => e.originalIssue?.code === 'E001')).toHaveLength(3)
  expect(c.action.newRecord).toBe('excluded')
  expect(issue(analyze([root, a, a]), 'V04').description).toContain('coinciden')
})

it('V05 y V10 conservan al homónimo rechazado y no eligen a la única ficha válida', () => {
  const rows = [root, team('A', name('R')), team('B', name('R'), { fullName: name('A'), area: '' })]
  expect(cause(analyze(rows), 'V05').severity).toBe('yellow')
  const d = analyze([...rows, team('X', name('A'))])
  expect(cause(d, 'V10')).toBe(cause(d, 'V05'))
  const ev = issue(d, 'V10').evidence[0]
  expect(ev.manager).toMatchObject({ match: 'ambiguous', candidateRows: [5, 6] })
  expect(ev.originalIssue?.code).toBe('E003')
  expect(d.metrics.missingLeaderNames).toBe(0)
  expect(d.pathFor(7).rows).toEqual([7])
})

it('V06 distingue normalización y errata de una letra sin crear vínculos ni altas', () => {
  const d = analyze([root, team('A', name('R'), { fullName: 'Jefatura Sintética' }),
    team('B', '  JEFATURA   SINTETICA '), team('C', 'Jefatura Sintetixa')])
  expect(all(d, 'V06').map(c => c.issues.find(i => i.code === 'V06')!.severity).sort()).toEqual(['blue', 'yellow'])
  expect(d.mentions.find(e => e.row === 7 && e.field === 'directManager')?.manager)
    .toMatchObject({ match: 'possible-typo', suggestions: [5] })
  expect(cause(d, 'V08').action.newRecord).toBe('excluded')
  expect(d.pathFor(6).rows).toEqual([6, 5, 4])
  expect(d.pathFor(7).rows).toEqual([7])
})

it('V07 y V11 distinguen ambas columnas vacías y respetan la aprobación explícita', () => {
  const rows = [{ ...root, divisionManager: '' }, team('A', '')]
  const unapproved = analyze(rows, {})
  expect(cause(unapproved, 'V11').action.missing.map(m => m.address).sort()).toEqual(['C4', 'E4'])
  const d = analyze(rows)
  expect(all(d, 'V11')).toHaveLength(0)
  expect(cause(d, 'V07').action.missing.map(m => m.address)).toEqual(['C5'])
  expect(d.pathFor(5).end).toBe('unresolved')
})

it('V06 retiene dos grafías cercanas sin ficha como consultas separadas sin proponer dos altas', () => {
  const d = analyze([root, team('A', 'Responsable Alfa'), team('B', 'Responsable Alffa')])
  expect(all(d, 'V06')).toHaveLength(2)
  expect(all(d, 'V08').every(c => c.action.newRecord === 'excluded')).toBe(true)
  expect(d.metrics.missingLeaderNames).toBe(0)
  expect(d.components).toHaveLength(3)
})

it('A, D, E, I · V08, V12, V16, V20 y V21 unen D y F sin propagar D ni inventar pertenencia', () => {
  const d = analyze([employee('A'), employee('B', leaderName, { division: 'Otra' }), employee('C', name('A'))], {})
  const c = cause(d, 'V08')
  for (const code of ['V12', 'V16', 'V20', 'V21'] as const) expect(cause(d, code)).toBe(c)
  expect(c.affected).toMatchObject({ direct: [4, 5], indirect: [6], declarants: [4, 5, 6] })
  expect(c.affected.divisions).toHaveLength(2)
  expect(c.breaks.map(b => b.address).sort()).toEqual(['C4', 'C5'])
  expect(c.action.newRecord).toBe('requires-confirmation')
  expect(c.action.missing.map(m => m.field)).toEqual(fields.filter(f => f !== 'fullName'))
  expect(c.action.missing.map(m => m.column)).toEqual(['H', 'F', 'E', 'D', 'C', 'B'])
  expect(issue(d, 'V08').evidence[0]).toMatchObject({ cell: { original: leaderName, address: 'C4' },
    manager: { membership: 'unknown' }, originalIssue: { code: 'E002', severity: 'error' } })
  expect(issue(d, 'V20').evidence[0].originalIssue?.code).toBe('E010')
  expect(d.metrics).toMatchObject({ direct: 2, indirect: 1, uniqueAffected: 3, missingLeaderNames: 1, critical: 1 })
  expect(d.views.filter(v => v.status === 'recovered')).toHaveLength(2)
  expect(c.impacts.filter(i => i.effect === 'resolved-locally')).toHaveLength(2)
  expect(d.pathFor(6)).toMatchObject({ rows: [6, 4], lastLink: [6, 4], breakCell: { address: 'C4' } })
})

it('G · V09 reúne los reportes con el rechazo y solicita únicamente el puesto de la ficha previa', () => {
  const d = analyze([root, team('A', name('R'), { position: '' }), team('B', name('A')), team('C', name('A'))])
  const c = cause(d, 'V09')
  expect(c).toBe(cause(d, 'V03'))
  expect(c.action.newRecord).toBe('excluded')
  expect(c.action.missing.map(m => m.address)).toEqual(['B5'])
  expect(c.affected.direct).toEqual([6, 7])
  expect(d.metrics).toMatchObject({ incompleteLeaders: 1, missingLeaderNames: 0, uniqueAffected: 2 })
  expect(all(d, 'V08')).toHaveLength(0)
})

it('una ficha pendiente es candidata y conserva su enlace efectivo aunque todavía le falte su jefe', () => {
  const d = analyze([root, team('A', ''), team('B', name('A'))])
  expect(d.mentions.find(m => m.row === 6 && m.field === 'directManager')?.manager?.match).toBe('incomplete')
  expect(cause(d, 'V07').affected.indirect).toEqual([6])
  expect(d.metrics.incompleteLeaders).toBe(1)
  expect(d.metrics.missingLeaderNames).toBe(0)
})

it('V12 no convierte al jefe de división ausente en superior directo ni propaga su declaración', () => {
  const d = analyze([{ ...root, divisionManager: 'Responsable ausente' },
    team('A', name('R'), { divisionManager: 'Responsable ausente' })])
  expect(cause(d, 'V12').affected).toMatchObject({ declarants: [4, 5], indirect: [] })
  expect(d.pathFor(5)).toMatchObject({ end: 'root', rows: [5, 4] })
  expect(all(d, 'V08')).toHaveLength(0)
})

it('V13 respeta la excepción del líder y no elige al candidato mayoritario', () => {
  const rows = [{ ...root, divisionManager: name('B') }, team('A', name('R')), team('B', name('R'))]
  expect(all(analyze(rows), 'V13')).toHaveLength(0)
  const disputed = analyze([...rows, team('C', name('R'), { divisionManager: name('B') }), team('D', name('R'))])
  expect(cause(disputed, 'V13').severity).toBe('red')
  expect(cause(disputed, 'V13').affected.indirect).toEqual([])
})

it('F · V14 conserva E004 tras aprobar una autoridad y V25 informa una F omitida', () => {
  const self = [{ ...root, directManager: root.fullName }]
  expect(issue(analyze(self, {}), 'V14').severity).toBe('yellow')
  expect(issue(analyze(self), 'V14')).toMatchObject({ severity: 'blue',
    evidence: [{ originalIssue: { code: 'E004', severity: 'warning' } }] })
  const d = analyze([{ ...root, directManager: 'Superior no incluido' }])
  expect(issue(d, 'V25').evidence[0].cell?.original).toBe('Superior no incluido')
  expect(d.metrics.missingLeaderNames).toBe(0)
  expect(d.pathFor(4).end).toBe('root')
})

it.each([2, 3])('V15 agrupa un ciclo de %i fichas entre divisiones con su recorrido cerrado', length => {
  const rows = Array.from({ length }, (_, i) => team(String(i), name(String((i + 1) % length)),
    { division: 'Grupo ' + i }))
  const d = analyze([...rows, team('X', name('0'))], { approvedRootIds: [rows[0].id] })
  const cycles = all(d, 'V15')
  expect(cycles).toHaveLength(1)
  const c = cycles[0]
  expect(c.affected.direct).toHaveLength(length)
  expect(c.affected.indirect).toEqual([4 + length])
  const path = c.affected.paths[0].rows
  expect(path).toHaveLength(length + 1)
  expect(path.at(-1)).toBe(path[0])
  expect(issue(d, 'V15').evidence.every(e => e.originalIssue?.code === 'E005')).toBe(true)
  expect(d.pathFor(4 + length).end).toBe('cycle')
  expect(d.approvedRootIds).toEqual([])
})

it('V17 y V26 respetan dos raíces independientes aunque la vista directiva requiera confirmación', () => {
  const other = team('A', '', { division: 'Segunda', divisionManager: name('A') })
  const d = analyze([root, other], { approvedRootIds: [root.id, other.id] })
  expect(d.components.map(c => c.end)).toEqual(['root', 'root'])
  expect(all(d, 'V17').every(c => c.severity === 'blue')).toBe(true)
  expect(d.views[0].status).toBe('complete')
  expect(d.views[1].status).toBe('pending')
  expect(cause(d, 'V26').impacts[1].effect).toBe('blocking')
  expect(d.views.every(v => v.powerPoint === 'not-evaluated')).toBe(true)
})

it('B, C · V18 mantiene la relación entre divisiones con otra jefatura ausente', () => {
  const d = analyze([root, ...['A', 'B'].map(id => team(id, name('R'), { division: 'Otra' })),
    team('C', 'Ausencia', { division: 'Otra' })])
  const ev = issue(d, 'V18').evidence[0]
  expect(ev.manager).toMatchObject({ affiliation: 'other-division', membership: 'unknown' })
  expect(ev.originalIssue?.code).toBe('E009')
  expect(all(d, 'V18').every(c => c.severity === 'blue')).toBe(true)
  expect(d.metrics.uniqueAffected).toBe(1)
})

it('V19, V21 y V23 distinguen E008 de una referencia externa y una posible coincidencia local', () => {
  const a = team('A', name('R'))
  const d = analyze([root, a], { ...approved, config: { version: 'test', functionalReports: [
    { employeeId: root.id, internalManagerId: root.id },
    { employeeId: a.id, externalManagerId: 'EXT', externalManagerName: root.fullName },
  ] } })
  expect(issue(d, 'V19').evidence[0].originalIssue?.code).toBe('E008')
  expect(issue(d, 'V21').severity).toBe('blue')
  expect(cause(d, 'V23').severity).toBe('yellow')
  expect(d.metrics.accepted).toBe(2)
  expect(d.metrics.uniqueAffected).toBe(1)
})

it('V21 aplica confirmaciones internacionales a la mención precisa y descarta nombres desactualizados', () => {
  const rows = [root, team('A', 'Autoridad remota')]
  const confirmation = { row: 5, field: 'directManager', expectedName: 'Autoridad remota', kind: 'international' } as const
  const d = analyze(rows, { ...approved, confirmations: [confirmation] })
  expect(cause(d, 'V21').action.newRecord).toBe('excluded')
  expect(d.missingNames).toEqual([])
  expect(d.metrics.accepted).toBe(2)
  expect(analyze(rows, { ...approved, confirmations: [{ ...confirmation, expectedName: 'Anterior' }] })
    .metrics.missingLeaderNames).toBe(1)
})

it('V21 y V22 conservan cobertura por fila y no asignan país por color', () => {
  const d = diagnoseFte(read([root, team('A', name('R'))], /<c r="([B-H]4|C5)"/g), approved)
  expect(issue(d, 'V21').evidence).toHaveLength(7)
  expect(cause(d, 'V22').affected.direct).toEqual([5])
  expect(d.mentions.every(ev => ev.manager?.membership === 'unknown')).toBe(true)
})

it('V24 separa una fila gris con solo error de una ficha parcial y una fila verde', () => {
  const row = (e: Employee): unknown[] => fields.map(f => e[f])
  const d = raw([labels, [{ t: 'e', v: 7 }], row(team('A', name('R'))).with(6, { t: 'n', f: '1+2' }),
    row(root), row(team('B', name('R')))])
  expect(d.recordStates.get(2)).toBe('gray')
  expect(d.recordStates.get(3)).toBe('red')
  expect(d.metrics).toMatchObject({ partiallyReadable: 2, imported: 3, evaluated: 3, unevaluated: 1 })
  expect(all(d, 'V24').map(c => c.action.corrections?.[0].address).sort()).toEqual(['A2', 'G3'])
  const ok = analyze([root, team('A', name('R'))])
  expect(ok.recordStates.get(5)).toBe('green')
  expect(ok.metrics.clean).toBe(1)
})

it('H · consulta V2 sin mutar la revisión y aísla el bloqueo a la rama incompleta', () => {
  const sheet = read([root, team('A', name('R')), team('B', 'Ausente', { division: 'Otra' })])
  const report = reviewSheet(sheet, [root.id])
  const before = structuredClone(report)
  const options = { kind: 'area', area: root.area, division: root.division } as const
  const view = buildOrganizationView(report.graph, options)
  const d = diagnoseReview(sheet, report, { extraViews: [options] })
  expect(report).toEqual(before)
  expect(buildOrganizationView(report.graph, options)).toEqual(view)
  expect(d.views.at(-1)?.status).toBe('complete')
  expect(cause(d, 'V08').impacts.at(-1)?.effect).toBe('outside')
  expect(d.views.some(v => v.status === 'incomplete')).toBe(true)
  expect(d.metrics).toEqual(diagnoseReview(sheet, report).metrics)
})

it('una vista extra incompleta no altera causas, cifras ni decisiones globales', () => {
  const sheet = read([root, team('A', 'Superior ausente')])
  const report = reviewSheet(sheet, [root.id])
  const base = diagnoseReview(sheet, report)
  const extra = diagnoseReview(sheet, report, {
    extraViews: [{ kind: 'area', division: root.division, area: root.area, reports: 'direct' }],
  })
  expect(extra.views.at(-1)?.incomplete).toBe(true)
  expect(extra.metrics).toEqual(base.metrics)
  expect(extra.causes.map(c => c.key)).toEqual(base.causes.map(c => c.key))
  expect(extra.recordStates).toEqual(base.recordStates)
  expect(extra.views[0].counts).toMatchObject({ own: 2, visible: 2, pending: 1, references: 0 })
})

it('rechaza una revisión de otra carga aunque coincidan las posiciones físicas', () => {
  const report = reviewSheet(read([root]), [])
  expect(() => diagnoseReview(read([team('Z', '')]), report)).toThrow('misma carga')
})

it('todas las filas rechazadas conservan el diagnóstico de datos pero las vistas quedan sin evaluar', () => {
  const d = analyze([team('A', '', { position: '' })], {})
  expect(d.metrics).toMatchObject({ evaluated: 1, accepted: 0, rejected: 1 })
  expect(cause(d, 'V02').impacts.every(i => i.effect === 'not-evaluated')).toBe(true)
  expect(cause(d, 'V03').action.missing.map(m => m.field)).toContain('position')
})

it('agrupa V10 con V04 cuando todas las coincidencias duplican el mismo DNI', () => {
  const a = team('A', name('R'))
  const d = analyze([root, a, a, team('B', a.fullName)])
  expect(cause(d, 'V10')).toBe(cause(d, 'V04'))
  expect(d.metrics.critical).toBe(1)
  expect(d.metrics.missingLeaderNames).toBe(0)
})

it('una referencia funcional con el mismo nombre excluye el alta sin confirmar la identidad', () => {
  const a = team('A', 'Jefatura remota')
  const d = analyze([root, a], { ...approved, config: { version: 'test', functionalReports: [
    { employeeId: root.id, externalManagerId: 'EXT', externalManagerName: a.directManager },
  ] } })
  expect(cause(d, 'V23')).toBe(cause(d, 'V08'))
  expect(cause(d, 'V08').action).toMatchObject({ newRecord: 'excluded', missing: [] })
  expect(issue(d, 'V08').evidence[0].manager?.membership).toBe('unknown')
  expect(d.metrics.missingLeaderNames).toBe(0)
})

it('V19 revalida ubicaciones locales y deja los enlaces globales intactos', () => {
  const a = team('A', name('R'))
  const b = team('B', a.fullName)
  const d = analyze([root, a, b], { ...approved, config: {
    version: 'test', functionalReports: [], localPlacements: [{
      division: a.division, employeeId: a.id, expectedManagerId: root.id, managerId: b.id,
    }],
  } })
  expect(issue(d, 'V19').severity).toBe('red')
  expect(cause(d, 'V19').impacts.find(i => i.options.kind === 'division')?.effect).toBe('blocking')
  expect(d.pathFor(6).rows).toEqual([6, 5, 4])
  expect(all(d, 'V15')).toHaveLength(0)
})

it('deduplica personas con varias causas y conserva la semántica al invertir las filas', () => {
  const rows = [root, team('A', 'Ausente'), team('B', name('A'), { divisionManager: '' }), team('C', name('B'))]
  const d = analyze(rows)
  const reversed = analyze(rows.toReversed())
  expect(d.metrics).toMatchObject({ direct: 2, indirect: 1, uniqueAffected: 3 })
  expect(reversed.metrics).toEqual(d.metrics)
  const summary = (result: FteDiagnosis) => result.causes.map(c =>
    JSON.stringify([c.severity, c.issues.map(i => i.code).sort(), c.affected.direct.length, c.affected.indirect.length])).sort()
  expect(summary(d)).toEqual(summary(reversed))
})
