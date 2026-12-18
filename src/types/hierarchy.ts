import type { Employee, ValidatedRow, ValidationIssue } from './employee'

export interface HierarchyConfig {
  approvedRootIds: readonly string[]
}

export interface HierarchyEmployee {
  regional?: boolean
  id: string
  original: Employee
  managerId: string | null
  level: number | null
  directReports: number
  // Un ciclo impide obtener un total de descendientes sin contar dos veces.
  indirectReports: number | null
  status: 'valid' | 'pending' | 'blocked'
  affectedById: string | null
}

export type HierarchyIssue = { id: string } & (
  | ValidationIssue
  | {
      field: 'directManager'
      description: string
    } & (
      | { code: 'E002' | 'E003' | 'E004'; severity: 'error'; status: 'pending' }
      | { code: 'E005'; severity: 'error'; status: 'blocked' }
      | { code: 'E004' | 'E009'; severity: 'warning'; status: 'notice' }
    )
)

export interface HierarchyResult {
  employees: HierarchyEmployee[]
  rootIds: string[]
  rejectedRows: ValidatedRow[]
  issues: HierarchyIssue[]
}
