import type { HierarchyEmployee, HierarchyIssue } from './hierarchy'
import type { ExternalManager, FunctionalIssue, OrganizationConnection } from './functionalReports'

export type ViewOptions = (
  | { kind: 'corporate' }
  | { kind: 'national' }
  | { kind: 'division'; division: string; superiorId?: string }
  | { kind: 'area'; division: string; area: string }
) & {
  reports?: 'direct' | 'all'
  levels?: 'corporate' | 'relative'
}

export interface EmployeeNode {
  visualKey: string
  regional?: boolean
  originDivision?: string
  kind: 'person' | 'group' | 'context'
  memberIds: string[]
  managerId: string | null
  level: number | null
  corporateLevel: number | null
  fullName: string | null
  position: string
  quantity: number
  status: HierarchyEmployee['status']
}

export interface ProvisionalLeader {
  kind: 'provisional'
  id: string
  fullName: string
  role: 'Jefe de división'
  position: null
  originDivision?: never
  memberIds: string[]
  managerId: null
  level: 1
  corporateLevel: null
  quantity: 0
  status: 'valid'
}

export type ViewNode = EmployeeNode | ProvisionalLeader

interface ProvisionalNotice {
  id: string
  code: 'E010'
  severity: 'warning'
  status: 'notice'
  description: string
}

export interface IssueImpact {
  issue: HierarchyIssue | FunctionalIssue | ProvisionalNotice
  effect: 'general' | 'notice' | 'blocking'
  reason: string
  affectedIds: string[]
}

export interface OrganizationView {
  impacts: IssueImpact[]
  invalidSuperior: boolean
  generalIssueCount: number
  missingCorporateLevels: boolean
  rootIds: string[]
  nodes: ViewNode[]
  employeeCount: number
  national?: { workforce: number; represented: number; unconfirmed: string[] }
  scopeCount: number
  linkedCount: number
  rejectedCount: number
  directCount: number
  indirectCount: number
  pending: { id: string; managerId: string | null; reason: string }[]
  incomplete: boolean
  unresolvedLeaderNames: string[]
  outsideBranchIds: string[]
  otherDivisionIds: string[]
  affectedIds: string[]
  issues: (HierarchyIssue | FunctionalIssue | ProvisionalNotice)[]
  functionalConfigVersion: string
  externalManagers: ExternalManager[]
  connections: OrganizationConnection[]
}
