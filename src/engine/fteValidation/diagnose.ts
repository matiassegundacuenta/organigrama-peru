import { defaultFunctionalConfig } from '../../config/functionalReports'
import { reviewSheet, type Sheet } from '../../services/review'
import { headers, type ImportResult } from '../../types/employee'
import { normalizeText } from '../validation'
import type { DiagnosticMetrics, FteDiagnosis, DiagnosticCause, ViewAssessment } from '../../types/fteValidation'
import type { FunctionalConfig } from '../../types/functionalReports'
import type { ViewOptions } from '../../types/organizationView'
import { context, Draft, finish, keyFor, rank, type Context } from './context'
import { inspectManagers, type ExternalConfirmation } from './managers'
import { inspectRecords } from './records'
import { inspectStructure } from './structure'
import { assessViews } from './views'

export interface DiagnosisOptions {
  loadKey?: number
  config?: FunctionalConfig
  confirmations?: readonly ExternalConfirmation[]
  extraViews?: readonly ViewOptions[]
}

function metrics(causes: DiagnosticCause[], ctx?: Context): DiagnosticMetrics {
  const direct = new Set<number>()
  const indirect = new Set<number>()
  const divisions = new Set<string>()
  let critical = 0, pending = 0, informative = 0, observations = 0
  for (const cause of causes) {
    observations += cause.issues.length
    for (const division of cause.affected.divisions) divisions.add(division)
    if (cause.severity === 'red') critical++
    if (cause.severity === 'yellow') pending++
    if (cause.severity === 'blue') informative++
    for (const row of cause.affected.direct) direct.add(row)
    for (const row of cause.affected.indirect) indirect.add(row)
  }
  for (const row of direct) indirect.delete(row)
  const states = [...(ctx?.states.values() ?? [])]
  const unevaluated = states.filter(state => state === 'gray').length
  return {
    imported: ctx?.rows.size ?? 0, evaluated: states.length - unevaluated,
    accepted: ctx?.report.accepted.length ?? 0, rejected: ctx?.report.rejected ?? 0,
    partiallyReadable: ctx?.partial.size ?? 0, unverified: states.length - (ctx?.report.accepted.length ?? 0),
    declaredDivisions: ctx?.report.indexes.byDivision.size ?? 0, divisionsWithIssues: divisions.size,
    direct: direct.size, indirect: indirect.size, uniqueAffected: direct.size + indirect.size,
    critical, pending, informative, observations,
    missingLeaderNames: ctx?.missingNames.size ?? 0, incompleteLeaders: ctx?.incomplete.size ?? 0,
    clean: states.filter(state => state === 'green').length, unevaluated,
  }
}

function insufficient(result: ImportResult) {
  const drafts: Draft[] = []
  if (result.status === 'invalid-headers') {
    for (const item of result.sheets) {
      const d = new Draft(keyFor('header', item.sheet))
      for (const issue of item.issues) {
        const label = item.headers.filter(header => header.normalized === normalizeText(headers[issue.field]))
        const reason = issue.description
        if (label.length) {
          for (const { address, column } of label) {
            d.corrections.set(address, { field: issue.field, row: issue.row, reason, address, column })
          }
        } else d.missing.set(issue.field, { field: issue.field, row: issue.row, reason })
        d.add('V01', 'red', 'data', reason, 'Revise los nombres de las siete columnas de la hoja ' + item.sheet + '.',
          [{ source: 'header', sheet: item.sheet, row: issue.row, field: issue.field, originalIssue: issue },
            ...(label.length ? label : item.headers).map(cell => ({
              source: 'header' as const, sheet: item.sheet, row: issue.row, cell,
            }))])
      }
      drafts.push(d)
    }
  } else {
    const selection = result.status === 'selection-required'
    const message = selection ? 'Varias hojas tienen las columnas requeridas.' :
      result.status === 'processed' ? result.rows.length ? 'Ninguna ficha permite evaluar la estructura.'
        : 'La hoja no contiene registros legibles.' :
        result.status === 'unknown-sheet' ? 'La hoja elegida no se encuentra en el libro.' : 'No se pudo leer el archivo.'
    drafts.push(new Draft('workbook').add('V02', selection ? 'yellow' : 'red', 'data', message,
      selection ? 'Seleccione la hoja del periodo que desea revisar.' : 'Revise el archivo y elija una hoja con datos.',
      [{ source: 'workbook', sheet: result.status === 'processed' ? result.sheet : undefined }]))
  }
  return drafts
}

function unavailableViews(extra: readonly ViewOptions[]): ViewAssessment[] {
  const views: ViewOptions[] = [{ kind: 'corporate' }, { kind: 'national' }, ...extra]
  return views.map(options => ({
    options, status: 'not-evaluated', incomplete: null, powerPoint: 'not-evaluated',
    reasons: ['Faltan registros evaluables.'],
  }))
}

function notEvaluated(drafts: Iterable<Draft>, views: readonly ViewAssessment[]) {
  for (const d of drafts) {
    d.impacts = views.map(view => ({
      options: view.options, effect: 'not-evaluated', reason: view.reasons[0], incomplete: null, affectedRows: [],
    }))
  }
}

/** Para una sesión con revisión vigente. No vuelve a importar ni a construir el grafo. */
export function diagnoseReview(sheet: Sheet, report: ReturnType<typeof reviewSheet>,
  options: DiagnosisOptions = {}): FteDiagnosis {
  if (sheet.rows.length !== report.indexes.byRow.size ||
      sheet.rows.some(r => report.indexes.byRow.get(r.row)?.original !== r.original)) {
    throw new Error('La revisión y la hoja deben corresponder a la misma carga.')
  }
  const ctx = context(sheet, report)
  const config = options.config ?? defaultFunctionalConfig
  const extra = options.extraViews ?? []
  inspectRecords(ctx)
  inspectManagers(ctx, options.confirmations ?? [])
  const structure = inspectStructure(ctx)
  const views = report.employees ? assessViews(ctx, config, extra) : unavailableViews(extra)
  if (!report.employees) {
    for (const d of insufficient(sheet)) ctx.drafts.set(d.key, d)
    notEvaluated(ctx.drafts.values(), views)
  }
  const causes = [...ctx.drafts.values()].map(d => finish(d, ctx)).sort((a, b) =>
    rank[b.severity] - rank[a.severity] || a.key.localeCompare(b.key, 'es'))
  return {
    ...structure, sheet: sheet.sheet, loadKey: options.loadKey ?? 0, configVersion: config.version,
    approvedRootIds: [...report.graph.rootIds], causes, views, mentions: ctx.mentions,
    recordStates: ctx.states, metrics: metrics(causes, ctx), status: sheet.rows.length ? 'evaluated' : 'not-evaluated',
    missingNames: [...ctx.missingNames].sort(), incompleteLeaderRows: [...ctx.incomplete].sort((a, b) => a - b),
  }
}

/** Punto de entrada para resultados de lectura, incluso antes de seleccionar una hoja. */
export function diagnoseFte(result: ImportResult, options: DiagnosisOptions & {
  approvedRootIds?: readonly string[]
} = {}): FteDiagnosis {
  if (result.status === 'processed') return diagnoseReview(result, reviewSheet(result, options.approvedRootIds ?? []), options)
  const drafts = insufficient(result)
  const views = unavailableViews(options.extraViews ?? [])
  notEvaluated(drafts, views)
  const causes = drafts.map(d => finish(d))
  return {
    status: 'not-evaluated', sheet: '', loadKey: options.loadKey ?? 0,
    configVersion: (options.config ?? defaultFunctionalConfig).version, approvedRootIds: [],
    causes, metrics: metrics(causes), recordStates: new Map(), components: [], mentions: [],
    views, missingNames: [], incompleteLeaderRows: [],
    pathFor: () => ({ rows: [], end: 'not-evaluated' }),
  }
}
