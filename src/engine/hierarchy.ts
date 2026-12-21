import { fields } from '../types/employee'
import type { ValidatedRow, ValidationResult } from '../types/employee'
import type {
  HierarchyConfig, HierarchyEmployee, HierarchyIssue, HierarchyResult,
} from '../types/hierarchy'

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

function compareRows(a: ValidatedRow, b: ValidatedRow): number {
  const order = compare(a.normalized.id, b.normalized.id)
  if (order) return order
  for (const field of fields) {
    const difference = compare(a.original[field], b.original[field])
    if (difference) return difference
  }
  return 0
}

const pendingReasons = {
  E002: 'No se encontró un jefe directo con identidad válida.',
  E003: 'El nombre del jefe directo corresponde a varias filas.',
  E004: 'El empleado se reporta a sí mismo sin ser raíz aprobada.',
}

function resolveManager(
  employee: HierarchyEmployee,
  row: ValidatedRow,
  candidates: readonly ValidatedRow[],
  issues: HierarchyIssue[],
) {
  const { id, directManager, division } = row.normalized
  function markPending(code: keyof typeof pendingReasons) {
    employee.status = 'pending'
    employee.affectedById = id
    issues.push({
      id, code, field: 'directManager', severity: 'error', status: 'pending',
      description: pendingReasons[code],
    })
  }

  if (!directManager) {
    // La validación ya informó E007.
    employee.status = 'pending'
    employee.affectedById = id
    return
  }
  if (candidates.length > 1) return markPending('E003')
  const manager = candidates[0]
  if (!manager || manager.status === 'rejected') return markPending('E002')
  if (manager.normalized.id === id) return markPending('E004')

  employee.managerId = manager.normalized.id
  if (manager.normalized.division !== division) {
    issues.push({
      id, code: 'E009', field: 'directManager', severity: 'warning', status: 'notice',
      description: 'El empleado y su jefe directo pertenecen a divisiones distintas.',
    })
  }
}

function calculateBranches(
  employees: Map<string, HierarchyEmployee>,
  issues: HierarchyIssue[],
) {
  // Desde las hojas hacia arriba, cada rama aporta su tamaño una sola vez.
  const remaining = new Map<string, number>()
  const order: HierarchyEmployee[] = []
  for (const employee of employees.values()) {
    remaining.set(employee.id, employee.directReports)
    if (!employee.directReports) order.push(employee)
  }
  for (const employee of order) {
    if (employee.managerId === null) continue
    const manager = employees.get(employee.managerId)!
    manager.indirectReports! += employee.directReports + employee.indirectReports!
    const count = remaining.get(manager.id)! - 1
    remaining.set(manager.id, count)
    if (count === 0) order.push(manager)
  }

  // Con un único jefe por persona, solo quedan sin procesar los miembros de ciclos.
  for (const [id, count] of remaining) {
    if (!count) continue
    const employee = employees.get(id)!
    employee.status = 'blocked'
    employee.affectedById = id
    employee.indirectReports = null
    issues.push({
      id, code: 'E005', field: 'directManager', severity: 'error', status: 'blocked',
      description: 'El empleado forma parte de un ciclo de jefaturas.',
    })
  }

  // El orden inverso garantiza que el jefe ya tiene nivel o causa de bloqueo.
  for (const employee of order.reverse()) {
    if (employee.managerId === null) continue
    const manager = employees.get(employee.managerId)!
    if (manager.level !== null) {
      employee.level = manager.level + 1
    } else {
      employee.status = manager.status === 'blocked' ? 'blocked' : 'pending'
      employee.affectedById = manager.affectedById
    }
  }
}

/** Usar la misma configuración de raíces al importar y al construir el grafo. */
export function buildHierarchy(
  validation: ValidationResult,
  config: HierarchyConfig,
): HierarchyResult {
  return buildIndexedHierarchy(validation, config).graph
}

/** La revisión necesita los mismos candidatos que resolvieron F, incluidos los rechazos. */
export function buildIndexedHierarchy(validation: ValidationResult, config: HierarchyConfig) {
  const approved = new Set(config.approvedRootIds.map(id => id.trim()))
  const rows = [...validation.rows].sort(compareRows)
  const names = new Map<string, ValidatedRow[]>()
  const employees = new Map<string, HierarchyEmployee>()
  const rootIds: string[] = []
  const rejectedRows: ValidatedRow[] = []
  const byRow = new Map(validation.rows.map(row => [row.row, row]))
  const issues: HierarchyIssue[] = validation.issues.map(issue => ({
    ...issue, id: byRow.get(issue.row)?.normalized.id ?? '',
  }))

  for (const row of rows) {
    const { id, fullName } = row.normalized
    // Una fila rechazada tampoco debe desambiguar un homónimo por descarte.
    const matches = names.get(fullName) ?? []
    matches.push(row)
    names.set(fullName, matches)
    if (row.status === 'rejected') {
      rejectedRows.push(row)
      continue
    }
    employees.set(id, {
      id, regional: row.regional, original: row.original, status: row.status, managerId: null,
      level: null, directReports: 0, indirectReports: 0, affectedById: null,
    })
  }

  // Una aprobación puede terminar un autorreporte, nunca romper un ciclo entre personas.
  const checked = new Set<string>()
  for (const start of rows) {
    if (start.status === 'rejected' || !approved.has(start.normalized.id)) continue
    const path = new Map<string, number>()
    let current = start
    while (!checked.has(current.normalized.id)) {
      const { id, directManager } = current.normalized
      const first = path.get(id)
      if (first !== undefined) {
        for (const [member, step] of path) if (step >= first) approved.delete(member)
        break
      }
      path.set(id, path.size)
      const matches = names.get(directManager)
      if (!directManager || matches?.length !== 1 || matches[0].status === 'rejected' || matches[0] === current) break
      current = matches[0]
    }
    for (const id of path.keys()) checked.add(id)
  }

  for (const row of rows) {
    if (row.status === 'rejected') continue
    const { id, directManager } = row.normalized
    const employee = employees.get(id)!
    if (approved.has(id) && (!directManager || (names.get(directManager)?.length ?? 0) <= 1)) {
      if (directManager && directManager === row.normalized.fullName && names.get(directManager)?.length === 1) {
        issues.push({ id, code: 'E004', field: 'directManager', severity: 'warning', status: 'notice',
          description: 'Autorreporte conservado como diagnóstico. Raíz corporativa aprobada sin enlace a sí misma.' })
      }
      rootIds.push(id)
      employee.level = 1
      continue
    }
    resolveManager(employee, row, names.get(directManager) ?? [], issues)
    if (employee.managerId !== null) employees.get(employee.managerId)!.directReports++
  }

  calculateBranches(employees, issues)
  issues.sort((a, b) => compare(a.id, b.id) || compare(a.code, b.code) || compare(a.field, b.field))
  const graph: HierarchyResult = { employees: [...employees.values()], rootIds, rejectedRows, issues }
  return { graph, byRow, byName: names, employeesById: employees }
}
