import type { ELK, ElkNode } from 'elkjs/lib/elk-api'
import { chartDesign, chartScale, chartSpacing } from '../config/chartDesign'
import type { OrganizationView } from '../types/organizationView'
import type { VisualEdge, VisualModel, VisualNode } from '../types/visualModel'
import { buildVisualGraph, type MeasureText } from './visualModel'
import { compactLayout } from './compactLayout'

const { peer, mainLevels, margin, clearance } = chartSpacing

function hierarchyGraph(nodes: VisualNode[], edges: VisualEdge[]): ElkNode {
  const children: ElkNode[] = nodes.map(({ id, width, height }) => ({ id, width, height }))
  const links = edges.map(({ id, source, target }) => ({ id, sources: [source], targets: [target] }))
  const reports = new Set(edges.map(edge => edge.target))
  const roots = nodes.filter(node => !reports.has(node.id))
  const levels = [...new Set(nodes.flatMap(node => node.level === null ? [] : [node.level]))]
    .sort((a, b) => a - b)

  // En áreas con varias entradas, alinear las raíces de distinto nivel sin crear
  // dependencias en el modelo. Estos espaciadores solo existen dentro de ELK.
  for (const root of roots) {
    if (root.level === null) continue
    let target = root.id
    for (let i = levels.indexOf(root.level); i > 0; i--) {
      const id = 'space-' + children.length
      children.push({ id, width: 1, height: 1 })
      links.push({ id: 'link-' + id, sources: [id], targets: [target] })
      target = id
    }
  }
  return {
    id: 'organization', children, edges: links,
    layoutOptions: {
      'elk.algorithm': 'layered', 'elk.direction': 'DOWN', 'elk.edgeRouting': 'ORTHOGONAL',
      'elk.randomSeed': '1', 'elk.layered.mergeEdges': 'true',
      'elk.separateConnectedComponents': 'false',
      'elk.layered.layering.strategy': 'LONGEST_PATH_SOURCE',
      'elk.layered.nodePlacement.bk.fixedAlignment': 'BALANCED',
      'elk.padding': `[top=${margin},left=${margin},bottom=${margin},right=${margin}]`,
      'elk.spacing.nodeNode': String(peer), 'elk.layered.spacing.nodeNodeBetweenLayers': String(mainLevels),
      'elk.layered.spacing.edgeNodeBetweenLayers': String(mainLevels / 2 - clearance),
    },
  }
}

// Solo después de fijar la jerarquía se reservan carriles sobre las filas y
// al costado del árbol. Una relación funcional nunca participa en el ranking.
function routeFunctional(nodes: VisualNode[], edges: VisualEdge[], right: number, rowKeys: Map<string, number>) {
  const byId = new Map(nodes.map(node => [node.id, node]))
  const rows = new Map<number, { top: number; count: number }>()
  for (const node of nodes) {
    const key = rowKeys.get(node.id)!
    const row = rows.get(key) ?? { top: node.y, count: 0 }
    row.top = Math.min(row.top, node.y)
    rows.set(key, row)
  }
  const ordered = [...rows.keys()].sort((a, b) => a - b)
  const lane = (key: number) => {
    const row = rows.get(key)!
    return row.top - clearance - (clearance + chartSpacing.functionalLane) * row.count++
  }
  const functional = edges.filter(edge => edge.type === 'functional')
  const paths = functional.map(edge => {
    const source = byId.get(edge.source)!
    const target = byId.get(edge.target)!
    const from = rowKeys.get(source.id)!
    const to = rowKeys.get(target.id)!
    const adjacent = ordered.indexOf(from) + 1 === ordered.indexOf(to)
    const end = lane(to)
    const start = adjacent || from === to ? end : lane(from)
    return { edge, source, target, adjacent, start, end }
  })

  // Ampliar el espacio solo donde coinciden varios reportes funcionales.
  const offsets = new Map<number, number>()
  let offset = 0
  for (const key of ordered) {
    offset += Math.max(0, rows.get(key)!.count - 1) * (clearance + chartSpacing.functionalLane)
    offsets.set(key, offset)
  }
  const shift = new Map(nodes.map(node => [node.id, offsets.get(rowKeys.get(node.id)!)!]))
  for (const node of nodes) node.y += shift.get(node.id)!
  for (const edge of edges) {
    if (edge.type !== 'hierarchical') continue
    edge.points.forEach((point, i) => {
      point.y += shift.get(i === edge.points.length - 1 ? edge.target : edge.source)!
    })
  }
  for (const { edge, source, target, start, end, adjacent } of paths) {
    const local = adjacent || start === end
    const x1 = source.x + source.width * (local && source.x > target.x ? 0.25 : 0.75)
    const x2 = target.x + target.width * (!local || source.x > target.x ||
      (adjacent && source.x === target.x) ? 0.75 : 0.25)
    const y2 = end + shift.get(target.id)!
    const y1 = adjacent ? y2 : start + shift.get(source.id)!
    edge.points = [{ x: x1, y: source.y + (adjacent ? source.height : 0) }, { x: x1, y: y1 }]
    if (y1 !== y2) {
      right += chartSpacing.trunk
      edge.points.push({ x: right, y: y1 }, { x: right, y: y2 })
    }
    edge.points.push({ x: x2, y: y2 }, { x: x2, y: target.y })
  }
  return right
}

async function layoutWithElk(
  model: ReturnType<typeof buildVisualGraph>, elk: Pick<ELK, 'layout'>,
): Promise<VisualModel> {
  const { nodes, edges } = model
  if (!nodes.length) return { ...model, width: 0, height: 0 }
  const solid = edges.filter(edge => edge.type === 'hierarchical')
  const linked = new Set(solid.flatMap(edge => [edge.source, edge.target]))
  const hierarchy = nodes.filter(node => node.kind !== 'external' &&
    (node.kind !== 'context' || linked.has(node.id)))
  const layout = await elk.layout(hierarchyGraph(hierarchy, solid))
  const positions = new Map(layout.children?.map(node => [node.id, node]))
  const routes = new Map(layout.edges?.map(edge => [edge.id, edge.sections?.[0]]))
  let right = 0
  for (const node of hierarchy) {
    const position = positions.get(node.id)
    if (position?.x === undefined || position.y === undefined) throw new Error('Falta la posición de una caja.')
    node.x = position.x
    node.y = position.y
    right = Math.max(right, node.x + node.width)
  }
  for (const edge of solid) {
    const route = routes.get(edge.id)
    if (!route) throw new Error('Falta la ruta de una conexión.')
    edge.points = [route.startPoint, ...route.bendPoints ?? [], route.endPoint].map(({ x, y }) => ({ x, y }))
  }
  if (edges.length > solid.length) {
    // Alinear por la base para que incluso una jefatura externa con texto muy
    // largo deje libre el espacio entre la primera y la segunda fila.
    // ELK puede alinear cajas de distintas alturas por su base o por su centro.
    // Las cajas de una misma capa comparten un intervalo vertical.
    const rowKeys = new Map<string, number>()
    const ordered = [...hierarchy].sort((a, b) => a.y - b.y)
    const top = ordered[0]
    let row = top.y
    let bottom = top.y + top.height
    for (const node of ordered) {
      if (node.y >= bottom) row = node.y
      bottom = Math.max(bottom, node.y + node.height)
      rowKeys.set(node.id, row)
    }
    for (const node of nodes) {
      if (positions.has(node.id)) continue
      node.x = right + peer
      node.y = top.y + top.height - node.height
      rowKeys.set(node.id, rowKeys.get(top.id)!)
      right = node.x + node.width
    }
    right = routeFunctional(nodes, edges, right, rowKeys)
  }
  let minY = nodes.reduce((min, node) => Math.min(min, node.y - margin), 0)
  for (const edge of edges) for (const point of edge.points) minY = Math.min(minY, point.y - 2)
  let height = 0
  for (const node of nodes) {
    node.y -= minY
    height = Math.max(height, node.y + node.height)
  }
  for (const edge of edges) for (const point of edge.points) point.y -= minY
  return { ...model, width: right + margin, height: height + margin }
}

export function layoutHorizontal(view: OrganizationView, elk: Pick<ELK, 'layout'>, measure: MeasureText) {
  return layoutWithElk(buildVisualGraph(view, measure), elk)
}

export async function layoutOrganization(
  view: OrganizationView, elk: Pick<ELK, 'layout'>, measure: MeasureText,
): Promise<VisualModel> {
  const model = buildVisualGraph(view, measure)
  const solid = model.edges.filter(edge => edge.type === 'hierarchical')
  const managers = new Set(solid.map(edge => edge.source))
  const nested = solid.some(edge => managers.has(edge.target))
  // En un árbol único con varias generaciones no hay desfases de entradas
  // que recuperar de ELK. Evitar calcular dos veces todas sus posiciones.
  if (nested && solid.length === model.nodes.length - 1) {
    return compactLayout({ ...model, width: 0, height: 0 })
  }
  const horizontal = await layoutWithElk(model, elk)
  if (!horizontal.nodes.length || (!nested && chartScale(horizontal.width, horizontal.height) >= chartDesign.minReadableZoom)) {
    return horizontal
  }
  return compactLayout(horizontal)
}
