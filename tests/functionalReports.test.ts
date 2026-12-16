import { describe, expect, it } from 'vitest'
import { buildHierarchy } from '../src/engine/hierarchy'
import { buildOrganizationView } from '../src/engine/organizationView'
import { mapFields, validateEmployees } from '../src/engine/validation'
import { fields } from '../src/types/employee'
import type { FunctionalReport } from '../src/types/functionalReports'
import fixture from './fixtures/FTE_Casos_Prueba.json'

function sample(id: string) {
  const data = fixture.cases.find(item => item.id === id)
  if (!data) throw new Error('Caso ficticio inexistente')
  return data
}

function hierarchy(id = 'functional-config') {
  const config = fixture.defaultConfiguration
  const rows = sample(id).rows.map((values, index) => ({
    row: index + 2,
    original: mapFields(field => values[fields.indexOf(field)]),
  }))
  return buildHierarchy(validateEmployees(rows, config.approvedRootIds), config)
}

const { configuration, expected } = sample('functional-config')
const config = { version: '1', ...configuration! }
const [external] = config.functionalReports
const internal = { employeeId: '00000006', internalManagerId: '00000003' }
const corporate = { kind: 'corporate' } as const
const area = { kind: 'area', division: 'Operaciones', area: 'Selección' } as const

function view(rules: FunctionalReport[], graph = hierarchy()) {
  return buildOrganizationView(graph, corporate, { version: '2', functionalReports: rules })
}

describe('Reportes funcionales y regionales', () => {
  it('mantiene ambas conexiones del fixture sin modificar el grafo ni el total FTE', () => {
    const graph = hierarchy()
    const before = structuredClone(graph)
    const base = buildOrganizationView(graph, corporate)
    const regional = buildOrganizationView(graph, corporate, config)
    expect(base.connections.every(edge => edge.type === 'hierarchical')).toBe(true)
    expect(base.externalManagers).toEqual([])
    expect(regional.functionalConfigVersion).toBe(config.version)
    expect(regional.employeeCount).toBe(expected.employeeCount)
    expect(regional.nodes).toEqual(base.nodes)
    expect(regional.issues).toEqual(base.issues)
    expect(regional.externalManagers).toEqual([
      { id: external.externalManagerId, name: external.externalManagerName },
    ])
    const [managerId, employeeId] = expected.functionalEdge!
    expect(regional.connections.filter(edge => edge.employeeId === employeeId)).toEqual([
      { type: 'hierarchical', line: 'solid', managerId: expected.hierarchicalParentOf00000003, employeeId },
      { type: 'functional', line: 'dotted', managerType: 'external', managerId, employeeId },
    ])
    expect(graph).toEqual(before)
  })

  it('incluye al interno fuera del área como contexto y solo conecta al miembro configurado', () => {
    const graph = hierarchy()
    const result = buildOrganizationView(graph, area, { version: '2', functionalReports: [external, internal] })
    expect(result.externalManagers).toEqual([])
    expect(result.employeeCount).toBe(buildOrganizationView(graph, area).employeeCount)
    expect(result.nodes.find(n => n.memberIds.includes(internal.internalManagerId)))
      .toMatchObject({ kind: 'context', quantity: 0 })
    expect(result.connections.filter(e => e.type === 'functional')).toMatchObject([
      { managerType: 'internal', managerId: internal.internalManagerId, employeeId: internal.employeeId },
    ])
  })

  it('reutiliza una entidad regional y mantiene el orden al invertir la configuración', () => {
    const second = { ...external, employeeId: '00000002' }
    const result = view([external, second])
    expect(result).toEqual(view([second, external]))
    expect(result.externalManagers).toHaveLength(1)
    expect(result.connections.filter(e => e.type === 'functional')).toHaveLength(2)
  })

  it.each([
    [external, external],
    [external, { ...internal, employeeId: external.employeeId }],
    [{ ...external, internalManagerId: '00000002' }],
    [{ ...external, employeeId: ' ' }],
    [{ ...external, externalManagerName: ' ' }],
    [{ ...external, externalManagerId: '00000001' }],
    [{ ...internal, internalManagerId: 'inexistente' }],
    [{ ...internal, internalManagerId: internal.employeeId }],
    [{ ...internal, employeeId: 'inexistente' }],
    [{ employeeId: '00000002' }],
    [external, { ...external, employeeId: '00000002', externalManagerName: 'Otra entidad ficticia' }],
  ].map(rules => ({ rules })))('rechaza configuración inválida con E008 (caso %#)', ({ rules }) => {
    const result = view(rules)
    expect(result.incomplete).toBe(true)
    expect(result.issues.some(issue => issue.code === 'E008')).toBe(true)
    expect(result.connections.some(edge => edge.type === 'functional')).toBe(false)
    expect(result.externalManagers).toEqual([])
  })

  it('descarta IDs ambiguos del FTE y conserva las demás asignaciones', () => {
    const result = view([internal, external], hierarchy('duplicate-id'))
    expect(result.issues.filter(i => i.code === 'E008')).toMatchObject([{ id: internal.employeeId }])
    expect(result.connections.filter(e => e.type === 'functional')).toMatchObject([
      { employeeId: external.employeeId },
    ])
  })

  it('no aplica una configuración sin versión', () => {
    const result = buildOrganizationView(hierarchy(), corporate, { ...config, version: ' ' })
    expect(result.issues.filter(i => i.code === 'E008')).toHaveLength(1)
    expect(result.connections.every(e => e.type === 'hierarchical')).toBe(true)
  })

  it('revalida bajas y cambios de jefe local en cada carga sin aplicar ajustes antiguos', () => {
    const rules = ['00000007', '00000008'].map(employeeId => ({
      ...external, employeeId, expectedLocalManagerId: '00000004',
    }))
    expect(view(rules).connections.filter(e => e.type === 'functional')).toHaveLength(2)
    const updated = view(rules, hierarchy('updated'))
    expect(updated.issues.filter(i => i.code === 'E008').map(i => i.id)).toEqual(['00000007', '00000008'])
    expect(updated.connections.filter(e => e.employeeId === '00000007')).toMatchObject([
      { type: 'hierarchical', managerId: '00000005' },
    ])
    expect(updated.externalManagers).toEqual([])
  })
})
