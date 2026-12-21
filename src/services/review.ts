import { defaultFunctionalConfig } from '../config/functionalReports'
import { resolveFunctionalReports } from '../engine/functionalReports'
import { buildIndexedHierarchy } from '../engine/hierarchy'
import { reviewIndexes } from '../engine/reviewIndexes'
import { validateEmployees } from '../engine/validation'
import type { ImportResult, ValidationIssue } from '../types/employee'
import type { HierarchyIssue } from '../types/hierarchy'
import type { FunctionalIssue } from '../types/functionalReports'

export type Sheet = Extract<ImportResult, { status: 'processed' }>
export type Finding = {
  sheet: string
  row?: number
  issue: ValidationIssue | HierarchyIssue | FunctionalIssue
}

export function reviewSheet(sheet: Sheet, approvedRootIds: readonly string[]) {
  // La aprobación cambia la validación de jefaturas vacías.
  const validation = approvedRootIds.length ? validateEmployees(sheet.rows, approvedRootIds) : sheet
  const hierarchy = buildIndexedHierarchy(validation, { approvedRootIds })
  const { graph } = hierarchy
  const indexes = reviewIndexes(hierarchy, approvedRootIds)
  const functional = resolveFunctionalReports(graph, defaultFunctionalConfig)
  const accepted = validation.rows.filter(row => row.status !== 'rejected')
  const numbers = new Map(accepted.map(row => [row.normalized.id, row.row]))
  const findings: Finding[] = [...graph.issues, ...functional.issues].map(issue => ({
    sheet: sheet.sheet, row: 'row' in issue ? issue.row : numbers.get(issue.id), issue,
  }))
  const complete = graph.rootIds.length > 0 && !graph.rejectedRows.length &&
    graph.employees.every(employee => employee.status === 'valid' && employee.level !== null) &&
    !functional.issues.length

  return {
    graph, complete, findings, accepted, indexes,
    rejected: graph.rejectedRows.length,
    employees: graph.employees.length,
    divisions: new Set(accepted.map(({ normalized }) => normalized.division)).size,
    areas: new Set(accepted.map(({ normalized }) =>
      JSON.stringify([normalized.division, normalized.area]))).size,
  }
}
