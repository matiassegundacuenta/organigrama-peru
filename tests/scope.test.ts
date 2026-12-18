import { expect, it } from 'vitest'
import { buildOrganizationView } from '../src/engine/organizationView'
import { division, employee, leaderName, load, name, team } from './provisionalCases'

const leader = employee('L', 'Superior ausente', { fullName: leaderName, divisionManager: 'Superior ausente' })
const outside = { division: 'Exterior' }

it('identifica la raíz por los demás miembros sin exigir su propio D', () => {
  const { graph } = load([leader, ...team(3)])
  expect(buildOrganizationView(graph, division)).toMatchObject({
    rootIds: [leader.id], employeeCount: 4, incomplete: false,
  })
  expect(graph.issues.map(i => i.code)).toEqual(['E002'])
})

it('rechaza dos candidatos rivales incluso cuando uno aparece primero', () => {
  const a = employee('A', name('B'), { divisionManager: name('B') })
  const b = employee('B', '', { divisionManager: name('A') })
  expect(buildOrganizationView(load([a, b]).graph, division).rootIds).toEqual([])
})

it('el puente no aporta plantilla ni incorpora a sus otros subordinados', () => {
  const bridge = employee('P', leaderName, outside)
  const { graph } = load([{ ...leader, divisionManager: leaderName }, bridge, employee('C', name('P')),
    employee('X', name('P'), outside)])
  expect(buildOrganizationView(graph, division)).toMatchObject({ employeeCount: 2, incomplete: false })
})

it('evalúa las entradas del área después de añadir la jefatura común', () => {
  const { graph } = load([{ ...leader, area: 'Superior' }, ...team(3)])
  expect(buildOrganizationView(graph, { ...division, kind: 'area', area: 'Área ficticia' }))
    .toMatchObject({ rootIds: [leader.id], employeeCount: 3, incomplete: false })
})

it('conserva una raíz provisional demostrada y el fragmento externo separado', () => {
  const boss = employee('X', '', outside)
  const { graph } = load([...team(2), boss, employee('Y', name('X'))], [boss.id])
  const view = buildOrganizationView(graph, division)
  expect(view.nodes.some(n => n.kind === 'provisional')).toBe(true)
  expect(view).toMatchObject({ employeeCount: 3, incomplete: true, outsideBranchIds: [employee('Y').id] })
})

it('revalida la ubicación explícita sin sobrescribir F y detecta ciclos y duplicados', () => {
  const child = employee('C', name('X'))
  const boss = employee('X', '', outside)
  const { graph } = load([leader, ...team(2), boss, child], [boss.id])
  const rule = { division: division.division, employeeId: child.id, managerId: leader.id, expectedManagerId: boss.id }
  const config = { version: '1', functionalReports: [], localPlacements: [rule] }
  expect(buildOrganizationView(graph, division, config).incomplete).toBe(false)
  expect(graph.employees.find(e => e.id === child.id)?.managerId).toBe(boss.id)
  for (const localPlacements of [[rule, rule], [{ ...rule, managerId: child.id }], [{ ...rule, expectedManagerId: 'Baja' }]]) {
    const view = buildOrganizationView(graph, division, { ...config, localPlacements })
    expect(view.incomplete).toBe(true)
    expect(view.issues.some(i => i.code === 'E008')).toBe(true)
  }
})

it('recupera varios puentes, conserva la rama sin retorno y no cambia el grafo', () => {
  const rows = [leader, employee('A', leaderName, outside), employee('B', name('A'), outside),
    employee('C', name('B')), employee('D', name('B')), employee('E', name('C'), outside),
    employee('F', name('E')), employee('X', '', outside), employee('Y', name('X')), employee('Z', name('Y'))]
  const { graph } = load(rows)
  const snapshot = structuredClone(graph)
  for (const reports of ['all', 'direct', 'all'] as const) {
    const view = buildOrganizationView(graph, { ...division, reports })
    expect(view).toMatchObject({ incomplete: true, linkedCount: 4, scopeCount: 6, directCount: 0,
      indirectCount: 3, employeeCount: reports === 'all' ? 6 : 1 })
    expect(view.pending.map(p => p.id)).toEqual([employee('Y').id, employee('Z').id])
    expect(view.nodes.filter(n => n.kind === 'context')).toHaveLength(reports === 'all' ? 4 : 1)
    if (reports === 'all') {
      expect(view.connections).toHaveLength(8)
      expect(view.nodes.find(n => n.memberIds.includes(employee('F').id))?.level).toBe(6)
    }
  }
  expect(graph).toEqual(snapshot)
})

it('aísla áreas homónimas y conserva el responsable en el área unipersonal', () => {
  const rows = [{ ...leader, area: 'Otra' }, ...team(1), employee('X', leaderName, outside)]
  const view = buildOrganizationView(load(rows).graph, { ...division, kind: 'area', area: 'Área ficticia' })
  expect(view).toMatchObject({ scopeCount: 1, directCount: 1, incomplete: false })
  expect(view.nodes).toHaveLength(2)
})

it('mantiene E005 entre divisiones incluso al intentar aprobar un integrante', () => {
  const a = { ...leader, directManager: name('X') }
  const x = employee('X', leaderName, outside)
  for (const approved of [[], [a.id]]) {
    const { graph } = load([a, x, ...team(3)], approved)
    const view = buildOrganizationView(graph, division)
    expect(view.incomplete).toBe(true)
    expect(graph.issues.filter(i => i.code === 'E005')).toHaveLength(2)
    expect(view.nodes.every(n => n.level === null)).toBe(true)
    expect(view.connections.every(e => e.employeeId !== a.id && e.employeeId !== x.id)).toBe(true)
  }
})

it('distingue el impacto del cruce pendiente del superior y del puente', () => {
  const top = employee('T', '', outside)
  const boss = employee('B', name('T'), outside)
  const bridge = employee('P', leaderName, outside)
  const { graph } = load([{ ...leader, directManager: name('T') }, top, boss, bridge,
    employee('D', name('P')), employee('E', name('B')), employee('F', name('E'))], [top.id])
  const view = buildOrganizationView(graph, { ...division, reports: 'direct' })
  const impact = (key: string) => view.impacts.find(i => i.issue.id === employee(key).id && i.issue.code === 'E009')
  expect(impact('L')?.effect).toBe('notice')
  expect(impact('D')?.effect).toBe('notice')
  expect(impact('E')).toMatchObject({ effect: 'blocking', affectedIds: [employee('E').id, employee('F').id] })
  expect(view.incomplete).toBe(true)
})

it('no pliega un enlace funcional entre hojas hermanas sobre su propia caja', () => {
  const rows = [leader, ...team(1, 1), employee('A', name('I0')), employee('B', name('I0'))]
  const { graph } = load(rows)
  const view = buildOrganizationView(graph, division, { version: '1',
    functionalReports: [{ employeeId: employee('A').id, internalManagerId: employee('B').id }] })
  expect(view.nodes.filter(n => n.level === 4).map(n => n.quantity)).toEqual([1, 1])
  expect(view.indirectCount).toBe(3)
  expect(view.connections.filter(c => c.line === 'dotted')).toHaveLength(1)
})

it('impide elegir por mayoría y mantiene claves opacas al invertir y filtrar', () => {
  const rows = [leader, ...team(8, 3)]
  const graph = load(rows).graph
  const full = buildOrganizationView(graph, division)
  const filtered = buildOrganizationView(load([...rows].reverse()).graph, { ...division, reports: 'direct' })
  for (const n of filtered.nodes) {
    if (n.kind === 'provisional') throw new Error('La raíz está registrada')
    expect(n.visualKey).not.toContain('ID-TEST')
    expect(full.nodes.find(v => v.memberIds.includes(n.memberIds[0]))).toMatchObject({ visualKey: n.visualKey })
  }
  rows[3].divisionManager = name('D4')
  expect(buildOrganizationView(load(rows).graph, division)).toMatchObject({ rootIds: [], incomplete: true })
})
