import { describe, expect, it } from 'vitest'
import { buildHierarchy } from '../src/engine/hierarchy'
import { buildOrganizationView, divisionSuperiors } from '../src/engine/organizationView'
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

function localGraph(parent = 'Enlace', workerParent = 'Equipo', approvedRootIds: string[] = []) {
  const rows = [
    ['Cima', '', 'Central', 'Cima'],
    ['Enlace', 'Cima', 'Central', 'Cima'],
    ['Rama', parent, 'Norte', 'Rama'],
    ['Equipo', 'Rama', 'Norte', 'Rama'],
    ['Uno', workerParent, 'Norte', 'Rama'],
    ['Dos', 'Equipo', 'Norte', 'Rama'],
    ['Cruce', 'Equipo', 'Apoyo', 'Cruce'],
    ['Hermana', 'Enlace', 'Sur', 'Hermana'],
    ['Pendiente', 'Desconocido', 'Otra', 'Pendiente'],
  ].map(([id, directManager, division, divisionManager], index) => ({
    row: index + 2,
    original: { id, fullName: id, directManager, division, divisionManager, area: 'Base', position: 'Puesto' },
  }))
  return buildHierarchy(validateEmployees(rows, approvedRootIds), { approvedRootIds })
}

describe('Configuración local de gerencias', () => {
  const north = { kind: 'division', division: 'Norte' } as const
  const south = { kind: 'division', division: 'Sur', superiorId: 'Enlace' } as const
  const base = { kind: 'area', division: 'Norte', area: 'Base' } as const

  it('mantiene el camino sin importar ramas hermanas, duplicar personas ni alterar otras vistas', () => {
    const graph = localGraph()
    const original = structuredClone(graph)
    const other = buildOrganizationView(graph, south)
    const plain = buildOrganizationView(graph, north)
    expect(divisionSuperiors(graph, ' NORTE ').map(e => e.id)).toEqual(['Enlace', 'Cima'])
    expect(node(plain, 'Uno')).toMatchObject({ level: 3, fullName: 'Uno', position: 'Puesto' })
    const view = buildOrganizationView(graph, { ...north, superiorId: 'Cima' })
    expect(view).toMatchObject({ rootIds: ['Rama'], incomplete: false, employeeCount: 4, otherDivisionIds: ['Cima', 'Enlace'] })
    expect(node(view, 'Cima')).toMatchObject({ kind: 'context', level: null, quantity: 0, originDivision: 'Central' })
    expect(node(view, 'Enlace')).toMatchObject({ kind: 'context', level: null, managerId: 'Cima', quantity: 0 })
    expect(node(view, 'Rama')).toMatchObject({ level: 1, fullName: 'Rama', managerId: 'Enlace' })
    expect(node(view, 'Uno')).toMatchObject({ kind: 'person', fullName: 'Uno', level: 3, quantity: 1 })
    expect(view.nodes.some(n => n.memberIds.includes('Cruce'))).toBe(false)
    expect(view.nodes.flatMap(n => n.memberIds).sort()).toEqual(['Cima', 'Dos', 'Enlace', 'Equipo', 'Rama', 'Uno'])
    expect(view.connections).toHaveLength(5)
    for (const edge of view.connections) {
      expect(graph.employees.find(e => e.id === edge.employeeId)?.managerId).toBe(edge.managerId)
    }
    const changed = buildOrganizationView(graph, { ...north, superiorId: 'Enlace' })
    expect(node(changed, 'Uno')).toMatchObject({ level: 3, quantity: 1 })
    expect(buildOrganizationView(graph, south)).toEqual(other)
    expect(buildOrganizationView(graph, north)).toEqual(plain)
    expect(graph).toEqual(original)
  })

  it('revalida al cambiar el jefe y rechaza descendientes, hermanos e identidades ausentes', () => {
    const graph = localGraph('Cima')
    for (const superiorId of ['Enlace', 'Equipo', 'Hermana', 'Ausente', 'Rama']) {
      expect(buildOrganizationView(graph, { ...north, superiorId }))
        .toEqual({ ...buildOrganizationView(graph, north), invalidSuperior: true })
    }
    expect(divisionSuperiors(graph, 'Norte').map(e => e.id)).toEqual(['Cima'])
    expect(divisionSuperiors(graph, 'No existe')).toEqual([])
  })

  it.each([north, base])('valida $kind sin raíz corporativa y bloquea roturas internas', options => {
    const graph = localGraph()
    const view = buildOrganizationView(graph, options)
    expect(view.incomplete).toBe(false)
    expect(view.generalIssueCount).toBeGreaterThan(0)
    expect(view.issues.every(issue => issue.code === 'E009')).toBe(true)
    expect(view.nodes.every(n => n.status === 'valid')).toBe(true)
    expect(buildOrganizationView(graph, corporate).incomplete).toBe(true)
    expect(buildOrganizationView(graph, { ...options, levels: 'corporate' }).incomplete).toBe(true)
    const invalid = buildOrganizationView(localGraph('Enlace', 'Inexistente'), options)
    expect(invalid.incomplete).toBe(true)
    expect(invalid.issues.some(issue => issue.code === 'E002' && issue.id === 'Uno')).toBe(true)
  })

  it('mantiene un ciclo interno bloqueado y fuera del selector de superiores', () => {
    const graph = localGraph('Equipo')
    expect(divisionSuperiors(graph, 'Norte')).toEqual([])
    const view = buildOrganizationView(graph, north)
    expect(view.incomplete).toBe(true)
    expect(node(view, 'Uno')).toMatchObject({ status: 'blocked', level: null })
    expect(buildOrganizationView(graph, base).incomplete).toBe(true)
  })

  it('conserva niveles corporativos opcionales y limita los cruces al alcance visible', () => {
    const graph = localGraph('Enlace', 'Equipo', ['Cima'])
    const view = buildOrganizationView(graph, { ...north, levels: 'corporate', superiorId: 'Enlace' })
    expect(view.incomplete).toBe(false)
    expect(node(view, 'Enlace').level).toBe(2)
    expect(node(view, 'Equipo').level).toBe(4)
    const direct = buildOrganizationView(graph, { ...north, superiorId: 'Cima', reports: 'direct' })
    expect(direct).toMatchObject({ employeeCount: 2, otherDivisionIds: ['Cima', 'Enlace'] })
    expect(node(direct, 'Equipo').level).toBe(2)
    expect(graph.rootIds).toEqual(['Cima'])
  })
})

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
      const view = buildOrganizationView(hierarchy(), { kind: 'division', division: divisionFilter, levels: 'corporate' })
      expect(node(view, example.memberIds[0])).toMatchObject({
        ...expected, kind: 'group', quantity: example.memberIds.length,
      })
    },
  )

  it('mantiene los cruces entre divisiones y explicita las diferencias de clasificación', () => {
    const graph = hierarchy()
    const view = buildOrganizationView(graph, operations)
    expect(view.employeeCount).toBe(5)
    expect(view.otherDivisionIds).toEqual([])
    expect(view.nodes.some(n => n.memberIds.includes('00000010'))).toBe(false)
    const finance = buildOrganizationView(graph, { kind: 'division', division: 'Finanzas' })
    expect(finance.outsideBranchIds).toEqual(['00000010'])
    expect(node(finance, '00000010')).toMatchObject({ managerId: '00000004', quantity: 1, level: null })
    expect(finance.incomplete).toBe(true)
  })

  it('incluye varios jefes externos sin contarlos ni cambiar vínculos', () => {
    const view = buildOrganizationView(hierarchy(), area)
    expect(view.rootIds).toEqual(['00000003', '00000004'])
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
    { options: area, count: 2 },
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
    expect(node(view, '00000004')).toMatchObject({ level: 2, corporateLevel: 3 })
    expect(node(view, '00000006')).toMatchObject({ level: 3, corporateLevel: 4, kind: 'person' })
    expect(node(buildOrganizationView(graph, options), '00000006').level).toBe(3)
    expect(node(buildOrganizationView(graph, { ...options, levels: 'corporate' }), '00000006').quantity).toBe(2)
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
