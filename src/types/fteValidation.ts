import type { Employee, EmployeeField, ValidatedRow, ValidationIssue } from './employee'
import type { IssueImpact, ViewOptions } from './organizationView'

/** Coordenadas de Excel desde 1. La letra corresponde a la columna física. */
export interface CellRef {
  sheet: string
  row: number
  column: string
  address: string
}

export type ReadState = 'value' | 'empty' | 'error' | 'formula-cached' |
  'formula-uncached' | 'formula-unverified'

export interface CellReading extends CellRef {
  rawValue?: string | number | boolean | Date
  /** Texto formateado y clave de comparación utilizados por V2. */
  original: string
  normalized: string
  state: ReadState
  formula?: string
  error?: { text?: string; code?: number }
  numberFormat?: string
  fill: { signal: 'yellow' | 'none' | 'unknown'; pattern?: string; rgb?: string }
}

export type HeaderRef = CellReading

export interface CellEvidence extends CellReading {
  field: EmployeeField
  header: HeaderRef
}

export interface RowTrace {
  row: number
  /** Estado de importación. Las aprobaciones posteriores no reescriben la evidencia. */
  status: ValidatedRow['status'] | 'evidence-only'
  regional: boolean
  cells: Record<EmployeeField, CellEvidence>
}

export interface SheetTrace {
  sheet: string
  headerRow: number
  headers: Record<EmployeeField, HeaderRef>
  styleRead: 'requested' | 'fallback'
  rows: ReadonlyMap<number, RowTrace>
}

// Identidades y referencias circunscritas a una carga y hoja, nunca claves inventadas de nómina.
export type Identity =
  | { kind: 'verified'; id: string }
  | { kind: 'unverified'; reason: 'missing' | 'duplicate' | 'rejected' | 'unreadable' }

export interface Subject {
  row: number
  identity: Identity
  original: Employee
}

export type ManagerField = 'divisionManager' | 'directManager'

export interface ManagerEvidence {
  field: ManagerField
  match: 'empty' | 'absent' | 'incomplete' | 'rejected' | 'ambiguous' | 'unique' | 'possible-typo'
  candidateRows: readonly number[]
  affiliation: 'same-division' | 'other-division' | 'external-confirmed' | 'unconfirmed'
  membership?: 'unknown' | 'external-confirmed'
  suggestions?: readonly number[]
}

export type RuleCode = `V${'01' | '02' | '03' | '04' | '05' | '06' | '07' | '08' | '09' |
  '10' | '11' | '12' | '13' | '14' | '15' | '16' | '17' | '18' | '19' | '20' |
  '21' | '22' | '23' | '24' | '25' | '26'}`

export type Severity = 'red' | 'yellow' | 'blue'
export type RecordState = Severity | 'green' | 'gray'
export type Resolution = 'open' | 'needs-confirmation' | 'confirmed' | 'resolved'

export interface Evidence {
  source: 'workbook' | 'header' | 'cell' | 'configuration' | 'view'
  sheet?: string
  subject?: Subject
  cell?: CellEvidence | HeaderRef
  manager?: ManagerEvidence
  originalIssue?: IssueImpact['issue'] | ValidationIssue
  field?: EmployeeField
  row?: number
  detail?: string
}

export interface AffectedRows {
  direct: readonly number[]
  indirect: readonly number[]
  declarants: readonly number[]
  unidentified: readonly number[]
  divisions: readonly string[]
  paths: readonly { rows: readonly number[]; end: 'root' | 'unresolved' | 'cycle' }[]
}

export interface ViewImpact {
  options: ViewOptions
  effect: IssueImpact['effect'] | 'not-evaluated' | 'resolved-locally' | 'outside'
  reason: string
  incomplete: boolean | null
  affectedRows: readonly number[]
}

export interface FteIssue {
  key: string
  causeKey: string
  code: RuleCode
  severity: Severity
  category: 'data' | 'relationship' | 'confirmation' | 'configuration' | 'generator'
  description: string
  evidence: readonly Evidence[]
  recommendation?: string
}

/** Una solicitud puede agrupar menciones compatibles sin confirmar una identidad. */
export interface ReviewCause {
  key: string
  issues: readonly FteIssue[]
  resolution: Resolution
  affected: AffectedRows
  impacts: readonly ViewImpact[]
  action: {
    owner: 'hr' | 'support'
    recommendation: string
    missing: readonly FieldRequest[]
    corrections?: readonly FieldRequest[]
    newRecord: 'not-applicable' | 'excluded' | 'requires-confirmation' | 'confirmed'
  }
}

export interface FieldRequest {
  field: EmployeeField
  row?: number
  column?: string
  address?: string
  reason: string
}

export interface DiagnosticCause extends ReviewCause {
  severity: Severity
  relatedRows: readonly number[]
  breaks: readonly CellEvidence[]
}

export interface Chain {
  rows: number[]
  end: 'root' | 'unresolved' | 'cycle' | 'not-evaluated'
  lastLink?: [number, number]
  breakCell?: CellEvidence
}

export interface ViewAssessment {
  options: ViewOptions
  /** Filas físicas de la vista de división predeterminada, sin exponer identificadores. */
  divisionReview?: {
    provisionalLeader?: string
    needsLeader: boolean
    /** Personas propias que V2 marca pendientes o sin nivel fuera de su lista de pendientes. */
    additional: readonly { row: number; level: number | null; reason: string }[]
    pending: readonly {
      row: number
      managerRow?: number
      reason: string
      cycle: boolean
    }[]
  }
  status: 'complete' | 'incomplete' | 'recovered' | 'pending' | 'not-evaluated'
  incomplete: boolean | null
  reasons: readonly string[]
  powerPoint: 'not-evaluated'
  counts?: {
    own: number
    linked: number
    pending: number
    visible: number
    references: number
    nationalWorkforce?: number
  }
}

export interface Component {
  rows: number[]
  end: 'root' | 'cycle' | 'unresolved'
  terminal: number
  cycle?: number[]
}

export interface DiagnosticMetrics {
  imported: number
  evaluated: number
  accepted: number
  rejected: number
  partiallyReadable: number
  unverified: number
  declaredDivisions: number
  divisionsWithIssues: number
  direct: number
  indirect: number
  uniqueAffected: number
  missingLeaderNames: number
  incompleteLeaders: number
  critical: number
  pending: number
  informative: number
  observations: number
  clean: number
  unevaluated: number
}

export interface FteDiagnosis extends ValidationSnapshot {
  status: 'evaluated' | 'not-evaluated'
  causes: DiagnosticCause[]
  metrics: DiagnosticMetrics
  mentions: readonly Evidence[]
  components: readonly Component[]
  views: readonly ViewAssessment[]
  missingNames: readonly string[]
  incompleteLeaderRows: readonly number[]
  pathFor: (row: number) => Chain
}

export interface ValidationSnapshot {
  loadKey: number
  sheet: string
  configVersion: string
  approvedRootIds: readonly string[]
  causes: readonly ReviewCause[]
  recordStates: ReadonlyMap<number, RecordState>
}
