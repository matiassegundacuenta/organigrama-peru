import type { HierarchyEmployee, HierarchyIssue } from './hierarchy'
import type { ExternalManager, FunctionalIssue, OrganizationConnection } from './functionalReports'

export type ViewOptions = (
  | { kind: 'corporate' }
  | { kind: 'division'; division: string; superiorId?: string }
  | { kind: 'area'; division: string; area: string }
) & {
  reports?: 'direct' | 'all'
  levels?: 'corporate' | 'relative'
}

export interface ViewNode {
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

export interface OrganizationView {
  invalidSuperior: boolean
  generalIssueCount: number
  missingCorporateLevels: boolean
  rootIds: string[]
  nodes: ViewNode[]
  employeeCount: number
  incomplete: boolean
  unresolvedLeaderNames: string[]
  outsideBranchIds: string[]
  otherDivisionIds: string[]
  affectedIds: string[]
  issues: (HierarchyIssue | FunctionalIssue)[]
  functionalConfigVersion: string
  externalManagers: ExternalManager[]
  connections: OrganizationConnection[]
}
