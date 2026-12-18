export interface FunctionalReport {
  employeeId: string
  internalManagerId?: string
  externalManagerId?: string
  externalManagerName?: string
  /** Solo para comprobar la vigencia. Nunca sustituye al jefe del FTE. */
  expectedLocalManagerId?: string | null
}

/** Autorización explícita de ubicación para una sola gerencia. */
export interface LocalPlacement {
  division: string
  employeeId: string
  expectedManagerId: string
  managerId: string
}

export interface FunctionalConfig {
  localPlacements?: readonly LocalPlacement[]
  version: string
  functionalReports: readonly FunctionalReport[]
}

export interface ExternalManager {
  id: string
  name: string
}

export interface FunctionalIssue {
  id: string
  code: 'E008'
  severity: 'warning'
  status: 'pending'
  description: string
}

export interface FunctionalConnection {
  type: 'functional'
  line: 'dotted'
  managerType: 'internal' | 'external'
  managerId: string
  employeeId: string
}

export type OrganizationConnection = FunctionalConnection | {
  type: 'hierarchical'
  line: 'solid'
  managerId: string
  employeeId: string
}
