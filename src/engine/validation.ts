import { fields, headers } from '../types/employee'
import type {
  Employee, EmployeeField, EmployeeRow, ValidatedRow, ValidationResult,
} from '../types/employee'

export function normalizeText(value: string): string {
  return value.trim().replace(/\s+/gu, ' ').toLowerCase()
    .normalize('NFD').replace(/\u0301/gu, '').normalize('NFC')
}

export function mapFields(getValue: (field: EmployeeField) => string): Employee {
  return Object.fromEntries(fields.map(field => [field, getValue(field)])) as Employee
}

export function validateEmployees(
  input: readonly EmployeeRow[],
  approvedRootIds: readonly string[] = [],
): ValidationResult {
  const roots = new Set(approvedRootIds.map(id => id.trim()).filter(Boolean))
  const counts = new Map<string, number>()
  const result: ValidationResult = { rows: [], issues: [] }

  for (const { row, original, regional } of input) {
    const normalized = mapFields(field =>
      field === 'id' ? original.id.trim() : normalizeText(original[field]),
    )
    if (!fields.some(field => normalized[field])) continue
    const { id } = normalized
    if (id) counts.set(id, (counts.get(id) ?? 0) + 1)
    result.rows.push({ row, original, normalized, status: 'valid', regional })
  }

  // Contar primero permite bloquear también la primera aparición del DNI.
  for (const record of result.rows) {
    const { row, normalized } = record
    if ((counts.get(normalized.id) ?? 0) > 1) {
      record.status = 'rejected'
      result.issues.push({
        code: 'E001', field: 'id', row, severity: 'error', status: 'rejected',
        description: 'DNI duplicado.',
      })
    }
    for (const field of fields) {
      if (normalized[field]) continue
      const manager = field === 'divisionManager' || field === 'directManager'
      if (manager && roots.has(normalized.id)) continue
      const status: ValidatedRow['status'] = manager ? 'pending' : 'rejected'
      if (record.status !== 'rejected') record.status = status
      result.issues.push({
        code: 'E007', field, row, severity: manager ? 'warning' : 'error', status,
        description: `Campo vacío (${headers[field]}).`,
      })
    }
  }
  return result
}
