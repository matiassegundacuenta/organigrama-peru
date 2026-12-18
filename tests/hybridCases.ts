import { buildHierarchy } from '../src/engine/hierarchy'
import { buildOrganizationView } from '../src/engine/organizationView'
import { validateEmployees } from '../src/engine/validation'
import type { EmployeeRow } from '../src/types/employee'
import type { FunctionalReport } from '../src/types/functionalReports'
import type { ViewOptions } from '../src/types/organizationView'

const division = 'División de prueba'
const name = (id: string) => 'Persona ficticia ' + id

function organization() {
  const rows: EmployeeRow[] = []
  function add(id: string, manager: string, position: string, origin = division) {
    rows.push({ row: rows.length + 2, original: {
      id, fullName: name(id), directManager: manager ? name(manager) : '',
      position, division: origin, area: 'Área de prueba', divisionManager: name('S'),
    } })
  }
  function view(options: ViewOptions, functionalReports: FunctionalReport[] = [], reverse = false) {
    const approvedRootIds = ['D']
    const graph = buildHierarchy(validateEmployees(reverse ? rows.toReversed() : rows, approvedRootIds), { approvedRootIds })
    return buildOrganizationView(graph, options, { version: '1', functionalReports })
  }
  add('D', '', 'Dirección', 'Otra división')
  return { add, rows, view }
}

export function direct(count: number) {
  const { add, view } = organization()
  for (let i = 0; i < count; i++) add('P' + i, 'D', 'Puesto ' + i)
  return view({ kind: 'corporate' })
}

export const teams = [3, 4, 5, 6, 3, 4, 6]

export function coordinators(sizes = teams, quantity = 2, variant: 'base' | 'context' | 'local' | 'mixed' | 'incomplete' = 'base',
  reverse = false) {
  const { add, rows, view } = organization()
  add('S', 'D', 'Subgerencia')
  sizes.forEach((count, i) => {
    add('C' + i, 'S', 'Coordinación ' + i)
    for (let j = 0; j < count; j++) {
      for (let k = 0; k < quantity; k++) add([i, j, k].join('-'), 'C' + i, 'Especialidad ' + j)
    }
  })
  const reports: FunctionalReport[] = []
  if (variant === 'incomplete') add('X', 'Sin resolver', 'Pendiente')
  if (variant === 'mixed') {
    add('A', '0-0-0', 'Puesto de prueba con descripción muy extensa '.repeat(3), 'Otra división')
    add('B', 'A', 'Equipo adicional')
    for (let i = 0; i < 8; i++) add('L' + i, 'S', 'Puesto ' + i)
    const manager = rows.find(row => row.original.id === 'C1')!.original
    const longName = manager.fullName + ' Sintética'.repeat(8)
    for (const { original } of rows) if (original.directManager === manager.fullName) original.directManager = longName
    manager.fullName = longName
    reports.push(
      { employeeId: 'B', externalManagerId: 'REG', externalManagerName: 'Jefatura regional ficticia' },
      { employeeId: '3-2-0', internalManagerId: 'C0' },
      { employeeId: 'C2', internalManagerId: 'C1' },
      { employeeId: '0-0-0', internalManagerId: 'S' },
      { employeeId: 'A', internalManagerId: '6-3-0' },
    )
  }
  if (variant === 'base' || variant === 'incomplete') return view({ kind: 'corporate' }, reports, reverse)
  return view({ kind: 'division', division, levels: variant === 'local' ? 'relative' : 'corporate', superiorId: variant === 'local' ? undefined : 'D' }, reports, reverse)
}
