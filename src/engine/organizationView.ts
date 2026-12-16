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

function findRoots(graph: HierarchyResult, options: ViewOptions) {
  const scope = new Set(graph.employees.filter(e => matchesScope(e.original, options)).map(e => e.id))
  const unresolvedLeaderNames: string[] = []
  if (options.kind === 'corporate') return { scope, rootIds: [...graph.rootIds], unresolvedLeaderNames }
  if (options.kind === 'area') {
    // Cada entrada al área conserva el jefe externo como contexto.
    const roots = graph.employees.filter(e => scope.has(e.id) &&
      (e.managerId === null || !scope.has(e.managerId)))
    return { scope, rootIds: roots.map(e => e.id), unresolvedLeaderNames }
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
  return { scope, rootIds: rootIds.sort(), unresolvedLeaderNames: unresolvedLeaderNames.sort() }
}

// Solo son elegibles ancestros comunes por vínculos jerárquicos resueltos.
function ancestorChains(graph: HierarchyResult, roots: string[]) {
  const index = new Map(graph.employees.map(e => [e.id, e]))
  return roots.map(id => {
    const chain: HierarchyEmployee[] = []
    let current = index.get(id)
    while (current?.managerId && current.indirectReports !== null) {
      current = index.get(current.managerId)
      if (!current || current.indirectReports === null) break
      chain.push(current)
    }
    return chain
  })
}

function commonAncestors(chains: HierarchyEmployee[][]) {
  const others = chains.slice(1).map(chain => new Set(chain))
  return (chains[0] ?? []).filter(e => others.every(set => set.has(e)))
}

export function divisionSuperiors(graph: HierarchyResult, division: string) {
  const roots = findRoots(graph, { kind: 'division', division })
  return roots.unresolvedLeaderNames.length ? [] : commonAncestors(ancestorChains(graph, roots.rootIds))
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

function origin(employee: Employee, options: ViewOptions) {
  return options.kind !== 'corporate' && normalizeText(employee.division) !== normalizeText(options.division)
    ? employee.division.trim() : undefined
}

function groupMembers(
  members: HierarchyEmployee[], levels: Map<string, number>, options: ViewOptions, relative: boolean,
): ViewNode[] {
  const groups = new Map<string, ViewNode>()
  for (const employee of members) {
    const { id, original, managerId, status, directReports } = employee
    const level = relative ? levels.get(id) ?? null : employee.level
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
        position: original.position, quantity: 1, status, originDivision: origin(original, options),
      })
    }
  }
  return [...groups.values()]
}

export function buildOrganizationView(
  graph: HierarchyResult, options: ViewOptions, config: FunctionalConfig = defaultFunctionalConfig,
): OrganizationView {
  const local = options.kind !== 'corporate'
  const relative = local && options.levels !== 'corporate'
  const { scope, rootIds: baseRoots, unresolvedLeaderNames } = findRoots(graph, options)
  const requested = options.kind === 'division' ? options.superiorId : undefined
  const chains = requested && !unresolvedLeaderNames.length ? ancestorChains(graph, baseRoots) : []
  const superior = commonAncestors(chains).find(e => e.id === requested)
  const rootIds = superior ? [superior.id] : baseRoots
  const path = new Set<string>()
  if (superior) {
    for (const chain of chains) {
      for (const ancestor of chain) {
        path.add(ancestor.id)
        if (ancestor === superior) break
      }
    }
  }

  // El superior amplía solo el camino ascendente, nunca el conjunto de ramas.
  const eligible = options.kind === 'area' ? graph.employees.filter(e => scope.has(e.id)) : graph.employees
  const branches = selectBranches(eligible, baseRoots)
  const levels = superior ? selectBranches(eligible.filter(e => branches.has(e.id) || path.has(e.id)), rootIds) : branches
  const outsideBranchIds = [...scope].filter(id => !levels.has(id))
  const relevant = new Set([...scope, ...levels.keys()])
  const members = eligible.filter(e => {
    if (path.has(e.id) && !scope.has(e.id)) return false
    const depth = branches.get(e.id)
    if (options.reports === 'direct') return (depth !== undefined && depth <= 2) || path.has(e.id)
    return depth !== undefined || options.kind !== 'division' || path.has(e.id)
  })
  const otherDivisionIds = members.filter(e => origin(e.original, options)).map(e => e.id)
  const functional = resolveFunctionalReports(graph, config)
  const memberIds = new Set(members.map(e => e.id))
  const reports = functional.connections.filter(edge => memberIds.has(edge.employeeId))
  const externalIds = new Set(reports.filter(edge => edge.managerType === 'external').map(edge => edge.managerId))
  const externalManagers = [...externalIds].map(id => functional.externalManagers.get(id)!)
  const contextIds = new Set(reports.filter(edge => edge.managerType === 'internal' && !memberIds.has(edge.managerId))
    .map(edge => edge.managerId))
  for (const id of path) if (!memberIds.has(id)) contextIds.add(id)
  const connections: OrganizationConnection[] = []
  for (const { id, managerId } of graph.employees) {
    if (!managerId || (!memberIds.has(id) && !path.has(id))) continue
    if (options.kind === 'area' && !memberIds.has(managerId)) contextIds.add(managerId)
    if (memberIds.has(managerId) || path.has(managerId) || options.kind === 'area') {
      connections.push({ type: 'hierarchical', line: 'solid', managerId, employeeId: id })
    }
  }
  connections.push(...reports)
  for (const id of contextIds) relevant.add(id)

  const rejected = graph.rejectedRows.filter(row => matchesScope(row.original, options))
  const rejectedRows = new Set(rejected.map(e => e.row))
  // La dependencia por encima de la raíz local no determina los niveles relativos.
  // Una entrada de área sin jefe conocido sigue pendiente salvo que sea el jefe de división.
  const roots = new Set(rootIds)
  const boundary = new Set(graph.employees.filter(e => roots.has(e.id) &&
    (options.kind === 'division' || normalizeText(e.original.divisionManager) === normalizeText(e.original.fullName)))
    .map(e => e.id))
  const issues: OrganizationView['issues'] = graph.issues.filter(issue => {
    if (!local) return true
    if ('row' in issue && rejectedRows.has(issue.row)) return true
    if (!relevant.has(issue.id)) return false
    if (relative && contextIds.has(issue.id) && !scope.has(issue.id) && issue.status === 'pending') return false
    if (relative && boundary.has(issue.id) && issue.field === 'directManager' &&
      (issue.code === 'E002' || issue.code === 'E007')) return false
    return true
  })
  const failures = new Set(issues.filter(issue => issue.status !== 'notice').map(issue => issue.id))
  function localStatus(e: HierarchyEmployee) {
    if (!relative || failures.has(e.id)) return e.status
    if (e.affectedById && failures.has(e.affectedById)) return e.status
    return 'valid'
  }
  const visible = members.map(e => {
    const status = localStatus(e)
    // La selección puede alcanzar un ciclo desde una jefatura declarada.
    // No asignar profundidad visual a las relaciones bloqueadas.
    if (relative && status === 'blocked') levels.delete(e.id)
    return status === e.status ? e : { ...e, status }
  })
  const nodes = groupMembers(visible, levels, options, relative)
  for (const e of graph.employees) {
    if (memberIds.has(e.id) || !contextIds.has(e.id)) continue
    nodes.push({
      kind: 'context', memberIds: [e.id], managerId: e.managerId,
      level: relative ? levels.get(e.id) ?? null : e.level, corporateLevel: e.level,
      fullName: e.original.fullName, position: e.original.position, quantity: 0, status: localStatus(e),
      originDivision: origin(e.original, options),
    })
  }
  const affectedIds = graph.employees.filter(e => relevant.has(e.id) && localStatus(e) !== 'valid').map(e => e.id)
  const functionalIssues = functional.issues.filter(issue => !local ||
    relevant.has(issue.id) || rejected.some(row => row.normalized.id === issue.id))
  issues.push(...functionalIssues)
  const missingCorporateLevels = local && !relative && nodes.some(node => node.level === null)
  return {
    connections, externalManagers, functionalConfigVersion: config.version,
    rootIds, nodes, employeeCount: members.length, issues, affectedIds,
    unresolvedLeaderNames, outsideBranchIds, otherDivisionIds, missingCorporateLevels,
    invalidSuperior: Boolean(requested && !superior),
    generalIssueCount: graph.issues.length + functional.issues.length - issues.length,
    incomplete: !rootIds.length || (local && rootIds.length > 1) || missingCorporateLevels ||
      unresolvedLeaderNames.length > 0 || outsideBranchIds.length > 0 ||
      affectedIds.length > 0 || rejected.length > 0 || functionalIssues.length > 0,
  }
}
