import { describe, expect, it } from 'vitest'
import ELK from 'elkjs/lib/elk.bundled'
import { buildHierarchy } from '../src/engine/hierarchy'
import { buildOrganizationView } from '../src/engine/organizationView'
import { mapFields, validateEmployees } from '../src/engine/validation'
import { layoutHorizontal, layoutOrganization } from '../src/layout/layoutOrganization'
import { buildVisualGraph } from '../src/layout/visualModel'
import { coordinators, direct, teams } from './hybridCases'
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
    expect(nodes.find(other => node !== other && node.x + node.width > other.x && other.x + other.width > node.x &&
      node.y + node.height > other.y && other.y + other.height > node.y)).toBeUndefined()
  }
  for (const { source, target, points, type } of edges) {
    const from = byId.get(source)!
    const to = byId.get(target)!
    const start = points[0]
    const end = points.at(-1)!
    expect(start.x >= from.x && start.x <= from.x + from.width).toBe(true)
    expect(end.x >= to.x && end.x <= to.x + to.width).toBe(true)
    if (end.y !== to.y) {
      expect(type).toBe('hierarchical')
      expect(end).toEqual({ x: to.x, y: to.y + to.height / 2 })
      expect(points.at(-2)!.x).toBeLessThan(to.x)
      expect(points.at(-2)!.y).toBe(end.y)
    }
    expect([from.y, from.y + from.height]).toContain(start.y)
    if (type === 'hierarchical') {
      expect(start.y).toBe(from.y + from.height)
      expect(end.y).toBeGreaterThan(start.y)
    }
    points.slice(1).forEach((b, i) => {
      const a = points[i]
      expect(a.x === b.x || a.y === b.y).toBe(true)
      expect(b.x >= 0 && b.x <= width && b.y >= 0 && b.y <= height).toBe(true)
      expect(nodes.find(node => Math.max(a.x, b.x) > node.x && Math.min(a.x, b.x) < node.x + node.width &&
        Math.max(a.y, b.y) > node.y && Math.min(a.y, b.y) < node.y + node.height)).toBeUndefined()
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

describe('Distribución híbrida', () => {
  it('conserva la geometría de ELK en una vista pequeña', async () => {
    const view = direct(3)
    const model = await layoutOrganization(view, elk, measure)
    expect(model).toEqual(await layoutHorizontal(view, elk, measure))
    checkGeometry(model)
  })

  it.each(['base', 'context', 'local'] as const)('separa siete equipos con y sin superior (%s)', async variant => {
    const view = coordinators(teams, variant === 'local' ? 1 : 2, variant)
    const model = await layoutOrganization(view, elk, measure)
    expect(model.incomplete).toBe(false)
    checkGeometry(model)
    const byMember = (id: string) => model.nodes.find(node => node.memberIds.includes(id))!
    const managers = teams.map((_, i) => byMember('C' + i))
    expect(new Set(managers.map(node => node.y)).size).toBe(1)
    expect(new Set(managers.map(node => node.x)).size).toBe(7)
    const leader = byMember('S')
    expect(leader.x + leader.width / 2).toBe(model.width / 2)
    if (variant !== 'local') {
      expect(byMember('D').x).toBe(leader.x)
      expect(byMember('D').y).toBeLessThan(leader.y)
      expect(byMember('D').quantity).toBe(variant === 'context' ? 0 : 1)
    }
    managers.forEach((manager, i) => {
      const group = model.edges.filter(edge => edge.source === manager.id)
      expect(group).toHaveLength(teams[i])
      expect(new Set(group.map(edge => edge.points.at(-2)!.x)).size).toBe(1)
      for (const edge of group) {
        const box = model.nodes.find(node => node.id === edge.target)!
        expect(box.memberIds.every(id => id.startsWith(i + '-'))).toBe(true)
        expect(box.y).toBeGreaterThan(manager.y + manager.height)
        expect(Math.abs(box.x - manager.x)).toBeLessThan(20)
        expect(edge.points.at(-1)).toEqual({ x: box.x, y: box.y + box.height / 2 })
        expect(box.level).toBe(variant === 'local' ? 3 : 4)
        expect(box.kind).toBe(variant === 'local' ? 'person' : 'group')
      }
    })
  })

  it('equilibra cientos de reportes entre varias columnas', async () => {
    const model = await layoutOrganization(direct(253), elk, measure)
    checkGeometry(model)
    const counts = new Map<number, number>()
    for (const node of model.nodes.filter(node => !node.isLeader)) {
      counts.set(node.x, (counts.get(node.x) ?? 0) + 1)
      expect(node.level).toBe(2)
    }
    expect(counts.size).toBeGreaterThan(2)
    expect(counts.size).toBeLessThan(100)
    expect(Math.max(...counts.values()) - Math.min(...counts.values())).toBeLessThanOrEqual(1)
  })

  it.each(['mixed', 'incomplete'] as const)('conserva ramas, niveles y relaciones sin depender del orden (%s)', async variant => {
    const view = coordinators(teams, 3, variant)
    const original = structuredClone(view)
    const model = await layoutOrganization(view, elk, measure)
    expect(view).toEqual(original)
    expect(model).toEqual(await layoutOrganization(coordinators(teams, 3, variant, true), elk, measure))
    const graph = buildVisualGraph(view, measure)
    expect(model.nodes.map(node => ({ ...node, x: 0, y: 0 }))).toEqual(graph.nodes)
    expect(model.edges.map(edge => ({ ...edge, points: [] }))).toEqual(graph.edges)
    expect(model.employeeCount).toBe(view.employeeCount)
    expect(model.incomplete).toBe(variant === 'incomplete')
    if (variant === 'mixed') {
      expect(model.edges.filter(edge => edge.type === 'functional')).toHaveLength(5)
      expect(view.otherDivisionIds).toContain('A')
      expect(model.nodes.some(node => node.level === 6)).toBe(true)
      expect(model.nodes.some(node => node.title.length > 3)).toBe(true)
    }
    checkGeometry(model)
  })
})
