import { normalizeText } from '../../engine/validation'
import type { Sheet } from '../../services/review'
import type { EmployeeField } from '../../types/employee'
import type { DiagnosticCause, Evidence, FteDiagnosis, RuleCode } from '../../types/fteValidation'
import { assignCase, attachViews, divisionFor, type Division } from './divisions'
import { caseText, topics } from './language'

export const states = {
  red: { text: 'Crítico', icon: 'alert' },
  yellow: { text: 'Por confirmar', icon: 'clock' },
  blue: { text: 'Información', icon: 'info' },
  green: { text: 'Sin incidencias', icon: 'check' },
  gray: { text: 'Sin evaluar', icon: 'minus' },
} as const

export const labels: Record<EmployeeField, string> = {
  id: 'DNI', fullName: 'Apellidos y nombres', division: 'División', divisionManager: 'Jefe de división',
  area: 'Área', directManager: 'Jefe directo', position: 'Puesto',
}

export const initialFilters = { query: '', division: '', severity: '', type: '', order: 'priority' }
export type Filters = typeof initialFilters
export interface CauseRow {
  cause: DiagnosticCause
  title: string
  problem: string
  pending: string
  impact: string
  recovered: boolean
  nextStep: string
  manager?: string
  divisions: string[]
  divisionKeys: string[]
  types: RuleCode[]
  people: number
  search: string
}

export function valueOf(ev: Evidence) {
  const cell = ev.cell
  if (!cell) return 'Sin celda asociada'
  if (cell.state === 'error') return cell.error?.text ?? 'Error de Excel'
  if (cell.state === 'formula-uncached') return 'Fórmula sin resultado'
  if (cell.state === 'formula-unverified') return 'Resultado sin verificar'
  if (!cell.original.trim()) return 'Vacío'
  if ('field' in cell && cell.field === 'id') return 'Identificador oculto'
  return cell.original
}

function titleFor(c: DiagnosticCause, ev: Evidence[], divisions: string[]) {
  const primary = c.issues.find(i => i.severity === c.severity)!
  const leader = ev.find(item => item.manager && item.cell?.original.trim())
  if (leader && ['V08', 'V09', 'V10', 'V12', 'V18', 'V21', 'V06'].includes(primary.code)) {
    return leader.cell!.original
  }
  if (primary.code === 'V26') {
    const scope = c.impacts.find(item => item.effect !== 'outside')?.options
    return scope?.kind === 'national' ? 'Estructura directiva Perú' :
      scope?.kind === 'corporate' ? 'Estructura corporativa' : divisions[0] ?? 'Organigrama'
  }
  if (primary.code === 'V01') return 'Hoja ' + primary.evidence[0]?.sheet
  const people = new Set(primary.evidence.flatMap(e => e.subject?.original.fullName.trim() || []))
  const [first] = people
  return first ? first + (people.size > 1 ? ' y ' + (people.size - 1) + ' más' : '') :
    ev.find(e => e.detail)?.detail || (c.relatedRows.length ? 'Fila ' + c.relatedRows[0] : 'Archivo')
}

const list = new Intl.ListFormat('es')

// Las restricciones de una vista se atribuyen solo a la causa que las produce.
function impactSummary(cause: DiagnosticCause, groups: Map<string, Division>) {
  const restored = new Set<string>()
  const blocked = new Set<string>()
  const other: string[] = []
  for (const { options, effect } of cause.impacts) {
    if (options.kind === 'division') {
      const key = normalizeText(options.division)
      const name = groups.get(key)?.name ?? options.division
      if (effect === 'resolved-locally') restored.add(name)
      if (effect === 'blocking') blocked.add(name)
    } else if (effect === 'blocking') {
      other.push(options.kind === 'corporate' ? 'la vista Corporativa' :
        options.kind === 'national' ? 'la vista Directiva Perú' : options.area)
    }
  }
  const parts = []
  if (restored.size) parts.push(restored.size === 1 ? [...restored][0] + ' tiene un jefe provisional'
    : restored.size + ' divisiones con jefe provisional')
  if (blocked.size) other.unshift(blocked.size === 1 ? [...blocked][0] : blocked.size + ' divisiones')
  if (other.length) parts.push('Impide completar ' + list.format(other))
  const evaluated = cause.impacts.some(i => i.effect !== 'not-evaluated' && i.effect !== 'outside')
  const impact = parts.join(' · ') || (evaluated ? 'Este caso no impide completar el organigrama' : 'Sin evaluar')
  return { impact, recovered: restored.size > 0 && !blocked.size }
}

function recordActions(d: FteDiagnosis) {
  const corrections = new Set<number>()
  const confirmations = new Set<number>()
  const direct = new Set<number>()
  const indirect = new Set<number>()
  for (const cause of d.causes) {
    for (const row of cause.affected.direct) direct.add(row)
    for (const row of cause.affected.indirect) indirect.add(row)
    // Solo defectos de la propia fila. Una referencia que exige contraste no prueba qué ficha está mal.
    for (const issue of cause.issues) {
      if (issue.code !== 'V03' && issue.code !== 'V04' && issue.code !== 'V24') continue
      for (const { row } of issue.evidence) {
        if (row !== undefined && d.recordStates.has(row) && d.recordStates.get(row) !== 'gray') corrections.add(row)
      }
    }
    for (const request of [...cause.action.missing, ...cause.action.corrections ?? []]) {
      if (request.row !== undefined && d.recordStates.has(request.row) && d.recordStates.get(request.row) !== 'gray') {
        confirmations.add(request.row)
      }
    }
  }
  for (const row of corrections) confirmations.delete(row)
  for (const row of direct) indirect.delete(row)
  return { corrections, confirmations, direct, indirect }
}

export function buildModel(d: FteDiagnosis, sheet?: Sheet) {
  const divisions = new Map<string, Division>()
  const rowDivision = new Map<number, string>()
  const rowSearch = new Map<number, string>()
  const records = []
  const actions = recordActions(d)
  for (const r of sheet?.rows ?? []) {
    const key = r.normalized.division
    rowDivision.set(r.row, key)
    const group = divisions.get(key) ?? divisionFor(key, r.original.division)
    if (actions.corrections.has(r.row)) group.corrections++
    if (d.recordStates.get(r.row) !== 'gray') group.evaluated++
    if (actions.direct.has(r.row) || actions.indirect.has(r.row)) group.affected++
    divisions.set(key, group)
    const { fullName, division, divisionManager, directManager, area, position } = r.normalized
    rowSearch.set(r.row, [fullName, division, divisionManager, directManager, area, position, r.row].join(' '))
  }
  for (const [row, state] of d.recordStates) records.push({ row, state })
  if (sheet) attachViews(divisions, d, sheet)
  const unlinked = new Map([...divisions.values()].flatMap(group =>
    [...group.pending, ...group.additional].map(person => [person.row, person] as const)))
  const missingNames = new Set(d.missingNames)
  const usedTypes = new Set<RuleCode>()
  const causes: CauseRow[] = d.causes.map(c => {
    const keys = new Set(c.affected.divisions)
    const search = new Set<string>()
    for (const row of c.relatedRows) {
      if (rowDivision.get(row) === '') keys.add('')
      search.add(rowSearch.get(row) ?? String(row))
    }
    const names = [...keys].map(key => divisions.get(key)?.name ?? key)
    const evidence = c.issues.flatMap(i => i.evidence)
    const types = [...new Set(c.issues.map(i => i.code))]
    for (const type of types) {
      usedTypes.add(type)
      search.add(topics[type])
      if (type === 'V08') search.add('jefe directo sin ficha')
    }
    for (const i of c.issues) search.add(i.description)
    for (const e of evidence) {
      if (e.field) search.add(labels[e.field])
      if (e.cell && 'header' in e.cell) search.add(e.cell.header.original)
      if (e.cell) search.add(e.cell.address)
      if (e.detail) search.add(e.detail)
    }
    const requests = [...c.action.missing, ...c.action.corrections ?? []]
    const pending = [...new Set(requests.map(r => labels[r.field]))].join(', ')
    const title = titleFor(c, evidence, names)
    const main = c.issues.find(i => i.severity === c.severity)!
    const missing = [...new Set(c.action.missing.map(r => labels[r.field]))].join(', ')
    const { problem, nextStep } = caseText(c, main, types, missing)
    const { impact, recovered } = impactSummary(c, divisions)
    const person = main.code === 'V18' && main.severity === 'yellow' ? unlinked.get(main.evidence[0]?.row ?? -1) : undefined
    const manager = person && [person.manager, person.managerDivision].filter(Boolean).join(' · ')
    const item = { cause: c, title, problem, pending, nextStep, manager, impact, recovered, divisions: names, divisionKeys: [...keys], types,
      people: c.affected.direct.length + c.affected.indirect.length,
      search: normalizeText([title, problem, nextStep, ...names, pending, ...search].join(' ')) }
    assignCase(item, divisions, rowDivision, missingNames)
    return item
  })
  const incomplete = [...divisions.values()].filter(g => g.counts?.own && g.status === 'incomplete').length
  return { causes, records, actions, incomplete, unlinked, divisions: [...divisions.values()].sort((a, b) =>
    b.pending.length - a.pending.length || b.actions.length - a.actions.length || a.name.localeCompare(b.name, 'es')),
    types: [...usedTypes].sort((a, b) => topics[a].localeCompare(topics[b], 'es')) }
}

export type Model = ReturnType<typeof buildModel>
function priority(item: CauseRow) {
  if (item.cause.severity === 'blue') return 3
  if (item.recovered) return 2
  return item.cause.severity === 'red' ? 0 : 1
}
export function filterCauses(causes: CauseRow[], f: Filters) {
  const query = normalizeText(f.query)
  return causes.filter(row => (!query || row.search.includes(query)) &&
    (!f.severity || row.cause.severity === f.severity) &&
    (!f.type || row.types.some(code => code === f.type)) &&
    (!f.division || row.divisionKeys.includes(f.division === '-' ? '' : f.division.slice(1)))
  ).sort((a, b) => {
    const severity = priority(a) - priority(b)
    const impact = b.people - a.people
    const owner = Number(a.cause.action.owner !== 'hr') - Number(b.cause.action.owner !== 'hr')
    return (f.order === 'impact' ? impact || severity || owner : severity || owner || impact) ||
      a.title.localeCompare(b.title, 'es')
  })
}
