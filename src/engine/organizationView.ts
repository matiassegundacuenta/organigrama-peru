import type { Employee } from '../types/employee'
import type { FunctionalConfig, OrganizationConnection } from '../types/functionalReports'
import { defaultFunctionalConfig } from '../config/functionalReports'
import { resolveFunctionalReports } from './functionalReports'
import type { HierarchyEmployee, HierarchyResult } from '../types/hierarchy'
import type { EmployeeNode, OrganizationView, ProvisionalLeader, ViewNode, ViewOptions } from '../types/organizationView'
import { issueImpacts } from './issueImpacts'
import { localPlacements } from './localPlacements'
import { normalizeText } from './validation'

function matchesScope(employee: Employee, options: ViewOptions): boolean {
  if (options.kind === 'corporate' || options.kind === 'national') return true
  if (normalizeText(employee.division) !== normalizeText(options.division)) return false
  return options.kind === 'division' || normalizeText(employee.area) === normalizeText(options.area)
}

interface RootSelection {
  scope: Set<string>
  rootIds: string[]
  unresolvedLeaderNames: string[]
  absentLeader?: string
  provisionalLeaders?: ProvisionalLeader[]
}

function findRoots(graph: HierarchyResult, options: ViewOptions): RootSelection {
  const scope = new Set(graph.employees.filter(e => matchesScope(e.original, options)).map(e => e.id))
  const unresolvedLeaderNames: string[] = []
  if (options.kind === 'corporate' || options.kind === 'national') return { scope, rootIds: [...graph.rootIds], unresolvedLeaderNames }
  if (options.kind === 'area') return { scope, rootIds: [], unresolvedLeaderNames }

  // Jefe de División solo selecciona la vista. Nunca crea conexiones.
  const names = new Map<string, string | null>()
  const declarations = new Map<string, number>()
  const byId = new Map(graph.employees.map(e => [e.id, e]))
  for (const { id, original } of graph.employees) {
    const name = normalizeText(original.fullName)
    names.set(name, names.has(name) ? null : id)
    if (!scope.has(id)) continue
    const declared = normalizeText(original.divisionManager)
    declarations.set(declared, (declarations.get(declared) ?? 0) + 1)
  }
  for (const row of graph.rejectedRows) names.set(row.normalized.fullName, null)
  const candidates: string[] = []
  for (const [name, count] of declarations) {
    const id = names.get(name)
    if (!id) continue
    const leader = byId.get(id)!
    // Solo la declaración del candidato puede discrepar. No decidir empates por orden.
    const exception = scope.has(id) && normalizeText(leader.original.divisionManager) !== name
    if (count + Number(exception) === scope.size) candidates.push(id)
  }
  if (candidates.length === 1) return { scope, rootIds: candidates, unresolvedLeaderNames }
  const declared = [...declarations.keys()].sort()
  const [name] = declared
  const absentLeader = declared.length === 1 && name && !names.has(name) ? name : undefined
  return { scope, rootIds: [], unresolvedLeaderNames: declared, absentLeader }
}

interface ViewSource {
  graph: HierarchyResult
  selection: RootSelection
  functional: ReturnType<typeof resolveFunctionalReports>
  version: string
  placementIssues: ViewSource['functional']['issues']
}

function provisionalRoot(
  { graph, selection, functional }: ViewSource, options: Extract<ViewOptions, { kind: 'division' }>,
) {
  const { scope, absentLeader } = selection
  if (!absentLeader || graph.rejectedRows.some(row => matchesScope(row.original, options))) return

  const members = graph.employees.filter(e => scope.has(e.id))
  const missing = new Set(graph.issues.filter(i => i.code === 'E002').map(i => i.id))
  const direct = new Set<string>()
  // Un extremo externo debe ser alcanzable desde al menos un miembro propio.
  const terminals = new Set(members.map(e => e.affectedById))
  for (const e of graph.employees) {
    if (terminals.has(e.id) && missing.has(e.id) &&
        normalizeText(e.original.directManager) === absentLeader) direct.add(e.id)
  }
  if (!direct.size) return
  const reserved = new Set(graph.employees.map(e => e.id))
  for (const row of graph.rejectedRows) reserved.add(row.normalized.id)
  let id = JSON.stringify(['provisional', normalizeText(options.division), absentLeader])
  while (reserved.has(id) || functional.externalManagers.has(id)) id += '#'
  // El grafo está ordenado por ID, independientemente del orden de las filas.
  const leader: ProvisionalLeader = {
    kind: 'provisional', id, fullName: members[0].original.divisionManager, role: 'Jefe de división',
    position: null, memberIds: [], managerId: null, level: 1, corporateLevel: null, quantity: 0, status: 'valid',
  }
  const employees = graph.employees.map(e => direct.has(e.id) ? { ...e, managerId: id } : e)
  const connected = selectBranches(employees, [id])
  const index = new Map(employees.map(e => [e.id, e]))
  // Solo una salida a un responsable registrado explica una rama separada.
  for (const e of members) {
    if (connected.has(e.id)) continue
    if (!e.managerId || e.status === 'blocked' || e.indirectReports === null) return
    if (!scope.has(e.managerId) && index.get(e.managerId)?.indirectReports === null) return
  }
  return { leader, direct, employees }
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
  return 'division' in options && normalizeText(employee.division) !== normalizeText(options.division)
    ? employee.division.trim() : undefined
}

function groupMembers(
  members: HierarchyEmployee[], levels: Map<string, number>, options: ViewOptions, relative: boolean,
  separate: Set<string>, keys: Map<string, string>,
): EmployeeNode[] {
  const groups = new Map<string, EmployeeNode>()
  for (const employee of members) {
    const { id, original, managerId, status, directReports } = employee
    const level = relative ? levels.get(id) ?? null : employee.level
    const summary = level !== null && level >= 4
    const scope = options.kind === 'corporate' ? [] :
      [normalizeText(original.division), normalizeText(original.area)]
    // Incluso si sus reportes no son visibles, cada líder conserva su propio nodo.
    const key = options.kind !== 'national' && !separate.has(id) && summary && directReports === 0 && status === 'valid'
      ? JSON.stringify([managerId, level, normalizeText(original.position), !!employee.regional, ...scope])
      : JSON.stringify([id])
    const group = groups.get(key)
    if (group) {
      group.memberIds.push(id)
      group.quantity++
    } else {
      groups.set(key, {
        visualKey: keys.get(id)!, kind: summary ? 'group' : 'person', regional: employee.regional, memberIds: [id], managerId, level,
        corporateLevel: employee.level, fullName: summary ? null : original.fullName,
        position: original.position, quantity: 1, status, originDivision: origin(original, options),
      })
    }
  }
  return [...groups.values()]
}

// En el resumen solo se admiten aristas F entre directivos representados.
function nationalSelection(graph: HierarchyResult, config: FunctionalConfig): RootSelection {
  const divisions = new Map(graph.employees.map(e => [normalizeText(e.original.division), e.original.division]))
  const scope = new Set(graph.rootIds)
  const unresolvedLeaderNames: string[] = []
  const provisionalLeaders: ProvisionalLeader[] = []
  for (const division of [...divisions.keys()].sort()) {
    const options = { kind: 'division', division } as const
    const selection = findRoots(graph, options)
    if (selection.rootIds.length) {
      scope.add(selection.rootIds[0])
      continue
    }
    const proposal = selection.absentLeader && buildOrganizationView(graph, options, config)
    const leader = proposal && proposal.nodes.find(n => n.kind === 'provisional')
    if (leader) provisionalLeaders.push(leader)
    else unresolvedLeaderNames.push(divisions.get(division)!)
  }
  return { scope, rootIds: graph.rootIds.slice(), unresolvedLeaderNames, provisionalLeaders }
}

export function buildOrganizationView(
  graph: HierarchyResult, options: ViewOptions, config: FunctionalConfig = defaultFunctionalConfig,
): OrganizationView {
  const selection = options.kind === 'national' ? nationalSelection(graph, config) : findRoots(graph, options)
  const functional = resolveFunctionalReports(graph, config)
  const placements = options.kind === 'division'
    ? localPlacements(graph, config, options.division, selection.scope, selection.rootIds)
    : { employees: graph.employees, issues: [] }
  const source = {
    graph: { ...graph, employees: placements.employees }, selection,
    functional, version: config.version, placementIssues: placements.issues,
  }
  const candidate = options.kind === 'division' && provisionalRoot(source, options)
  if (candidate) {
    const view = assembleView(source, options, candidate)
    if (!view.issues.some(i => i.status !== 'notice')) return view
  }
  return assembleView(source, options)
}

function assembleView(
  { graph, selection, functional, version, placementIssues }: ViewSource, options: ViewOptions,
  provisional?: ReturnType<typeof provisionalRoot>,
): OrganizationView {
  const local = options.kind !== 'corporate'
  const national = options.kind === 'national'
  const relative = national || local && (options.levels !== 'corporate' || !!provisional)
  const { scope } = selection
  const employees = provisional?.employees ?? graph.employees
  const baseRoots = provisional ? [provisional.leader.id] : selection.rootIds
  const unresolvedLeaderNames = provisional ? [] : selection.unresolvedLeaderNames
  const requested = options.kind === 'division' ? options.superiorId : undefined
  const chains = requested && !provisional && !unresolvedLeaderNames.length ? ancestorChains(graph, baseRoots) : []
  const superior = commonAncestors(chains).find(e => e.id === requested)
  // Una pasada descendente memoriza si un tramo externo vuelve a algún miembro.
  // La pasada ascendente conserva solo tramos solicitados, sin ramas hermanas.
  const index = new Map(employees.map(e => [e.id, e]))
  const canReturn = selectBranches(employees, [...scope, ...baseRoots])
  const needed = new Set([...scope, ...baseRoots])
  const boundaries = new Set(baseRoots)
  const areaRoots = new Set<string>()
  const divisionRoots = options.kind === 'area'
    ? findRoots(graph, { kind: 'division', division: options.division }).rootIds : []
  const cycles = new Set(graph.issues.filter(i => i.code === 'E005').map(i => i.id))
  const parents = new Map<string, string>()
  for (const id of needed) {
    const e = index.get(id)
    if (!e || boundaries.has(id) || cycles.has(id)) continue
    const parent = e.managerId
    if (!parent) {
      if (options.kind === 'area' && (graph.rootIds.includes(id) ||
          divisionRoots.includes(id))) areaRoots.add(id)
      continue
    }
    if (national && !scope.has(parent)) continue
    if (options.kind !== 'corporate' && !canReturn.has(parent)) {
      if (!scope.has(id)) continue
      if (options.kind === 'area' && !cycles.has(parent)) areaRoots.add(parent)
    }
    parents.set(id, parent)
    needed.add(parent)
  }
  const rootIds = options.kind === 'area' ? [...areaRoots].sort() : baseRoots
  const eligible = employees.filter(e => needed.has(e.id))
  const levels = selectBranches(eligible.filter(e => parents.has(e.id)), rootIds.filter(id => !cycles.has(id)))
  const path = new Set<string>()
  if (superior) {
    for (const chain of chains) {
      let child = baseRoots[0]
      for (const ancestor of chain) {
        path.add(ancestor.id)
        parents.set(child, ancestor.id)
        child = ancestor.id
        if (ancestor === superior) break
      }
    }
  }
  const outsideBranchIds = [...scope].filter(id => !levels.has(id))
  const relevant = new Set([...needed, ...path])
  const visibleIds = new Set([...needed].filter(id => options.reports !== 'direct' || (levels.get(id) ?? Infinity) <= 2))
  for (const id of path) visibleIds.add(id)
  const members = employees.filter(e => scope.has(e.id) && visibleIds.has(e.id))
  const memberIds = new Set(members.map(e => e.id))
  const reports = functional.connections.filter(edge => visibleIds.has(edge.employeeId) && needed.has(edge.employeeId))
  for (const edge of functional.connections) {
    if (edge.managerType === 'internal' && needed.has(edge.employeeId)) relevant.add(edge.managerId)
  }
  const externalIds = new Set(reports.filter(edge => edge.managerType === 'external').map(edge => edge.managerId))
  const externalManagers = [...externalIds].map(id => functional.externalManagers.get(id)!)
  const contextIds = new Set([...visibleIds].filter(id => !memberIds.has(id)))
  for (const edge of reports) {
    if (edge.managerType === 'internal' && !memberIds.has(edge.managerId)) contextIds.add(edge.managerId)
  }
  const otherDivisionIds = employees.filter(e => contextIds.has(e.id) && origin(e.original, options)).map(e => e.id)
  const connections: OrganizationConnection[] = []
  for (const { id } of employees) {
    const managerId = parents.get(id)
    if (managerId && visibleIds.has(id) && visibleIds.has(managerId)) {
      connections.push({ type: 'hierarchical', line: 'solid', managerId, employeeId: id })
    }
  }
  connections.push(...reports)
  const rejected = graph.rejectedRows.filter(row => matchesScope(row.original, options))
  const rejectedNames = new Set(graph.rejectedRows.map(row => row.normalized.fullName))
  const rejectedRows = new Set(rejected.map(e => e.row))
  // La dependencia por encima de la raíz local no determina los niveles relativos.
  // Una entrada de área sin jefe conocido sigue pendiente salvo que sea el jefe de división.
  const roots = new Set(rootIds)
  const issues: OrganizationView['issues'] = graph.issues.filter(issue => {
    if (!local) return true
    if (issue.code === 'E002' && provisional?.direct.has(issue.id)) return false
    if ('row' in issue && rejectedRows.has(issue.row)) return true
    if (!relevant.has(issue.id)) return false
    if (relative && !scope.has(issue.id) && !levels.has(issue.id) && issue.status === 'pending') return false
    if (issue.code === 'E002' && rejectedNames.has(normalizeText(index.get(issue.id)!.original.directManager))) return true
    if (relative && roots.has(issue.id) && issue.field === 'directManager' &&
      (issue.code === 'E002' || issue.code === 'E007')) return false
    return true
  })
  const failures = new Set(issues.filter(issue => issue.status !== 'notice').map(issue => issue.id))
  const pendingIds = new Set(outsideBranchIds)
  function localStatus(e: HierarchyEmployee): HierarchyEmployee['status'] {
    if (!relative) return pendingIds.has(e.id) && e.status === 'valid' ? 'pending' : e.status
    if (cycles.has(e.id) || (pendingIds.has(e.id) && e.status === 'blocked')) return 'blocked'
    if (failures.has(e.id) || pendingIds.has(e.id)) return 'pending'
    return 'valid'
  }
  const visible = members.map(e => ({ ...e, status: localStatus(e) }))
  // Un vínculo funcional entre hermanos nunca debe plegarse sobre una sola caja.
  const separate = new Set(reports.filter(edge => edge.managerType === 'internal' &&
    index.get(edge.managerId)?.managerId === index.get(edge.employeeId)?.managerId).map(edge => edge.managerId))
  for (const manager of parents.values()) separate.add(manager)
  // Usar la posición estable en el índice global, independiente del filtro y de la fila de Excel.
  const keys = new Map(employees.map((e, i) => [e.id, 'box-' + i]))
  const nodes: ViewNode[] = groupMembers(visible, levels, options, relative, separate, keys)
  if (provisional) nodes.unshift(provisional.leader)
  const unconfirmed = selection.provisionalLeaders ?? []
  if (options.reports !== 'direct') nodes.push(...unconfirmed)
  for (const e of graph.employees) {
    if (memberIds.has(e.id) || !contextIds.has(e.id)) continue
    nodes.push({
      visualKey: keys.get(e.id)!, kind: 'context', regional: e.regional, memberIds: [e.id], managerId: e.managerId,
      level: relative ? levels.get(e.id) ?? null : e.level, corporateLevel: e.level,
      fullName: e.original.fullName, position: e.original.position, quantity: 0, status: localStatus(e),
      originDivision: origin(e.original, options),
    })
  }
  const affectedIds = graph.employees.filter(e => relevant.has(e.id) && localStatus(e) !== 'valid').map(e => e.id)
  const functionalIssues = functional.issues.filter(issue => !local ||
    relevant.has(issue.id) || rejected.some(row => row.normalized.id === issue.id))
  issues.push(...functionalIssues)
  const generalIssueCount = graph.issues.length + functional.issues.length - issues.length
  issues.push(...placementIssues)
  for (const leader of provisional ? [provisional.leader] : unconfirmed) {
    issues.push({
      id: leader.id, code: 'E010', severity: 'warning', status: 'notice',
      description: 'El jefe de división no cuenta con un registro propio en el FTE. Se ha identificado mediante la columna Jefe de División. Su información laboral está pendiente de completar.' +
        (options.levels === 'corporate' ? ' Se muestran niveles locales porque se desconocen los corporativos.' : ''),
    })
  }
  const missingCorporateLevels = local && !relative && employees.some(e => relevant.has(e.id) && e.level === null)
  const directCount = [...scope].filter(id => levels.get(id) === 2).length
  const indirectCount = [...scope].filter(id => (levels.get(id) ?? 0) > 2).length
  const problems = new Map(issues.filter(i => i.status !== 'notice').map(i => [i.id, i]))
  const pending = outsideBranchIds.map(id => {
    const e = index.get(id)!
    const issue = problems.get(id)
    const reason = issue?.description ?? (!rootIds.length ? 'Confirme la jefatura declarada en D.' :
      e.managerId && !scope.has(e.managerId) ? 'Jefatura externa sin ubicación local confirmada.' :
        'Rama sin enlace verificado con la raíz.')
    return { id, managerId: e.managerId, reason }
  })
  const impacts = issueImpacts([...graph.issues, ...functional.issues, ...placementIssues,
    ...issues.filter(i => i.code === 'E010')], issues, employees, scope, relevant, roots, pendingIds)
  return {
    impacts,
    connections, externalManagers, functionalConfigVersion: version,
    national: national ? { workforce: graph.employees.length, represented: scope.size + unconfirmed.length,
      unconfirmed: [...pending.map(p => index.get(p.id)!.original.fullName), ...unconfirmed.map(n => n.fullName)] } : undefined,
    scopeCount: scope.size, linkedCount: scope.size - pending.length, pending,
    directCount, indirectCount, rejectedCount: rejected.length,
    rootIds, nodes, employeeCount: members.length, issues, affectedIds,
    unresolvedLeaderNames, outsideBranchIds, otherDivisionIds, missingCorporateLevels,
    invalidSuperior: Boolean(requested && !superior),
    generalIssueCount,
    incomplete: !!unconfirmed.length || !rootIds.length || (local && rootIds.length > 1) || missingCorporateLevels ||
      unresolvedLeaderNames.length > 0 || outsideBranchIds.length > 0 ||
      affectedIds.length > 0 || rejected.length > 0 || impacts.some(item => item.effect === 'blocking'),
  }
}
