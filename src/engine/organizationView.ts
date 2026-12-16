import type { Employee } from '../types/employee'
import type { FunctionalConfig, OrganizationConnection } from '../types/functionalReports'
import { defaultFunctionalConfig } from '../config/functionalReports'
import { resolveFunctionalReports } from './functionalReports'
import type { HierarchyEmployee, HierarchyResult } from '../types/hierarchy'
import type { OrganizationView, ViewNode, ViewOptions } from '../types/organizationView'
import { normalizeText } from './validation'

function matchesScope(employee: Employee, options: ViewOptions): boolean {
  if (options.kind === 'corporate') return true
  if (normalizeText(employee.division) !== normalizeText(options.division)) return false
  return options.kind === 'division' || normalizeText(employee.area) === normalizeText(options.area)
}

function findRoots(graph: HierarchyResult, options: ViewOptions, scope: Set<string>) {
  const unresolvedLeaderNames: string[] = []
  if (options.kind === 'corporate') return { rootIds: [...graph.rootIds], unresolvedLeaderNames }
  if (options.kind === 'area') {
    // Cada entrada al área conserva el jefe externo como contexto.
    const roots = graph.employees.filter(e => scope.has(e.id) && e.level !== null &&
      (e.managerId === null || !scope.has(e.managerId)))
    return { rootIds: roots.map(e => e.id), unresolvedLeaderNames }
  }

  // Jefe de División solo selecciona la vista. Nunca crea conexiones.
  const names = new Map<string, string | null>()
  const leaders = new Set<string>()
  for (const { id, original } of graph.employees) {
    const name = normalizeText(original.fullName)
    names.set(name, names.has(name) ? null : id)
    if (scope.has(id)) leaders.add(normalizeText(original.divisionManager))
  }
  for (const row of graph.rejectedRows) names.set(row.normalized.fullName, null)
  const rootIds: string[] = []
  for (const name of leaders) {
    const id = names.get(name)
    if (id) rootIds.push(id)
    else unresolvedLeaderNames.push(name)
  }
  return { rootIds: rootIds.sort(), unresolvedLeaderNames: unresolvedLeaderNames.sort() }
}

function selectBranches(employees: HierarchyEmployee[], rootIds: string[]) {
  const children = new Map<string, string[]>()
  for (const { id, managerId } of employees) {
    if (managerId === null) continue
    const reports = children.get(managerId) ?? []
    reports.push(id)
    children.set(managerId, reports)
  }
  const levels = new Map<string, number>()
  const queue = [...rootIds]
  for (const id of rootIds) levels.set(id, 1)
  for (const id of queue) {
    for (const child of children.get(id) ?? []) {
      if (levels.has(child)) continue
      levels.set(child, levels.get(id)! + 1)
      queue.push(child)
    }
  }
  return levels
}

function groupMembers(
  members: HierarchyEmployee[], levels: Map<string, number>, options: ViewOptions,
): ViewNode[] {
  const groups = new Map<string, ViewNode>()
  for (const employee of members) {
    const { id, original, managerId, status, directReports } = employee
    const level = options.levels === 'relative' && employee.level !== null
      ? levels.get(id) ?? null : employee.level
    const summary = level !== null && level >= 4
    const scope = options.kind === 'corporate' ? [] :
      [normalizeText(original.division), normalizeText(original.area)]
    // Incluso si sus reportes no son visibles, cada líder conserva su propio nodo.
    const key = summary && directReports === 0 && status === 'valid'
      ? JSON.stringify([managerId, level, normalizeText(original.position), ...scope])
      : JSON.stringify([id])
    const group = groups.get(key)
    if (group) {
      group.memberIds.push(id)
      group.quantity++
    } else {
      groups.set(key, {
        kind: summary ? 'group' : 'person', memberIds: [id], managerId, level,
        corporateLevel: employee.level, fullName: summary ? null : original.fullName,
        position: original.position, quantity: 1, status,
      })
    }
  }
  return [...groups.values()]
}

export function buildOrganizationView(
  graph: HierarchyResult, options: ViewOptions, config: FunctionalConfig = defaultFunctionalConfig,
): OrganizationView {
  // El motor jerárquico entrega una sola identidad por DNI, en orden estable.
  const scope = new Set(graph.employees.filter(e => matchesScope(e.original, options)).map(e => e.id))
  const { rootIds, unresolvedLeaderNames } = findRoots(graph, options, scope)
  const eligible = options.kind === 'area' ? graph.employees.filter(e => scope.has(e.id)) : graph.employees
  const levels = selectBranches(eligible, rootIds)
  const outsideBranchIds = [...scope].filter(id => !levels.has(id))
  const otherDivisionIds = [...levels.keys()].filter(id => !scope.has(id))
  const relevant = new Set([...scope, ...levels.keys()])
  const members = eligible.filter(e => {
    const level = levels.get(e.id)
    if (options.reports === 'direct') return level !== undefined && level <= 2
    // En la vista completa, los pendientes corporativos y del área siguen visibles.
    return level !== undefined || options.kind !== 'division'
  })
  const nodes = groupMembers(members, levels, options)
  const functional = resolveFunctionalReports(graph, config)
  const memberIds = new Set(members.map(e => e.id))
  const reports = functional.connections.filter(edge => memberIds.has(edge.employeeId))
  const externalIds = new Set(reports.filter(edge => edge.managerType === 'external').map(edge => edge.managerId))
  const externalManagers = [...externalIds].map(id => functional.externalManagers.get(id)!)
  const contextIds = new Set(reports.filter(edge => edge.managerType === 'internal').map(edge => edge.managerId))
  // Las conexiones identifican personas concretas incluso dentro de un grupo.
  const connections: OrganizationConnection[] = []
  for (const { id, managerId } of members) {
    if (managerId === null) continue
    if (options.kind === 'area') contextIds.add(managerId)
    if (memberIds.has(managerId) || options.kind === 'area') {
      connections.push({ type: 'hierarchical', line: 'solid', managerId, employeeId: id })
    }
  }
  connections.push(...reports)
  for (const e of graph.employees) {
    if (memberIds.has(e.id) || !contextIds.has(e.id)) continue
    nodes.push({
      kind: 'context', memberIds: [e.id], managerId: e.managerId,
      level: options.levels === 'relative' ? null : e.level, corporateLevel: e.level,
      fullName: e.original.fullName, position: e.original.position, quantity: 0, status: e.status,
    })
    relevant.add(e.id)
  }
  const affectedIds = graph.employees.filter(e => relevant.has(e.id) && e.status !== 'valid').map(e => e.id)
  const rejected = graph.rejectedRows.filter(row => matchesScope(row.original, options))
  const rejectedRows = new Set(rejected.map(e => e.row))
  const issues: OrganizationView['issues'] = graph.issues.filter(issue => relevant.has(issue.id) ||
    ('row' in issue && rejectedRows.has(issue.row)))
  const functionalIssues = functional.issues.filter(issue => options.kind === 'corporate' ||
    !issue.id || relevant.has(issue.id) || rejected.some(row => row.normalized.id === issue.id))
  issues.push(...functionalIssues)
  return {
    connections, externalManagers, functionalConfigVersion: config.version,
    rootIds, nodes, employeeCount: members.length, issues, affectedIds,
    unresolvedLeaderNames, outsideBranchIds, otherDivisionIds,
    incomplete: !rootIds.length || (options.kind !== 'corporate' && rootIds.length > 1) ||
      unresolvedLeaderNames.length > 0 || outsideBranchIds.length > 0 ||
      affectedIds.length > 0 || rejected.length > 0 || functionalIssues.length > 0,
  }
}
