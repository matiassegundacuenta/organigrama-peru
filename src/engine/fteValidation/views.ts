import { buildOrganizationView } from '../organizationView'
import { normalizeText } from '../validation'
import type { FunctionalConfig } from '../../types/functionalReports'
import type { OrganizationView, ViewOptions, IssueImpact } from '../../types/organizationView'
import type { ViewAssessment, ViewImpact, Evidence } from '../../types/fteValidation'
import { type Context, type Draft, keyFor, leaderKey, ordered } from './context'
import { flagOverlap } from './managers'

function summarize(options: ViewOptions, view: OrganizationView): ViewAssessment {
  const reasons: string[] = []
  const provisional = view.issues.some(i => i.code === 'E010')
  if (!view.rootIds.length) reasons.push('Falta una raíz identificada.')
  if (view.rootIds.length > 1 && options.kind !== 'corporate') reasons.push('La vista requiere una entrada común.')
  if (view.unresolvedLeaderNames.length) reasons.push('Hay jefaturas de división sin resolver.')
  if (view.pending.length) reasons.push('Quedan ramas sin vincular.')
  if (view.rejectedCount) reasons.push('Hay fichas rechazadas en este ámbito.')
  if (view.missingCorporateLevels) reasons.push('Faltan niveles corporativos.')
  if (view.invalidSuperior) reasons.push('El superior seleccionado ya no es válido.')
  if (view.issues.some(i => i.code === 'E008')) reasons.push('Revise la configuración de este ámbito.')
  if (provisional) reasons.push('Se muestra una referencia provisional de cero FTE.')
  if (view.incomplete && !reasons.length) reasons.push('Quedan relaciones pendientes o bloqueadas.')
  const pending = view.incomplete && !view.rejectedCount && !view.issues.some(i =>
    i.status !== 'notice' && ['E002', 'E003', 'E005'].includes(i.code))
  return {
    options, reasons, incomplete: view.incomplete, powerPoint: 'not-evaluated',
    counts: {
      own: view.scopeCount, linked: view.linkedCount, pending: view.pending.length,
      visible: view.employeeCount, nationalWorkforce: view.national?.workforce,
      references: view.nodes.filter(node => node.quantity === 0).length + view.externalManagers.length,
    },
    status: view.incomplete ? pending ? 'pending' : 'incomplete' : provisional ? 'recovered' : 'complete',
  }
}

function divisionDeclarations(ctx: Context, view: OrganizationView, division: string) {
  const members = ctx.report.indexes.byDivision.get(division) ?? []
  const declarations = new Set(members.map(r => r.normalized.divisionManager).filter(Boolean))
  if (declarations.size < 2) return
  // V2 acepta una discrepancia en la fila del único candidato. Nunca escoger por frecuencia.
  const others = members.filter(r => r.normalized.id !== view.rootIds[0])
  if (view.rootIds.length === 1 && new Set(others.map(r => r.normalized.divisionManager)).size === 1) return
  const d = ctx.draft(keyFor('division', division))
  const severity = view.rootIds.length ? 'yellow' : 'red'
  const rows = members.filter(r => r.normalized.divisionManager)
  d.add('V13', severity, 'relationship', 'Las fichas de la división declaran responsables distintos.',
    'Confirme quién dirige la división y revise únicamente las declaraciones discrepantes.',
    rows.map(r => ctx.evidence(r.row, 'divisionManager')))
  for (const { row } of rows) {
    d.declarants.add(row)
    ctx.affect(d, row, severity)
    ctx.request(d, 'divisionManager', 'Contrastar las declaraciones de la división.', row, true)
  }
}

type Source = IssueImpact['issue']
function configKey(issue: Source) {
  return keyFor('config', issue.id, issue.description)
}

function inspectConfiguration(ctx: Context, view: OrganizationView, options: ViewOptions) {
  for (const issue of view.issues) {
    if (issue.code !== 'E008') continue
    const key = configKey(issue)
    if (ctx.drafts.has(key)) continue
    const d = ctx.draft(key)
    const severity = /ciclo|propio empleado|ID externo coincide/.test(issue.description) ? 'red' : 'yellow'
    const row = ctx.byId.get(issue.id)
    const ev: Evidence = { source: 'configuration', originalIssue: issue, row }
    if (row) ev.subject = ctx.evidence(row, 'directManager').subject
    if (options.kind === 'division') d.divisions.add(normalizeText(options.division))
    d.owner = 'support'
    d.add('V19', severity, 'configuration', issue.description,
      'Solicite al responsable de configuración que confirme la asignación y su vigencia.', [ev])
    if (issue.description.includes('ID externo coincide')) {
      d.add('V23', 'yellow', 'confirmation', 'La identificación externa podría coincidir con otra ficha.',
        'Revise la identificación externa y su nombre. No contabilice dos veces a la misma persona.', [ev])
      d.newRecord = 'excluded'
    }
    if (row) ctx.affect(d, row, severity)
  }
  if (options.kind !== 'corporate') return
  for (const external of view.externalManagers) {
    const d = ctx.draft(keyFor('functional', external.id))
    const evidence: Evidence[] = []
    for (const edge of view.connections) {
      if (edge.type !== 'functional' || edge.managerId !== external.id) continue
      const row = ctx.byId.get(edge.employeeId)!
      evidence.push({ source: 'configuration', row, detail: external.name,
        subject: ctx.evidence(row, 'directManager').subject })
      ctx.affect(d, row, 'blue')
    }
    d.add('V21', 'blue', 'configuration', 'Hay una jefatura funcional externa confirmada.',
      'Mantenga la referencia funcional separada de la jefatura directa. Su referencia aporta cero FTE.', evidence)
    d.newRecord = 'excluded'
    const name = normalizeText(external.name)
    flagOverlap(ctx, name, evidence)
    const absent = ctx.drafts.get(leaderKey(name))
    if (absent?.newRecord === 'requires-confirmation') {
      absent.add('V23', 'yellow', 'confirmation', 'El nombre coincide con una referencia funcional externa.',
        'Confirme si se trata de la misma persona antes de considerar una ficha nueva.', evidence)
      absent.newRecord = 'excluded'
      absent.recommendation = 'Contraste la mención con la referencia externa sin asumir que representan una sola identidad.'
      absent.missing.clear()
      ctx.missingNames.delete(name)
    }
  }
}

function viewIndex(ctx: Context, options: ViewOptions, config: FunctionalConfig, global: boolean) {
  const view = buildOrganizationView(ctx.report.graph, options, config)
  const summary = summarize(options, view)
  // Conservar la selección exacta de V2 antes de descartar la vista. Los filtros
  // adicionales de presentación no reemplazan el resultado de la división.
  if (global && options.kind === 'division') {
    const listed = new Set(view.pending.map(p => p.id))
    const reasons = new Map(view.issues.filter(i => i.status !== 'notice').map(i => [i.id, i.description]))
    const additional = view.nodes.flatMap(node => {
      if (node.kind === 'context' || !node.quantity || (node.level !== null && node.status === 'valid')) return []
      return node.memberIds.filter(id => !listed.has(id)).map(id => ({
        row: ctx.byId.get(id)!, level: node.level,
        reason: reasons.get(id) ?? (node.level === null ? 'Sin nivel en la división.' : 'Pendiente en el organigrama.'),
      }))
    })
    summary.divisionReview = {
      additional,
      provisionalLeader: view.nodes.find(n => n.kind === 'provisional')?.fullName,
      needsLeader: view.rootIds.length !== 1 || view.unresolvedLeaderNames.length > 0,
      pending: view.pending.map(item => {
        const row = ctx.byId.get(item.id)!
        return {
          row, managerRow: item.managerId === null ? undefined : ctx.byId.get(item.managerId),
          reason: item.reason, cycle: ctx.report.indexes.relationsByRow.get(row)?.effective.kind === 'cycle',
        }
      }),
    }
  }
  const division = 'division' in options ? normalizeText(options.division) : undefined
  const scope = new Set<number>()
  const nationalIds = options.kind === 'national' ? new Set(view.nodes.flatMap(node =>
    node.quantity ? node.memberIds : [])) : undefined
  const area = options.kind === 'area' ? normalizeText(options.area) : undefined
  for (const { row, normalized: r } of ctx.rows.values()) {
    if (division !== undefined && division !== r.division) continue
    if (area !== undefined && area !== r.area) continue
    if (nationalIds && !nationalIds.has(r.id)) continue
    scope.add(row)
  }
  if (global && options.kind === 'division') divisionDeclarations(ctx, view, division!)
  if (global) inspectConfiguration(ctx, view, options)
  const exceptions = new Set<Draft>()
  const restrictions = new Set<Draft>()
  const impacts = new Map<Source, IssueImpact>()
  const configs = new Map<string, IssueImpact>()
  for (const impact of view.impacts) {
    impacts.set(impact.issue, impact)
    if (impact.issue.code === 'E008') configs.set(configKey(impact.issue), impact)
    if (global && impact.issue.code === 'E009' && impact.effect === 'blocking' && options.kind === 'division') {
      const row = ctx.byId.get(impact.issue.id)!
      const d = ctx.draft(keyFor('placement', row))
      d.add('V18', 'yellow', 'confirmation', 'La rama sale de la gerencia y queda sin ubicación local confirmada.',
        'Confirme la ubicación local de esta rama sin cambiar una jefatura directa válida.',
        [ctx.evidence(row, 'directManager', 'E009')])
      ctx.affect(d, row, 'yellow')
      restrictions.add(d)
    }
  }
  for (const node of view.nodes) {
    if (node.kind !== 'provisional') continue
    const issue = view.issues.find(i => i.code === 'E010' && i.id === node.id)
    if (!issue) continue
    const d = ctx.drafts.get(leaderKey(normalizeText(node.fullName)))
    if (!d) continue
    exceptions.add(d)
    if (!global) continue
    d.add('V20', 'blue', 'generator', 'Se muestra una jefatura provisional sin ficha propia.',
      'Revise la solicitud global de esta jefatura. La referencia provisional no incrementa la plantilla.',
      [{ source: 'view', originalIssue: issue, detail: node.fullName }])
    if (division) d.divisions.add(division)
  }
  if (global && (view.incomplete || view.invalidSuperior)) {
    const d = ctx.draft(keyFor('view', JSON.stringify(options)))
    if (division) d.divisions.add(division)
    const affected = new Set([...view.affectedIds, ...view.outsideBranchIds])
    if (view.rootIds.length > 1) for (const id of view.rootIds) affected.add(id)
    for (const row of scope) {
      const record = ctx.rows.get(row)!
      if (affected.has(record.normalized.id) || record.status === 'rejected') d.related.add(row)
    }
    d.add('V26', 'blue', 'generator', summary.reasons.join(' '),
      'Revise las restricciones de esta vista. No cambie una relación válida solo para completar el organigrama.',
      [{ source: 'view', detail: summary.reasons.join(' ') }])
    restrictions.add(d)
  }
  const duplicate = new Set<string>()
  for (const node of global ? view.nodes : []) {
    if (!node.quantity) continue
    for (const id of node.memberIds) {
      if (duplicate.has(id)) {
        const row = ctx.byId.get(id)!
        const d = ctx.draft(keyFor('count', row))
        d.owner = 'support'
        d.add('V23', 'red', 'generator', 'Una misma identidad contribuye varias veces en esta vista.',
          'Solicite una conciliación del recuento antes de utilizar el total.', [ctx.evidence(row, 'id')])
        ctx.affect(d, row, 'red')
        restrictions.add(d)
      }
      duplicate.add(id)
    }
  }

  function impactFor(d: Draft): ViewImpact {
    const related = new Set<number>()
    for (const row of d.related) if (scope.has(row)) related.add(row)
    let block: string | undefined
    let notice: string | undefined
    let general: string | undefined
    for (const issue of d.issues) for (const ev of issue.evidence) {
      const source = ev.originalIssue
      if (!source || !('id' in source)) continue
      const impact = source.code === 'E008' ? configs.get(configKey(source)) : impacts.get(source)
      if (!impact) continue
      if (impact.effect === 'blocking') block = impact.reason
      if (impact.effect === 'notice') notice = impact.reason
      if (impact.effect === 'general') general = impact.reason
      for (const id of impact.affectedIds) {
        const row = ctx.byId.get(id)
        if (row !== undefined) related.add(row)
      }
    }
    const base = { options, incomplete: view.incomplete, affectedRows: ordered(related) }
    if (restrictions.has(d)) return { ...base, effect: view.incomplete ? 'blocking' : 'notice', reason: summary.reasons.join(' ') }
    if (d.issues.some(i => i.code === 'V26')) return { ...base, effect: 'outside', reason: 'Otra selección.' }
    if (block) return { ...base, effect: 'blocking', reason: block }
    if (exceptions.has(d) && !view.incomplete) {
      return { ...base, effect: 'resolved-locally', reason: 'La vista recupera la jefatura provisional.' }
    }
    if (options.kind === 'division' && view.unresolvedLeaderNames.length && d.declarants.size &&
        [...d.declarants].some(row => scope.has(row))) {
      return { ...base, effect: 'blocking', reason: 'No se pudo confirmar la jefatura de la división.' }
    }
    if (notice || exceptions.has(d)) return { ...base, effect: 'notice', reason: notice ?? 'Referencia provisional.' }
    if (!related.size) return { ...base, effect: 'outside', reason: 'Fuera del ámbito evaluado.' }
    return { ...base, effect: general ? 'general' : 'notice', reason: general ?? 'Sin bloqueo específico comprobado.' }
  }
  return { summary, impactFor }
}

export function assessViews(ctx: Context, config: FunctionalConfig, extra: readonly ViewOptions[]) {
  const options: ViewOptions[] = [{ kind: 'corporate' }, { kind: 'national' }]
  for (const division of [...ctx.report.indexes.byDivision.keys()].sort()) options.push({ kind: 'division', division })
  const indexes = options.map(o => viewIndex(ctx, o, config, true))
  const seen = new Set(options.map(o => JSON.stringify(o)))
  // Una consulta de otra área o filtro solo aporta evidencia de impacto.
  for (const requested of extra) {
    const key = JSON.stringify(requested)
    if (seen.has(key)) continue
    seen.add(key)
    indexes.push(viewIndex(ctx, requested, config, false))
  }
  for (const d of ctx.drafts.values()) d.impacts = indexes.map(v => v.impactFor(d))
  return indexes.map(v => v.summary)
}
