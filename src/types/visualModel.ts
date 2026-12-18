import type { OrganizationConnection } from './functionalReports'
import type { EmployeeNode } from './organizationView'

export interface Point {
  x: number
  y: number
}

export interface VisualNode extends Point {
  regional?: boolean
  id: string
  kind: EmployeeNode['kind'] | 'external'
  isLeader: boolean
  memberIds: string[]
  quantity: number
  level: number | null
  corporateLevel: number | null
  status: EmployeeNode['status']
  title: string[]
  subtitle: string[]
  note: string
  width: number
  height: number
}

export interface VisualEdge {
  id: string
  source: string
  target: string
  type: OrganizationConnection['type']
  connections: OrganizationConnection[]
  points: Point[]
}

export interface VisualModel {
  footer?: string
  nodes: VisualNode[]
  edges: VisualEdge[]
  employeeCount: number
  incomplete: boolean
  width: number
  height: number
}
