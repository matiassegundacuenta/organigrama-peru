import { buildHierarchy } from '../src/engine/hierarchy'
import { buildOrganizationView } from '../src/engine/organizationView'
import { validateEmployees } from '../src/engine/validation'
import type { EmployeeRow } from '../src/types/employee'
import type { ViewOptions } from '../src/types/organizationView'

export const scenarios = ['A', 'B', 'C', 'integrated'] as const
export const measure = (text: string) => text.length * 8

export function scenario(pattern: typeof scenarios[number], options: ViewOptions = { kind: 'corporate' }, reverse = false) {
  const rows: EmployeeRow[] = []
  const name = (id: string) => 'Persona ficticia ' + id
  function add(id: string, parent: string, position: string) {
    rows.push({ row: rows.length + 2, original: {
      id, fullName: name(id), directManager: parent ? name(parent) : '', position,
      division: parent ? id[0] : 'Superior', divisionManager: name(id[0]), area: 'Prueba',
    } })
  }
  function groups(parent: string, count: number, quantity = 4) {
    for (let i = 1; i <= count; i++) {
      for (let j = 1; j <= quantity; j++) add(parent + '-' + i + '-' + j, parent, 'Equipo ' + parent + ' · Rol ' + i)
    }
  }
  add('D', '', 'Dirección')
  if (pattern === 'A' || pattern === 'integrated') {
    add('A', 'D', 'Subgerencia A')
    for (const [index, count] of [2, 3, 4, 2, 3, 4].entries()) {
      const id = 'A' + (index + 1)
      add(id, 'A', 'Coordinación ' + (index + 1))
      groups(id, count)
    }
    add('A7', 'A', 'Análisis')
  }
  if (pattern === 'B' || pattern === 'integrated') {
    add('B', 'D', 'Subgerencia B')
    add('B1', 'B', 'Responsable B1')
    add('B2', 'B', 'Responsable B2')
    add('B1S', 'B1', 'Supervisión')
    groups('B1S', 3)
    groups('B1', 3)
    groups('B2', 5)
  }
  if (pattern === 'C' || pattern === 'integrated') {
    add('C', 'D', 'Jefatura C')
    add('C1', 'C', 'Coordinación')
    groups('C1', 2, 2)
    for (let i = 2; i <= 7; i++) add('C' + i, 'C', 'Análisis')
  }
  const approvedRootIds = ['D']
  const graph = buildHierarchy(validateEmployees(reverse ? rows.reverse() : rows, approvedRootIds), { approvedRootIds })
  return buildOrganizationView(graph, options)
}
