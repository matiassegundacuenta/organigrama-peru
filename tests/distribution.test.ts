import ELK from 'elkjs/lib/elk.bundled'
import { expect, it } from 'vitest'
import { chartDesign, chartSpacing } from '../src/config/chartDesign'
import { layoutOrganization } from '../src/layout/layoutOrganization'
import { buildVisualGraph } from '../src/layout/visualModel'
import type { VisualModel, VisualNode } from '../src/types/visualModel'
import { measure, scenario, scenarios } from './distributionCases'
import { geometry } from './distributionMetrics'
import { coordinators } from './hybridCases'

const elk = new ELK()
const { team, peer, trunk, mainLevels, columnRow, clearance } = chartSpacing
const box = (model: VisualModel, id: string) => model.nodes.find(n => n.memberIds.includes(id))!
const center = (node: VisualNode) => node.x + node.width / 2

function reports(model: VisualModel, id: string) {
  const source = box(model, id)
  return model.edges.filter(e => e.type === 'hierarchical' && e.source === source.id)
    .map(e => model.nodes.find(n => n.id === e.target)!)
}

function checkColumn(model: VisualModel, id: string, items: VisualNode[]) {
  const manager = box(model, id)
  expect(new Set(items.map(n => n.x)).size).toBe(1)
  items.forEach((item, i) => {
    const edge = model.edges.find(e => e.type === 'hierarchical' && e.target === item.id)!
    expect(edge.source).toBe(manager.id)
    expect(edge.points[0]).toEqual({ x: center(manager), y: manager.y + manager.height })
    expect(edge.points.at(-2)).toEqual({ x: item.x - trunk, y: item.y + item.height / 2 })
    expect(edge.points.at(-1)).toEqual({ x: item.x, y: item.y + item.height / 2 })
    if (i) expect(item.y - items[i - 1].y - items[i - 1].height).toBeGreaterThanOrEqual(columnRow)
  })
}

function checkSpacing(model: VisualModel) {
  const metrics = geometry(model)
  expect(metrics.overlaps).toBe(0)
  expect(metrics.crossings).toBe(0)
  expect(metrics.boxGap).toBeGreaterThanOrEqual(columnRow)
  expect(metrics.teamGap).toBeGreaterThanOrEqual(team)
  expect(metrics.clearance).toBeGreaterThanOrEqual(clearance)
  for (const edge of model.edges) {
    edge.points.slice(1).forEach((p, i) => {
      const prev = edge.points[i]
      expect(p.x === prev.x || p.y === prev.y).toBe(true)
      expect(Math.min(p.x, p.y, model.width - p.x, model.height - p.y)).toBeGreaterThanOrEqual(0)
    })
  }
}

it.each(scenarios)('conserva la vista, el orden determinista y las distancias en %s', async pattern => {
  const view = scenario(pattern)
  const graph = buildVisualGraph(view, measure)
  const model = await layoutOrganization(view, elk, measure)
  expect(model).toEqual(await layoutOrganization(scenario(pattern, undefined, true), elk, measure))
  expect(model.nodes.map(n => ({ ...n, x: 0, y: 0 }))).toEqual(graph.nodes)
  expect(model.edges.map(e => ({ ...e, points: [] }))).toEqual(graph.edges)
  expect(model.employeeCount).toBe(view.employeeCount)
  expect(model.nodes.reduce((sum, n) => sum + n.quantity, 0)).toBe(view.employeeCount)
  expect(geometry(model).stacked).toBe(0)
  expect(center(box(model, 'D'))).toBe(model.width / 2)
  checkSpacing(model)
})

it.each(['A', 'integrated'] as const)('alinea seis equipos y el terminal en una sola fila en %s', async pattern => {
  const model = await layoutOrganization(scenario(pattern), elk, measure)
  const row = reports(model, 'A')
  expect(row).toHaveLength(7)
  expect(new Set(row.map(n => n.y)).size).toBe(1)
  expect(center(box(model, 'A'))).toBe((center(row[0]) + center(row[6])) / 2)
  const first = box(model, 'A1-1-1')
  for (let i = 1; i <= 6; i++) {
    const id = 'A' + i
    const children = reports(model, id)
    expect(children[0].y).toBe(first.y)
    expect(children.every(n => n.kind === 'group' && n.quantity === 4)).toBe(true)
    expect(center(children[0])).toBe(center(row[i - 1]))
    checkColumn(model, id, children)
  }
  expect(reports(model, 'A7')).toHaveLength(0)
  if (pattern === 'integrated') {
    expect(model.employeeCount).toBe(141)
    expect(new Set(reports(model, 'D').map(n => n.y)).size).toBe(1)
    expect(box(model, 'B1S-1-1').level).toBe(5)
  }
})

it('combina dos orientaciones en B con espacio adicional entre equipos', async () => {
  const model = await layoutOrganization(scenario('B'), elk, measure)
  const [first, second] = reports(model, 'B')
  expect(first.y).toBe(second.y)
  checkColumn(model, 'B1S', reports(model, 'B1S'))
  const left = reports(model, 'B1')
  expect(new Set(left.map(n => n.x)).size).toBe(2)
  const right = reports(model, 'B2')
  expect(right).toHaveLength(5)
  const xs = [...new Set(right.map(n => n.x))]
  expect(xs.map(x => right.filter(n => n.x === x).length)).toEqual([3, 2])
  const internal = xs[1] - xs[0] - right[0].width
  expect(internal).toBeGreaterThanOrEqual(peer)
  expect(xs[0] - Math.max(...left.map(n => n.x + n.width))).toBeGreaterThan(internal)
})

it.each(['C', 'integrated'] as const)('reserva dos bloques y un tronco para los seis terminales en %s', async pattern => {
  const model = await layoutOrganization(scenario(pattern), elk, measure)
  const [manager, ...leaves] = reports(model, 'C')
  expect(leaves).toHaveLength(6)
  expect(manager.y).toBe(leaves[0].y)
  expect(leaves[0].x - manager.x - manager.width).toBeGreaterThanOrEqual(team)
  checkColumn(model, 'C', leaves)
  checkColumn(model, 'C1', reports(model, 'C1'))
})

it.each(['relative', 'corporate'] as const)('respeta la profundidad visual del superior en niveles %s', async levels => {
  const view = scenario('A', { kind: 'division', division: 'A', superiorId: 'D', levels })
  const model = await layoutOrganization(view, elk, measure)
  expect(box(model, 'D')).toMatchObject({ kind: 'context', quantity: 0 })
  expect(box(model, 'A').y - box(model, 'D').y - box(model, 'D').height).toBe(mainLevels)
  expect(new Set(reports(model, 'A').map(n => n.y)).size).toBe(1)
  const local = await layoutOrganization(scenario('A', { kind: 'division', division: 'A', levels }), elk, measure)
  expect(box(local, 'A').level).toBe(levels === 'corporate' ? 2 : 1)
  expect(box(local, 'A1-1-1').kind).toBe(levels === 'corporate' ? 'group' : 'person')
  expect(new Set(reports(local, 'A').map(n => n.y)).size).toBe(1)
  checkSpacing(local)
})

it('alinea el inicio de equipos con textos largos', async () => {
  const view = scenario('A')
  const manager = view.nodes.find(n => n.memberIds.includes('A2'))!
  manager.fullName = 'Persona ficticia de prueba extensa '.repeat(4).trim()
  manager.position = 'Analista ' + 'TextoLargo'.repeat(6)
  const model = await layoutOrganization(view, elk, measure)
  const tall = box(model, 'A2')
  expect(tall.title.join(' ')).toBe(manager.fullName)
  expect(tall.subtitle.join('').replaceAll(' ', '')).toBe(manager.position.replaceAll(' ', ''))
  expect(tall.height).toBeGreaterThan(box(model, 'A1').height)
  expect(tall.y).toBe(box(model, 'A7').y)
  expect(box(model, 'A1-1-1').y).toBe(box(model, 'A2-1-1').y)
  for (const node of model.nodes) {
    const rows = [...node.title, ...node.subtitle]
    expect(rows.every(text => measure(text) <= node.width - 2 * chartDesign.box.paddingX)).toBe(true)
    expect(node.height).toBeGreaterThanOrEqual(chartDesign.font.line * rows.length)
  }
  checkSpacing(model)
})

it('mantiene en la lista terminal a un jefe exclusivamente funcional, incluso con un título de gerencia', async () => {
  const view = scenario('C')
  const original = await layoutOrganization(view, elk, measure)
  view.nodes.find(n => n.memberIds.includes('C5'))!.position = 'Gerencia'
  view.connections.push({ type: 'functional', line: 'dotted', managerId: 'C5', managerType: 'internal', employeeId: 'C2' })
  const model = await layoutOrganization(view, elk, measure)
  expect(model.nodes.map(n => [n.id, n.x, n.y])).toEqual(original.nodes.map(n => [n.id, n.x, n.y]))
  expect(model.edges.filter(e => e.type === 'functional')).toMatchObject([
    { source: box(model, 'C5').id, target: box(model, 'C2').id },
  ])
  checkColumn(model, 'C', reports(model, 'C').slice(1))
  checkSpacing(model)
})

it('usa el respaldo para una fila extrema sin mezclar terminales y equipos', async () => {
  const model = await layoutOrganization(coordinators(Array(50).fill(2), 2), elk, measure)
  expect(model.employeeCount).toBeGreaterThan(200)
  expect(geometry(model).stacked).toBeGreaterThan(0)
  expect(model.width).toBeLessThan(50 * chartDesign.box.width)
  checkSpacing(model)
})
