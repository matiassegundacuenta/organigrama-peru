import { expect, it } from 'vitest'
import { buildOrganizationView } from '../src/engine/organizationView'
import { division, employee, leaderName, load, name, team } from './provisionalCases'

const country = employee('N', name('N'), { division: 'Central', divisionManager: name('N') })
const leader = employee('L', name('N'), { fullName: leaderName, divisionManager: name('N') })
const central = { ...division, division: 'Central' }
const national = { kind: 'national' } as const

it('requiere aprobación expresa del autorreporte y conserva E004 sin arista', () => {
  const rows = [country, leader, ...team(3)]
  for (const approved of [false, true]) {
    const { graph, findings } = load(rows, approved ? [country.id] : [])
    const view = buildOrganizationView(graph, central)
    expect(view).toMatchObject({ incomplete: !approved, scopeCount: 1, connections: [] })
    expect(findings.some(f => f.issue.code === 'E004' && f.issue.status === (approved ? 'notice' : 'pending'))).toBe(true)
    expect(buildOrganizationView(graph, division).incomplete).toBe(false)
    expect(buildOrganizationView(graph, national).incomplete).toBe(!approved)
  }
})

it('limita el resumen a líderes y distingue el vínculo funcional del jerárquico', () => {
  const sibling = employee('S', name('N'), { division: 'Anexa', divisionManager: name('S') })
  const { graph } = load([country, leader, sibling, ...team(100)], [country.id])
  const base = buildOrganizationView(graph, national)
  const view = buildOrganizationView(graph, national, { version: '1',
    functionalReports: [{ employeeId: sibling.id, internalManagerId: leader.id }] })
  expect(view).toMatchObject({ incomplete: false, employeeCount: 3, national: { workforce: 103, represented: 3 } })
  expect(view.nodes).toEqual(base.nodes)
  expect(view.connections.map(c => c.type)).toEqual(['hierarchical', 'hierarchical', 'functional'])
  expect(buildOrganizationView(graph, { kind: 'corporate' }).employeeCount).toBe(103)
})

it('muestra la referencia provisional sin inventar un enlace y bloquea un autorreporte común', () => {
  const { graph } = load([country, ...team(3)], [country.id])
  const view = buildOrganizationView(graph, national)
  expect(view).toMatchObject({ incomplete: true, connections: [], national: { represented: 2, unconfirmed: [leaderName] } })
  expect(view.nodes.some(n => n.kind === 'provisional')).toBe(true)
  const other = load([country, leader, ...team(3), employee('X', name('X'))], [country.id])
  const local = buildOrganizationView(other.graph, division)
  expect(local.incomplete).toBe(true)
  expect(local.connections.every(c => c.employeeId !== c.managerId)).toBe(true)
})
