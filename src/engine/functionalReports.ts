import type { HierarchyResult } from '../types/hierarchy'
import type {
  ExternalManager, FunctionalConfig, FunctionalConnection, FunctionalIssue, FunctionalReport,
} from '../types/functionalReports'
import { normalizeText } from './validation'

function clean(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

export function resolveFunctionalReports(graph: HierarchyResult, config: FunctionalConfig) {
  const issues: FunctionalIssue[] = []
  const connections: FunctionalConnection[] = []
  const externalManagers = new Map<string, ExternalManager>()
  const result = { issues, connections, externalManagers }
  function report(id: string, description: string) {
    issues.push({ id, code: 'E008', status: 'pending', severity: 'warning', description })
  }
  if (!clean(config.version) || !Array.isArray(config.functionalReports)) {
    report('', 'Falta la versión o la lista de reportes funcionales.')
    return result
  }

  const employees = new Map(graph.employees.map(e => [e.id, e]))
  const rejected = new Set(graph.rejectedRows.map(row => row.normalized.id))
  const assignments = new Map<string, FunctionalReport[]>()
  const names = new Map<string, Set<string>>()
  for (const rule of config.functionalReports) {
    const id = clean(rule?.employeeId)
    if (!id) {
      report('', 'Falta el ID del empleado.')
      continue
    }
    const rules = assignments.get(id) ?? []
    rules.push(rule)
    assignments.set(id, rules)
    const externalId = clean(rule.externalManagerId)
    const name = clean(rule.externalManagerName)
    if (externalId && name) {
      const variants = names.get(externalId) ?? new Set<string>()
      variants.add(normalizeText(name))
      names.set(externalId, variants)
    }
  }

  // Resolver después de indexar todas las reglas evita elegir la primera por orden.
  for (const id of [...assignments.keys()].sort()) {
    const rules = assignments.get(id)!
    const employee = employees.get(id)
    if (rules.length !== 1) {
      report(id, 'Asignación funcional duplicada o ambigua.')
      continue
    }
    if (!employee) {
      report(id, 'El empleado no existe o su identidad fue rechazada en el FTE vigente.')
      continue
    }
    const [rule] = rules
    const expected = rule.expectedLocalManagerId
    if (expected !== undefined && (employee.level === null ||
      employee.managerId !== (expected === null ? null : clean(expected)))) {
      report(id, 'La jefatura local esperada no coincide con el FTE vigente o está pendiente.')
      continue
    }
    const internalId = clean(rule.internalManagerId)
    const externalId = clean(rule.externalManagerId)
    const name = clean(rule.externalManagerName)
    if (internalId && (externalId || name)) {
      report(id, 'Se indicaron a la vez un jefe interno y uno externo.')
      continue
    }
    if (internalId) {
      if (internalId === id || !employees.has(internalId)) {
        report(id, 'El jefe funcional interno no existe, fue rechazado o es el propio empleado.')
        continue
      }
    } else {
      if (!externalId || !name) {
        report(id, 'Indique un jefe interno o una entidad externa con ID y nombre.')
        continue
      }
      if (employees.has(externalId) || rejected.has(externalId) || names.get(externalId)?.size !== 1) {
        report(id, 'El ID externo coincide con un ID del FTE o tiene nombres incompatibles.')
        continue
      }
      if (!externalManagers.has(externalId)) externalManagers.set(externalId, { id: externalId, name })
    }
    connections.push({
      type: 'functional', line: 'dotted', managerType: internalId ? 'internal' : 'external',
      managerId: internalId || externalId, employeeId: id,
    })
  }
  return result
}
