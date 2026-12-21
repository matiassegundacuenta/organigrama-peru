import type { ValidatedRow } from '../types/employee'
import type { Identity } from '../types/fteValidation'
import type { buildIndexedHierarchy } from './hierarchy'

type Groups = ReadonlyMap<string, readonly ValidatedRow[]>

interface RowRelations {
  identity: Identity
  /** Valores declarados. Ninguno se sobrescribe al confirmar una raíz. */
  divisionManager: string
  directManager: string
  approvalRequested: boolean
  effective: { kind: 'rejected' | 'root' | 'unresolved' } |
    { kind: 'linked' | 'cycle'; managerId: string }
}

export interface ReviewIndexes {
  byRow: ReadonlyMap<number, ValidatedRow>
  byId: Groups
  byName: Groups
  directReferences: Groups
  divisionReferences: Groups
  byDivision: Groups
  areasByDivision: ReadonlyMap<string, Groups>
  rejectedRows: readonly ValidatedRow[]
  relationsByRow: ReadonlyMap<number, RowRelations>
}

function add(groups: Map<string, ValidatedRow[]>, key: string, row: ValidatedRow) {
  if (!key) return
  const matches = groups.get(key) ?? []
  matches.push(row)
  groups.set(key, matches)
}

/** Índices de la hoja completa. Usar el enlace efectivo de V2 sin volver a resolver nombres. */
export function reviewIndexes(
  { graph, byRow, byName, employeesById }: ReturnType<typeof buildIndexedHierarchy>,
  approvedRootIds: readonly string[],
): ReviewIndexes {
  const byId = new Map<string, ValidatedRow[]>()
  const directReferences = new Map<string, ValidatedRow[]>()
  const divisionReferences = new Map<string, ValidatedRow[]>()
  const byDivision = new Map<string, ValidatedRow[]>()
  const areasByDivision = new Map<string, Map<string, ValidatedRow[]>>()
  const relationsByRow = new Map<number, RowRelations>()
  const requested = new Set(approvedRootIds.map(id => id.trim()).filter(Boolean))
  const roots = new Set(graph.rootIds)

  for (const row of byRow.values()) {
    const { id, directManager, divisionManager, division, area } = row.normalized
    add(byId, id, row)
    add(directReferences, directManager, row)
    add(divisionReferences, divisionManager, row)
    add(byDivision, division, row)
    if (division && area) {
      const areas = areasByDivision.get(division) ?? new Map<string, ValidatedRow[]>()
      add(areas, area, row)
      areasByDivision.set(division, areas)
    }
  }

  for (const row of byRow.values()) {
    const { id } = row.normalized
    const employee = employeesById.get(id)
    const identity: Identity = employee ? { kind: 'verified', id } : {
      kind: 'unverified',
      reason: !id ? 'missing' : byId.get(id)!.length > 1 ? 'duplicate' : 'rejected',
    }
    let effective: RowRelations['effective']
    if (!employee) effective = { kind: 'rejected' }
    else if (roots.has(id)) effective = { kind: 'root' }
    else if (employee.managerId === null) effective = { kind: 'unresolved' }
    else effective = {
      kind: employee.indirectReports === null ? 'cycle' : 'linked',
      managerId: employee.managerId,
    }
    relationsByRow.set(row.row, {
      identity, effective, approvalRequested: requested.has(id),
      divisionManager: row.original.divisionManager, directManager: row.original.directManager,
    })
  }

  return {
    byRow, byId, byName, directReferences, divisionReferences, byDivision, areasByDivision,
    rejectedRows: graph.rejectedRows, relationsByRow,
  }
}
