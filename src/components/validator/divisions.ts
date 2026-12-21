import type { Sheet } from '../../services/review'
import type { Evidence, FteDiagnosis, ViewAssessment } from '../../types/fteValidation'
import { normalizeText } from '../../engine/validation'
import type { CauseRow } from './model'

type Review = NonNullable<ViewAssessment['divisionReview']>
type PendingRow = Review['pending'][number]

export interface Division {
  key: string
  name: string
  evaluated: number
  affected: number
  status: ViewAssessment['status']
  counts?: ViewAssessment['counts']
  review?: Review
  pending: ReturnType<typeof pendingPerson>[]
  additional: ReturnType<typeof pendingPerson>[]
  missing: Set<string>
  actions: CauseRow[]
  notices: number
  general: CauseRow[]
  corrections: number
}

export function divisionFor(key: string, name: string): Division {
  return { key, name: name.trim() || 'Sin división', evaluated: 0, affected: 0, status: 'not-evaluated',
    pending: [], additional: [], missing: new Set(), actions: [], notices: 0, general: [], corrections: 0 }
}

export function divisionState(group: Division) {
  if (!group.counts?.own) return 'Sin evaluar'
  switch (group.status) {
    case 'incomplete': return 'Incompleta'
    case 'pending': return 'Por revisar'
    case 'not-evaluated': return 'Sin evaluar'
    case 'recovered': return 'Completa con observaciones'
    case 'complete': return group.notices || group.actions.length ? 'Completa con observaciones' : 'Completa'
  }
}

function explanation(item: PendingRow, mention: Evidence | undefined, otherDivision: boolean, needsLeader: boolean) {
  const match = mention?.manager?.match
  if (item.cycle) return 'La lista de jefes vuelve a la misma persona. Revise quién reporta a quién.'
  if (match === 'ambiguous') return 'Varias fichas coinciden con el nombre del jefe. Confirme cuál corresponde.'
  if (match === 'rejected') return 'La ficha del jefe fue rechazada. Corrija esa ficha antes de vincular al equipo.'
  if (match === 'possible-typo') return 'Hay nombres parecidos. Confirme cómo se escribe el nombre del jefe.'
  if (mention?.manager?.membership === 'external-confirmed') {
    return 'El jefe externo está confirmado. Revise dónde mostrar al colaborador sin registrar otra ficha.'
  }
  if (match === 'absent') {
    return 'Jefe no registrado. Verifique el nombre y confirme si corresponde incluir su ficha.'
  }
  if (needsLeader) return 'Falta confirmar el jefe principal de la división. Revise quién dirige el equipo.'
  if (otherDivision) return 'Jefe de otra división. Su línea de reporte no llega al jefe principal de esta división.'
  if (!item.managerRow && !mention) return 'Falta indicar el jefe directo o confirmar si esta persona dirige el equipo.'
  return 'El equipo de este colaborador no está conectado con el jefe principal. Revise dónde debe aparecer.'
}

function pendingPerson(item: PendingRow, group: Division, sheet: Sheet, mention?: Evidence, approved = false,
  level: number | null = null) {
  const cells = sheet.trace.rows.get(item.row)!.cells
  // La ubicación local de V2 puede ser distinta del jefe directo declarado en el Excel.
  const match = mention?.manager
  const declaredRow = match?.match === 'unique' || match?.match === 'incomplete' ? match.candidateRows[0] : undefined
  const boss = declaredRow ? sheet.trace.rows.get(declaredRow)?.cells : undefined
  const otherDivision = !!boss && boss.division.normalized !== group.key
  const placed = item.managerRow && item.managerRow !== declaredRow
    ? sheet.trace.rows.get(item.managerRow)?.cells.fullName.original : undefined
  return {
    ...item, name: cells.fullName.original, division: group.name, level, declared: cells.directManager, declaredRow, placed,
    manager: boss?.fullName.original || cells.directManager.original || 'Sin indicar',
    needsLeader: !!group.review?.needsLeader, external: match?.membership === 'external-confirmed',
    managerDivision: boss?.division.original, otherDivision,
    // Una ficha rechazada puede aportar una división declarada, sin acreditar un enlace válido.
    reportedDivision: match?.match === 'rejected' && match.candidateRows.length === 1
      ? sheet.trace.rows.get(match.candidateRows[0])?.cells.division.original : boss?.division.original,
    explanation: approved ? 'Es un jefe principal confirmado. Revise su ubicación en el organigrama de esta división.' :
      placed ? 'La ubicación acordada para esta división aún no conecta al colaborador con el jefe principal.' :
        explanation(item, mention, otherDivision, !!group.review?.needsLeader),
  }
}

export function attachViews(groups: Map<string, Division>, diagnosis: FteDiagnosis, sheet: Sheet) {
  const mentions = new Map<number, Evidence>()
  const approved = new Set(diagnosis.approvedRootIds)
  for (const ev of diagnosis.mentions) {
    if (ev.field === 'directManager' && ev.row !== undefined) mentions.set(ev.row, ev)
  }
  for (const view of diagnosis.views) {
    if (view.options.kind !== 'division' || !view.divisionReview) continue
    const group = groups.get(normalizeText(view.options.division))
    if (!group) continue
    group.status = view.status
    group.counts = view.counts
    group.review = view.divisionReview
    group.additional = view.divisionReview.additional.map(item =>
      pendingPerson({ ...item, cycle: false }, group, sheet, mentions.get(item.row), false, item.level))
    group.pending = view.divisionReview.pending.map(item => pendingPerson(item, group, sheet, mentions.get(item.row),
      approved.has(sheet.trace.rows.get(item.row)!.cells.id.normalized)))
  }
}

// Una dependencia indirecta o una restricción corporativa no genera trabajo propio
// en todas las divisiones mencionadas. Se atribuye la acción a la evidencia de origen.
export function assignCase(item: CauseRow, groups: Map<string, Division>, rows: Map<number, string>,
  missingNames: Set<string>) {
  const { cause, types } = item
  const origins = new Set<string>()
  const missing = new Map<string, string>()
  const add = (row?: number) => {
    const key = row === undefined ? undefined : rows.get(row)
    if (key !== undefined) origins.add(key)
  }
  for (const request of [...cause.action.missing, ...cause.action.corrections ?? []]) add(request.row)
  for (const issue of cause.issues) {
    if (issue.code === 'V08' || issue.code === 'V12') {
      for (const e of issue.evidence) {
        add(e.row)
        const name = e.cell?.normalized
        const key = e.row === undefined ? undefined : rows.get(e.row)
        if (key !== undefined && name && missingNames.has(name)) missing.set(key, name)
      }
    }
  }
  if (!origins.size) {
    const primary = cause.issues.find(i => i.severity === cause.severity)!
    for (const ev of primary.evidence) add(ev.row)
  }
  const seen = new Set<string>()
  for (const impact of cause.impacts) {
    if (impact.options.kind !== 'division') continue
    const key = normalizeText(impact.options.division)
    const group = groups.get(key)
    // V2 evalúa primero todas las divisiones y después las vistas opcionales.
    if (!group || seen.has(key)) continue
    seen.add(key)
    const local = origins.has(key) && impact.effect !== 'general' && impact.effect !== 'outside'
    const name = missing.get(key)
    if (local && name) group.missing.add(name)
    if (local && cause.severity !== 'blue') group.actions.push(item)
    else if (types.includes('V17') && cause.severity === 'blue') continue
    else if (local || (types.includes('V26') && impact.effect === 'blocking')) group.notices++
    else if (item.divisionKeys.includes(key)) group.general.push(item)
  }
  // En hojas sin fichas aceptadas no se construyen vistas de división.
  for (const key of origins) {
    const group = groups.get(key)
    if (group && !group.review && cause.severity !== 'blue') group.actions.push(item)
  }
}
