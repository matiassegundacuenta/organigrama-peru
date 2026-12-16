import { describe, expect, it } from 'vitest'
import ELK from 'elkjs/lib/elk.bundled'
import { buildHierarchy } from '../src/engine/hierarchy'
import { buildOrganizationView } from '../src/engine/organizationView'
import { mapFields, validateEmployees } from '../src/engine/validation'
import { layoutOrganization } from '../src/layout/layoutOrganization'
import { fields } from '../src/types/employee'
import type { ViewOptions } from '../src/types/organizationView'
import type { VisualModel } from '../src/types/visualModel'
import fixture from './fixtures/FTE_Casos_Prueba.json'

const elk = new ELK()
const measure = (value: string) => value.length * 8
const corporate = { kind: 'corporate' } as const
const area = { kind: 'area', division: 'Finanzas', area: 'Contabilidad' } as const
const division = { kind: 'division', division: 'Operaciones' } as const

function hierarchy(id = 'valid', reverse = false) {
  const data = fixture.cases.find(item => item.id === id)!
  const rows = data.rows.map((values, index) => ({
    row: index + 2, original: mapFields(field => values[fields.indexOf(field)]),
  }))
  const config = fixture.defaultConfiguration
  return buildHierarchy(validateEmployees(reverse ? rows.reverse() : rows, config.approvedRootIds), config)
}

function checkGeometry({ nodes, edges, width, height }: VisualModel) {
  const byId = new Map(nodes.map(node => [node.id, node]))
  expect(byId.size).toBe(nodes.length)
  expect(new Set(edges.map(edge => edge.id)).size).toBe(edges.length)
  for (const node of nodes) {
    expect(node.x >= 0 && node.y >= 0 && node.x + node.width <= width && node.y + node.height <= height).toBe(true)
    for (const other of nodes) {
      if (node === other) continue
      expect(node.x + node.width <= other.x || other.x + other.width <= node.x ||
        node.y + node.height <= other.y || other.y + other.height <= node.y).toBe(true)
    }
  }
  for (const { source, target, points, type } of edges) {
    const from = byId.get(source)!
    const to = byId.get(target)!
    const start = points[0]
    const end = points.at(-1)!
    expect(start.x >= from.x && start.x <= from.x + from.width).toBe(true)
    expect(end.x >= to.x && end.x <= to.x + to.width).toBe(true)
    expect(end.y).toBe(to.y)
    expect([from.y, from.y + from.height]).toContain(start.y)
    if (type === 'hierarchical') {
      expect(start.y).toBe(from.y + from.height)
      expect(end.y).toBeGreaterThan(start.y)
    }
    points.slice(1).forEach((b, i) => {
      const a = points[i]
      expect(a.x === b.x || a.y === b.y).toBe(true)
      expect(b.x >= 0 && b.x <= width && b.y >= 0 && b.y <= height).toBe(true)
      for (const node of nodes) {
        expect(Math.max(a.x, b.x) <= node.x || Math.min(a.x, b.x) >= node.x + node.width ||
          Math.max(a.y, b.y) <= node.y || Math.min(a.y, b.y) >= node.y + node.height).toBe(true)
      }
    })
  }
}

describe('Modelo visual y distribución ELK', () => {
  const options: ViewOptions[] = [corporate, division, area, { ...area, levels: 'corporate' }]
  it('destaca al líder de gerencia por su raíz de vista aunque conserve el nivel corporativo', async () => {
    const view = buildOrganizationView(hierarchy(), division)
    const model = await layoutOrganization(view, elk, measure)
    const leaders = model.nodes.filter(node => node.isLeader)
    expect(leaders).toMatchObject([{ kind: 'person', memberIds: view.rootIds, corporateLevel: 2 }])
    expect(model.nodes.filter(node => node.kind === 'group').every(node => !node.isLeader)).toBe(true)
  })
  it.each(options.flatMap(option => [option, { ...option, reports: 'direct' as const }]))(
    'conserva la vista y su geometría al invertir las filas (caso %#)', async option => {
      const view = buildOrganizationView(hierarchy(), option)
      const original = structuredClone(view)
      const model = await layoutOrganization(view, elk, measure)
      expect(view).toEqual(original)
      expect(model).toEqual(await layoutOrganization(buildOrganizationView(hierarchy('valid', true), option), elk, measure))
      expect(model.employeeCount).toBe(view.employeeCount)
      expect(model.nodes.reduce((n, node) => n + node.quantity, 0)).toBe(view.employeeCount)
      const members = model.nodes.flatMap(node => node.memberIds)
      expect(new Set(members).size).toBe(members.length)
      expect(model.edges.flatMap(e => e.connections)).toEqual(expect.arrayContaining(view.connections))
      checkGeometry(model)
    })

  it('resume los puestos desde el nivel cuatro y consolida conectores sin ocultar miembros', async () => {
    const model = await layoutOrganization(buildOrganizationView(hierarchy(), corporate), elk, measure)
    const group = model.nodes.find(node => node.quantity === 3)!
    expect(group).toMatchObject({ level: 4, title: ['Analista'], subtitle: ['3 personas'] })
    expect(model.edges.filter(edge => edge.target === group.id)).toHaveLength(1)
    expect(model.edges.find(edge => edge.target === group.id)?.connections).toHaveLength(3)
    expect(model.nodes.filter(node => node.level! <= 3).every(node => node.kind === 'person')).toBe(true)
  })

  it('traza relaciones internas y externas después de fijar niveles y cajas jerárquicas', async () => {
    const graph = hierarchy('functional-config')
    const config = fixture.cases.find(item => item.id === 'functional-config')!.configuration!
    const base = await layoutOrganization(buildOrganizationView(graph, corporate), elk, measure)
    const view = buildOrganizationView(graph, corporate, { version: '1', functionalReports: [
      ...config.functionalReports,
      { employeeId: '00000006', internalManagerId: '00000003' },
      { employeeId: '00000002', internalManagerId: '00000003' },
      { employeeId: '00000008', internalManagerId: '00000012' },
    ] })
    const model = await layoutOrganization(view, elk, measure)
    expect(model.employeeCount).toBe(base.employeeCount)
    expect(model.nodes.filter(node => node.kind === 'external')).toMatchObject([{ quantity: 0, level: null }])
    expect(model.edges.filter(edge => edge.type === 'functional')).toHaveLength(4)
    expect(model.nodes.find(node => node.quantity === 3)?.note).toBe('Reporte funcional: 1 de 3')
    for (const node of base.nodes) {
      expect(model.nodes.find(n => n.id === node.id)).toMatchObject({ level: node.level, x: node.x })
    }
    checkGeometry(model)
  })

  it('mantiene las jefaturas funcionales fuera del recuento y libres de solapes en el área', async () => {
    const view = buildOrganizationView(hierarchy(), area, {
      version: '1', functionalReports: [
        { employeeId: '00000005', externalManagerId: 'regional', externalManagerName: 'Regional '.repeat(30) },
        { employeeId: '00000010', internalManagerId: '00000002' },
        { employeeId: '00000012', internalManagerId: '00000003' },
      ],
    })
    const model = await layoutOrganization(view, elk, measure)
    expect(model.employeeCount).toBe(6)
    expect(model.nodes.filter(node => !node.quantity)).toHaveLength(4)
    checkGeometry(model)
  })

  it('aísla los resultados de distribuciones simultáneas y de un cambio de archivo', async () => {
    const first = buildOrganizationView(hierarchy(), corporate)
    const next = buildOrganizationView(hierarchy('updated'), corporate)
    const [before, after] = await Promise.all([first, next].map(view => layoutOrganization(view, elk, measure)))
    const manager = (model: VisualModel) => model.edges.flatMap(edge => edge.connections)
      .find(edge => edge.employeeId === '00000007')?.managerId
    expect(manager(before)).toBe('00000004')
    expect(manager(after)).toBe('00000005')
    expect(after.nodes.flatMap(node => node.memberIds)).not.toContain('00000008')
    checkGeometry(after)
  })

  it.each(['cycle', 'missing-manager', 'duplicate-id', 'ambiguous-manager', 'self-report', 'empty-position'])(
    'mantiene visible el estado incompleto de %s y omite los vínculos circulares', async id => {
      const graph = hierarchy(id)
      const view = buildOrganizationView(graph, corporate)
      const model = await layoutOrganization(view, elk, measure)
      expect(model.incomplete).toBe(true)
      expect(model.employeeCount).toBe(graph.employees.length)
      for (const node of model.nodes.filter(node => node.level === null)) expect(node.note).toContain('Sin nivel')
      const cycle = view.issues.filter(i => i.code === 'E005').map(i => i.id)
      expect(model.edges.flatMap(e => e.connections).some(c => cycle.includes(c.employeeId))).toBe(false)
      checkGeometry(model)
    })

  it('ajusta la altura y conserva palabras muy largas', async () => {
    const view = buildOrganizationView(hierarchy(), corporate)
    const text = 'Coordinación ' + 'ABC'.repeat(70)
    view.nodes[0].position = text
    const model = await layoutOrganization(view, elk, measure)
    const box = model.nodes[0]
    expect(box.subtitle.join('').replaceAll(' ', '')).toBe(text.replaceAll(' ', ''))
    expect(box.subtitle.every(line => measure(line) <= box.width - 24)).toBe(true)
    expect(box.height).toBeGreaterThan(model.nodes[1].height)
    checkGeometry(model)
  })
})
