import type { HierarchyResult } from '../types/hierarchy'
import type { FunctionalConfig, FunctionalIssue } from '../types/functionalReports'
import { normalizeText } from './validation'

export function localPlacements(graph: HierarchyResult, config: FunctionalConfig, division: string,
  scope: Set<string>, roots: string[]) {
  const issues: FunctionalIssue[] = []
  const rules = config.localPlacements?.filter(r => normalizeText(r.division) === normalizeText(division)) ?? []
  const original = { employees: graph.employees, issues }
  if (!rules.length) return original
  const index = new Map(graph.employees.map(e => [e.id, e]))
  const references = new Set(graph.employees.filter(e => scope.has(e.id)).map(e => e.managerId))
  const overrides = new Map<string, string>()
  function reject(id: string, description: string) {
    issues.push({ id, description, code: 'E008', status: 'pending', severity: 'warning' })
    return original
  }
  // El lote es atómico. Una regla caducada no autoriza una ubicación parcial.
  for (const { employeeId: id, expectedManagerId, managerId } of rules) {
    const record = index.get(id)
    if (!config.version.trim() || !record || roots.includes(id) || !expectedManagerId ||
        record.managerId !== expectedManagerId || record.indirectReports === null ||
        (!scope.has(id) && !references.has(id)) || !scope.has(managerId) || overrides.has(id)) {
      return reject(id, 'Revisar identidad, alcance, unicidad y jefatura vigente de la ubicación local.')
    }
    overrides.set(id, managerId)
  }
  const checked = new Set(roots)
  for (const id of overrides.keys()) {
    const path = new Set<string>()
    let current: string | null = id
    while (current && !checked.has(current)) {
      if (path.has(current)) return reject(id, 'La ubicación local produciría un ciclo.')
      path.add(current)
      current = overrides.get(current) ?? index.get(current)!.managerId
    }
    for (const key of path) checked.add(key)
  }
  return { issues, employees: graph.employees.map(e => overrides.has(e.id)
    ? { ...e, managerId: overrides.get(e.id)! } : e) }
}
