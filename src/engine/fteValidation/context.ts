import type { Sheet, reviewSheet } from '../../services/review'
import type { EmployeeField, ValidatedRow } from '../../types/employee'
import type {
  CellEvidence, DiagnosticCause, Evidence, FieldRequest, FteIssue, RecordState, RuleCode, Severity, ViewImpact,
} from '../../types/fteValidation'
import type { IssueImpact } from '../../types/organizationView'

export const rank = { gray: 0, green: 1, blue: 2, yellow: 3, red: 4 }
export const ordered = (values: Iterable<number>) => [...new Set(values)].sort((a, b) => a - b)
export const keyFor = (...parts: (string | number)[]) => JSON.stringify(parts)
export const leaderKey = (name: string) => keyFor('leader', name)
export const rowKey = (record: ValidatedRow, report: Report) =>
  (report.indexes.byId.get(record.normalized.id)?.length ?? 0) > 1
    ? keyFor('duplicates', report.indexes.byId.get(record.normalized.id)![0].row)
    : keyFor('row', record.row)

type Report = ReturnType<typeof reviewSheet>
type TechnicalIssue = IssueImpact['issue']
type Action = DiagnosticCause['action']

export class Draft {
  issues: FteIssue[] = []
  direct = new Set<number>()
  propagate = new Set<number>()
  indirect = new Set<number>()
  declarants = new Set<number>()
  related = new Set<number>()
  divisions = new Set<string>()
  breaks = new Map<number, CellEvidence>()
  missing = new Map<string, FieldRequest>()
  corrections = new Map<string, FieldRequest>()
  impacts: ViewImpact[] = []
  paths: DiagnosticCause['affected']['paths'] = []
  severity: Severity = 'blue'
  owner: Action['owner'] = 'hr'
  newRecord: Action['newRecord'] = 'not-applicable'
  recommendation = ''
  key: string

  constructor(key: string) {
    this.key = key
  }

  add(code: RuleCode, severity: Severity, category: FteIssue['category'], description: string,
    recommendation: string, evidence: Evidence[]) {
    if (!this.issues.length || rank[severity] > rank[this.severity]) {
      this.severity = severity
      this.recommendation = recommendation
    }
    this.issues.push({
      key: keyFor(this.key, code, this.issues.length), causeKey: this.key, code, severity,
      category, description, recommendation, evidence,
    })
    for (const item of evidence) if (item.row !== undefined) this.related.add(item.row)
    return this
  }
}

export function context(sheet: Sheet, report: Report) {
  const drafts = new Map<string, Draft>()
  const mentions: Evidence[] = []
  const missingNames = new Set<string>()
  const incomplete = new Set<number>()
  const partial = new Set<number>()
  const states = new Map<number, RecordState>()
  const rows = report.indexes.byRow
  const byId = new Map(report.accepted.map(r => [r.normalized.id, r.row]))
  const issues = new Map<number, TechnicalIssue[]>()
  for (const issue of report.graph.issues) {
    const row = 'row' in issue ? issue.row : byId.get(issue.id)
    if (row === undefined) continue
    const list = issues.get(row) ?? []
    list.push(issue)
    issues.set(row, list)
  }
  for (const row of sheet.trace.rows.keys()) states.set(row, rows.has(row) ? 'green' : 'gray')

  function draft(key: string) {
    const d = drafts.get(key) ?? new Draft(key)
    drafts.set(key, d)
    return d
  }
  function mark(row: number, severity: Severity) {
    const current = states.get(row)
    if (current && current !== 'gray' && rank[severity] > rank[current]) states.set(row, severity)
  }
  function evidence(row: number, field: EmployeeField, code?: TechnicalIssue['code']): Evidence {
    const record = rows.get(row)
    const relation = report.indexes.relationsByRow.get(row)
    return {
      source: 'cell', sheet: sheet.sheet, row, field, cell: sheet.trace.rows.get(row)!.cells[field],
      subject: record && relation ? { row, original: record.original, identity: relation.identity } : undefined,
      originalIssue: code && issues.get(row)?.find(i => i.code === code && 'field' in i && i.field === field),
    }
  }
  function request(d: Draft, field: EmployeeField, reason: string, row?: number, correction = false) {
    const cell = row === undefined ? undefined : sheet.trace.rows.get(row)?.cells[field]
    const group = correction ? d.corrections : d.missing
    const key = keyFor(field, row ?? 'new')
    if (!group.has(key)) group.set(key, {
      field, reason, row, column: sheet.trace.headers[field].column, address: cell?.address,
    })
  }
  function affect(d: Draft, row: number, severity: Severity, propagate = false) {
    d.related.add(row)
    mark(row, severity)
    if (severity !== 'blue' && report.indexes.relationsByRow.get(row)?.identity.kind === 'verified') {
      d.direct.add(row)
      if (propagate) d.propagate.add(row)
    }
  }
  return { sheet, report, rows, byId, issues, drafts, mentions, missingNames, incomplete, partial, states,
    draft, mark, evidence, request, affect }
}

export type Context = ReturnType<typeof context>

export function finish(d: Draft, ctx?: Context): DiagnosticCause {
  const unidentified: number[] = []
  for (const row of d.related) {
    const division = ctx?.rows.get(row)?.normalized.division
    if (division) d.divisions.add(division)
    if (ctx && ctx.report.indexes.relationsByRow.get(row)?.identity.kind !== 'verified') unidentified.push(row)
  }
  return {
    key: d.key, severity: d.severity, issues: d.issues,
    resolution: d.severity === 'red' ? 'open' : d.severity === 'yellow' ? 'needs-confirmation' : 'confirmed',
    action: {
      owner: d.owner, recommendation: d.recommendation, newRecord: d.newRecord,
      missing: [...d.missing.values()], corrections: [...d.corrections.values()],
    },
    relatedRows: ordered(d.related), breaks: [...d.breaks.values()], impacts: d.impacts,
    affected: {
      direct: ordered(d.direct), indirect: ordered(d.indirect), declarants: ordered(d.declarants),
      unidentified: ordered(unidentified), divisions: [...d.divisions].sort(), paths: d.paths,
    },
  }
}
