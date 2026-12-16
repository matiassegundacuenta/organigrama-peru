import { describe, expect, it } from 'vitest'
import { buildHierarchy } from '../src/engine/hierarchy'
import { buildOrganizationView } from '../src/engine/organizationView'
import { mapFields, validateEmployees } from '../src/engine/validation'
import { fields } from '../src/types/employee'
import type { OrganizationView } from '../src/types/organizationView'
import fixture from './fixtures/FTE_Casos_Prueba.json'

function sample(id: string) {
  const item = fixture.cases.find(item => item.id === id)
  if (!item) throw new Error('Caso ficticio inexistente')
  return item
}

function hierarchy(id = 'valid', reverse = false) {
  const config = fixture.defaultConfiguration
  const rows = sample(id).rows.map((values, index) => ({
    row: index + 2,
    original: mapFields(field => values[fields.indexOf(field)]),
  }))
  const input = validateEmployees(reverse ? rows.reverse() : rows, config.approvedRootIds)
  return buildHierarchy(input, config)
}

function node(view: OrganizationView, id: string) {
  const result = view.nodes.find(n => n.memberIds.includes(id))
  if (!result) throw new Error('Falta un nodo de prueba')
  return result
}

const corporate = { kind: 'corporate' } as const
const operations = { kind: 'division', division: 'Operaciones' } as const
const area = { kind: 'area', division: 'Finanzas', area: 'Contabilidad' } as const

describe('Selección y agrupación organizacional', () => {
  it('representa a cada empleado una vez, sin fusionar jefes ni cargos distintos', () => {
    const graph = hierarchy()
    const view = buildOrganizationView(graph, corporate)
    expect(view.incomplete).toBe(false)
    expect(view.employeeCount).toBe(sample('valid').expected.employeeCount)
    expect(view.nodes.flatMap(n => n.memberIds).sort()).toEqual(graph.employees.map(e => e.id))
    expect(view.nodes.reduce((sum, n) => sum + n.quantity, 0)).toBe(view.employeeCount)
    for (const e of graph.employees) {
      const item = node(view, e.id)
      expect(item.managerId).toBe(e.managerId)
      expect(item.position).toBe(e.original.position)
      expect(item.fullName).toBe(e.level! <= 3 ? e.original.fullName : null)
      expect(item.quantity).toBe(new Set(item.memberIds).size)
    }
    expect(node(view, '00000006').memberIds).toEqual(['00000006', '00000007', '00000010'])
    expect(node(view, '00000009').memberIds).toEqual(['00000009'])
    expect(node(view, '00000008').memberIds).toEqual(['00000008'])
    expect(node(view, '00000011')).toMatchObject({ kind: 'group', quantity: 1, level: 4 })
    expect(node(view, '00000012')).toMatchObject({ managerId: '00000011', quantity: 2 })
  })

  it.each(sample('valid').expected.groupExamples!)(
    'reproduce el grupo de $position en $divisionFilter', example => {
      const { divisionFilter, ...expected } = example
      const view = buildOrganizationView(hierarchy(), { kind: 'division', division: divisionFilter })
      expect(node(view, example.memberIds[0])).toMatchObject({
        ...expected, kind: 'group', quantity: example.memberIds.length,
      })
    },
  )

  it('mantiene los cruces entre divisiones y explicita las diferencias de clasificación', () => {
    const graph = hierarchy()
    const view = buildOrganizationView(graph, operations)
    expect(view.employeeCount).toBe(6)
    expect(view.otherDivisionIds).toEqual(['00000010'])
    expect(node(view, '00000010')).toMatchObject({ managerId: '00000004', quantity: 1 })
    const finance = buildOrganizationView(graph, { kind: 'division', division: 'Finanzas' })
    expect(finance.outsideBranchIds).toEqual(['00000010'])
    expect(finance.incomplete).toBe(true)
  })

  it('incluye varios jefes externos sin contarlos ni cambiar vínculos', () => {
    const view = buildOrganizationView(hierarchy(), area)
    expect(view.rootIds).toEqual(['00000005', '00000010'])
    expect(view.incomplete).toBe(true)
    expect(view.employeeCount).toBe(6)
    expect(view.nodes.reduce((sum, n) => sum + n.quantity, 0)).toBe(6)
    expect(view.nodes.filter(n => n.kind === 'context').flatMap(n => n.memberIds))
      .toEqual(['00000003', '00000004'])
    expect(node(view, '00000010').managerId).toBe('00000004')
  })

  it.each([
    { options: corporate, count: 3 },
    { options: operations, count: 2 },
    { options: area, count: 4 },
  ])('limita $options.kind a raíces y reportes directos', ({ options, count }) => {
    const view = buildOrganizationView(hierarchy(), { ...options, reports: 'direct' })
    expect(view.employeeCount).toBe(count)
    expect(view.nodes.every(n => n.kind === 'context' ||
      n.memberIds.every(id => view.rootIds.includes(id)) ||
      (n.managerId !== null && view.rootIds.includes(n.managerId)))).toBe(true)
  })

  it('recalcula niveles y cambia la agrupación solo en la vista solicitada', () => {
    const graph = hierarchy()
    const before = structuredClone(graph)
    const options = { kind: 'area', division: ' OPERACIONES ', area: 'seleccion' } as const
    const view = buildOrganizationView(graph, { ...options, levels: 'relative' })
    expect(node(view, '00000004')).toMatchObject({ level: 1, corporateLevel: 3 })
    expect(node(view, '00000006')).toMatchObject({ level: 2, corporateLevel: 4, kind: 'person' })
    expect(node(buildOrganizationView(graph, options), '00000006').quantity).toBe(2)
    expect(graph).toEqual(before)
    expect(buildOrganizationView(hierarchy('valid', true), options))
      .toEqual(buildOrganizationView(graph, options))
  })

  it.each(['cycle', 'missing-manager', 'ambiguous-manager', 'self-report', 'duplicate-id'])(
    'expone inconsistencias de %s sin perder miembros ni inventar niveles', id => {
      const graph = hierarchy(id)
      const view = buildOrganizationView(graph, { ...corporate, levels: 'relative' })
      expect(view.incomplete).toBe(true)
      expect(view.employeeCount + graph.rejectedRows.length).toBe(sample(id).rows.length)
      expect(view.issues.some(issue => issue.code === sample(id).expected.issue)).toBe(true)
      for (const e of graph.employees.filter(e => e.status !== 'valid')) {
        expect(view.affectedIds).toContain(e.id)
        expect(node(view, e.id)).toMatchObject({ status: e.status, level: null, quantity: 1 })
      }
    },
  )
})
