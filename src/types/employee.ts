import type { HeaderRef, SheetTrace } from './fteValidation'

export const headers = {
  id: 'Dni',
  fullName: 'Apellidos y Nombres',
  division: 'Division',
  divisionManager: 'Jefe de Division',
  area: 'Area',
  directManager: 'Jefe de Area',
  position: 'Puesto',
} as const

export type EmployeeField = keyof typeof headers
export type Employee = Record<EmployeeField, string>
export const fields = Object.keys(headers) as EmployeeField[]

export interface EmployeeRow {
  regional?: boolean
  row: number
  original: Employee
}

export interface ValidatedRow extends EmployeeRow {
  normalized: Employee
  status: 'valid' | 'pending' | 'rejected'
}

export interface ValidationIssue {
  code: 'E001' | 'E006' | 'E007'
  severity: 'error' | 'warning'
  status: 'pending' | 'rejected'
  field: EmployeeField
  row: number
  description: string
}

export interface ValidationResult {
  rows: ValidatedRow[]
  issues: ValidationIssue[]
}

export type ImportResult =
  | ({ status: 'processed'; sheet: string; styleWarning?: string; trace: SheetTrace } & ValidationResult)
  | { status: 'selection-required'; sheets: string[] }
  | { status: 'invalid-headers'; sheets: { sheet: string; issues: ValidationIssue[]; headers: HeaderRef[] }[] }
  | { status: 'invalid-file' | 'unknown-sheet' }
