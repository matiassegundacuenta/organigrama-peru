import { normalizeText } from '../../engine/validation'
import type { Sheet } from '../../services/review'
import { fields } from '../../types/employee'
import type { FieldRequest, FteDiagnosis, RuleCode } from '../../types/fteValidation'
import { labels, type CauseRow, type Model } from './model'
import type { Division } from './divisions'

export interface LeaderTask {
  name: string
  divisions: string[]
  problem: string
  action: string
  requests: FieldRequest[]
  cases: CauseRow[]
  principal: boolean
  conditional: boolean
  comparison?: string
}

export interface PersonTask {
  person: Division['pending'][number]
  reason: string
  review: string
  action: string
  cases: CauseRow[]
  leader?: LeaderTask
  principal: boolean
}

// Una misma observación puede cubrir miles de filas. Indexar sus evidencias una sola vez.
function byRow(model: Model) {
  const related = new Map<number, CauseRow[]>()
  const own = new Map<number, Set<RuleCode>>()
  const personal = new Map<number, Set<CauseRow>>()
  for (const item of model.causes) {
    for (const row of item.cause.relatedRows) {
      const list = related.get(row) ?? []
      list.push(item)
      related.set(row, list)
    }
    for (const issue of item.cause.issues) {
      if (issue.severity === 'blue') continue
      for (const ev of issue.evidence) {
        if (!ev.row || (ev.manager && (issue.code === 'V07' || issue.code === 'V11'))) continue
        if (!ev.manager || ev.field === 'directManager') {
          const codes = own.get(ev.row) ?? new Set<RuleCode>()
          codes.add(issue.code)
          own.set(ev.row, codes)
        }
        if (['V03', 'V04', 'V07', 'V11', 'V14', 'V24'].includes(issue.code)) {
          const list = personal.get(ev.row) ?? new Set<CauseRow>()
          list.add(item)
          personal.set(ev.row, list)
        }
      }
    }
  }
  return { related, own, personal }
}

function uniqueRequests(requests: FieldRequest[]) {
  const unique = new Map<string, FieldRequest>()
  for (const request of requests) unique.set(request.field + '/' + request.row, request)
  return [...unique.values()].sort((a, b) => fields.indexOf(a.field) - fields.indexOf(b.field) ||
    (a.row ?? 0) - (b.row ?? 0))
}

export function fieldNames(task: LeaderTask) {
  return [...new Set(task.requests.map(r => labels[r.field]))].join(', ')
}

// V2 ya resolvió las coincidencias sobre toda la hoja. No unir nombres por similitud.
function leaders(diagnosis: FteDiagnosis, model: Model, sheet: Sheet, index: ReturnType<typeof byRow>) {
  const tasks: LeaderTask[] = []
  const mentions = new Map<string, { name: string; candidates: readonly number[]; divisions: Set<string> }>()
  const references = new Map<number, LeaderTask>()
  const owners = new Map<number, LeaderTask>()
  const names = new Map<string, LeaderTask>()
  const display = new Map(model.divisions.map(g => [g.key, g.name]))
  for (const ev of diagnosis.mentions) {
    if (!ev.cell || !ev.manager) continue
    const key = ev.cell.normalized
    const ref = mentions.get(key) ?? { name: ev.cell.original, candidates: ev.manager.candidateRows, divisions: new Set<string>() }
    const division = normalizeText(ev.subject?.original.division ?? '')
    if (division) ref.divisions.add(display.get(division) ?? division)
    mentions.set(key, ref)
  }
  const byName = new Map<string, CauseRow>()
  for (const item of model.causes) {
    for (const issue of item.cause.issues) {
      if (issue.code !== 'V08' && issue.code !== 'V12' && issue.code !== 'V10') continue
      for (const ev of issue.evidence) if (ev.manager && ev.cell) byName.set(ev.cell.normalized, item)
    }
  }
  for (const [key, ref] of mentions) {
    const named = byName.get(key)
    const candidates = new Set(ref.candidates)
    const cases = new Set<CauseRow>()
    if (named) cases.add(named)
    for (const row of candidates) {
      const cells = sheet.trace.rows.get(row)!.cells
      if (cells.division.normalized) ref.divisions.add(display.get(cells.division.normalized) ?? cells.division.original)
      for (const item of index.personal.get(row) ?? []) cases.add(item)
    }
    if (!cases.size) continue
    const ambiguous = candidates.size > 1
    const row = ref.candidates[0]
    const principal = !ambiguous && !!row && sheet.trace.rows.get(row)?.status !== 'rejected' &&
      !!(index.own.get(row)?.has('V14') || index.own.get(row)?.has('V07'))
    const similar = named?.cause.issues.find(i => i.code === 'V06')?.evidence.find(e =>
      e.cell && e.cell.normalized !== key)?.cell
    const conditional = !candidates.size && named?.cause.action.newRecord === 'requires-confirmation'
    const requests = uniqueRequests([...cases].flatMap(({ cause: { action } }) =>
      [...action.missing, ...action.corrections ?? []].filter(r =>
        !candidates.size || (r.row !== undefined && candidates.has(r.row)) || (ambiguous &&
          (r.field === 'directManager' || r.field === 'divisionManager') && r.row !== undefined &&
          sheet.trace.rows.get(r.row)?.cells[r.field].normalized === key))))
    const task: LeaderTask = {
      name: candidates.size === 1 ? sheet.trace.rows.get(ref.candidates[0])!.cells.fullName.original : ref.name,
      comparison: similar && similar.original + ' · ' + similar.address,
      divisions: [...ref.divisions], cases: [...cases], requests, principal, conditional,
      problem: ambiguous ? 'Varias fichas con el mismo nombre' : !candidates.size ?
        conditional ? 'Jefe no registrado' : 'Nombre por confirmar' :
        principal ? 'Jefe principal por confirmar' : 'Datos faltantes o por corregir',
      action: ambiguous ? 'Confirme qué ficha corresponde al jefe.' :
        !candidates.size ? conditional ? 'Confirme si pertenece al equipo de Perú antes de registrarlo.' :
          'Compare los nombres antes de crear una ficha.' :
          principal ? 'Confirme si es el jefe principal o corrija el jefe directo.' : 'Complete o corrija la ficha existente.',
    }
    for (const row of candidates) owners.set(row, task)
    tasks.push(task)
    names.set(key, task)
  }
  // La falta de un responsable común es una sola decisión por división.
  for (const group of model.divisions) {
    if (!group.review?.needsLeader) continue
    const cases = group.actions.filter(item => item.types.includes('V13') || item.types.includes('V11'))
    if (!cases.length) continue
    const requests = uniqueRequests(cases.flatMap(({ cause: { action } }) =>
      [...action.missing, ...action.corrections ?? []].filter(r => r.field === 'divisionManager' && r.row &&
        !owners.get(r.row)?.requests.some(f => f.row === r.row && f.field === r.field) &&
        sheet.trace.rows.get(r.row)?.cells.division.normalized === group.key)))
    if (!requests.length) continue
    const task = { name: 'Por confirmar', divisions: [group.name], cases, requests, principal: false,
      conditional: false, problem: 'Jefe de división por confirmar', action: 'Confirme quién dirige la división.' }
    tasks.push(task)
    for (const request of requests) references.set(request.row!, task)
  }
  for (const ev of diagnosis.mentions) {
    if (ev.field !== 'directManager' || !ev.cell || !ev.row || ev.manager?.membership === 'external-confirmed') continue
    const task = names.get(ev.cell.normalized)
    if (task) references.set(ev.row, task)
  }
  tasks.sort((a, b) => Number(b.conditional) - Number(a.conditional) || a.name.localeCompare(b.name, 'es'))
  return { tasks, references, owners }
}

function describe(person: PersonTask['person'], own: Set<RuleCode>, leader?: LeaderTask): [reason: string, action: string, review: string] {
  if (own.has('V14')) return ['Figura como su propio jefe', 'Confirme si es el jefe principal o revise su jefe directo.',
    'Confirmar si es la autoridad principal o tiene un superior.']
  if (own.has('V15') || person.cycle) return ['Los jefes reportan entre sí', 'Confirme qué relación debe corregirse.',
    'Revisar quién reporta a quién en la cadena circular.']
  if (person.external) return ['Jefe externo confirmado', 'Confirme dónde mostrar al equipo.',
    'Confirmar la ubicación del equipo en su división.']
  if (own.has('V10')) return ['Varios jefes con el mismo nombre', 'Confirme a quién reporta.',
    'Confirmar a cuál de los jefes reporta.']
  if (own.has('V09')) return ['Ficha del jefe incompleta', 'Revise la ficha del jefe.',
    'Datos pendientes en la ficha del jefe.']
  if (own.has('V08')) return [leader?.problem ?? 'Jefe no registrado', 'Revise al jefe en el primer apartado.',
    'Confirmar la identidad del jefe indicado.']
  if (own.has('V07')) return ['Sin jefe directo', 'Confirme el jefe directo o si dirige el equipo.',
    'Confirmar a quién reporta o si dirige el equipo.']
  if (person.otherDivision && !person.placed) return ['Jefe de otra división', 'Confirme su ubicación y conserve el jefe si es correcto.',
    'Confirmar dónde aparece el equipo en su división. La relación puede ser válida.']
  if (person.needsLeader || own.has('V11')) return ['Jefe de división por confirmar', 'Confirme quién dirige la división.',
    'Confirmar quién dirige la división.']
  if (person.level !== null) return ['Con nivel asignado, pero pendiente', 'Revise los datos indicados en el detalle.',
    'Confirmar la ubicación en el nivel ' + person.level + '.']
  return ['El equipo no llega al jefe principal', leader ? 'Revise la jefatura superior. Conserve los vínculos válidos.' :
    'Revise dónde se conecta el equipo con su jefe superior.',
    leader ? 'Jefatura superior por revisar · ' + leader.name : 'Revisar la conexión del equipo con el jefe principal.']
}

export function buildTasks(diagnosis: FteDiagnosis, model: Model, sheet: Sheet) {
  const index = byRow(model)
  const { tasks, references, owners } = leaders(diagnosis, model, sheet, index)
  const people: PersonTask[] = []
  const inherited = new Map<number, LeaderTask>()
  for (const task of tasks) for (const item of task.cases) {
    for (const row of item.cause.affected.indirect) inherited.set(row, task)
  }
  for (const [row, person] of model.unlinked) {
    const cases = index.related.get(row) ?? []
    const own = index.own.get(row) ?? new Set<RuleCode>()
    const principal = own.has('V07') || own.has('V14')
    const direct = own.has('V08') || own.has('V09') || own.has('V10')
    const leader = direct ? references.get(row) : owners.get(row) ?? inherited.get(row) ?? references.get(row)
    const [reason, action, review] = describe(person, own, leader)
    people.push({ person, reason, action, review, cases, leader, principal })
  }
  people.sort((a, b) => a.person.name.localeCompare(b.person.name, 'es') || a.person.row - b.person.row)
  return { leaders: tasks, people }
}

export function filterPeople(people: PersonTask[], query: string, division: string) {
  const text = normalizeText(query)
  return people.filter(({ person }) => (!division || division === person.division) &&
    (!text || normalizeText(person.name + ' ' + person.manager).includes(text)))
}
