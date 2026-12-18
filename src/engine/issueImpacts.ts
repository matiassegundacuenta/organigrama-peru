import type { HierarchyEmployee } from '../types/hierarchy'
import type { IssueImpact } from '../types/organizationView'

/** Solo propagar dentro del ámbito. La raíz detiene los efectos de su superior. */
export function issueImpacts(all: IssueImpact['issue'][], included: IssueImpact['issue'][],
  employees: HierarchyEmployee[], scope: Set<string>, relevant: Set<string>, roots: Set<string>, pending: Set<string>) {
  const local = new Set(included)
  const children = new Map<string, string[]>()
  for (const { id, managerId } of employees) {
    if (!managerId || roots.has(id) || !relevant.has(id)) continue
    const list = children.get(managerId) ?? []
    list.push(id)
    children.set(managerId, list)
  }
  return all.map((issue): IssueImpact => {
    const { id } = issue
    if (!local.has(issue)) return {
      issue, effect: 'general', affectedIds: [],
      reason: !relevant.has(id) ? 'Fuera del ámbito.' : roots.has(id)
        ? 'Por encima de la raíz local.' : 'Resuelto localmente o solo de contexto.',
    }
    const seen = new Set([id])
    if (issue.code !== 'E008') {
      for (const key of seen) for (const child of children.get(key) ?? []) seen.add(child)
    }
    const affectedIds = [...seen].filter(key => scope.has(key))
    if (issue.code === 'E009' && pending.has(id)) {
      return { issue, effect: 'blocking', reason: 'Confirme la ubicación local de esta rama externa.', affectedIds }
    }
    return { issue, effect: issue.status === 'notice' ? 'notice' : 'blocking',
      reason: issue.description, affectedIds }
  })
}
