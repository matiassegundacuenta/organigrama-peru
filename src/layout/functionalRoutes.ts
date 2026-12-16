import { chartSpacing } from '../config/chartDesign'
import type { Point, VisualEdge, VisualNode } from '../types/visualModel'

export interface Branch {
  node: VisualNode
  parent?: Branch
  left: number
  right: number
}

function ancestors(branch: Branch) {
  const result: Branch[] = []
  for (let current = branch.parent; current; current = current.parent) result.push(current)
  return result
}

// Al subir varios niveles puede repetirse el mismo lateral. Evitar tramos
// de longitud cero y vértices redundantes también en el trazado de PowerPoint.
function simplify(points: Point[]) {
  const result: Point[] = []
  for (const point of points) {
    const last = result.at(-1)
    if (last?.x === point.x && last.y === point.y) continue
    const previous = result.at(-2)
    if (previous && last && ((previous.x === point.x && last.x === point.x) ||
      (previous.y === point.y && last.y === point.y))) result.pop()
    result.push(point)
  }
  return result
}

// Los bordes de cada columna están libres incluso si las cajas de dos
// equipos vecinos tienen alturas diferentes. Subir por esos pasillos hasta
// el primer jefe común evita depender de filas globales.
export function routeFunctional(branches: Map<string, Branch>, edges: VisualEdge[]) {
  const functional = edges.filter(edge => edge.type === 'functional')
  if (!functional.length) return
  const boxes = [...branches.values()].map(branch => branch.node)
  const { clearance, functionalLane, functionalLanes } = chartSpacing
  function clear(a: Point, b: Point) {
    return !boxes.some(node => node.y - clearance < Math.max(a.y, b.y) && node.y + node.height + clearance > Math.min(a.y, b.y) &&
      node.x - clearance < Math.max(a.x, b.x) && node.x + node.width + clearance > Math.min(a.x, b.x))
  }
  functional.forEach((edge, i) => {
    const source = branches.get(edge.source)!
    const target = branches.get(edge.target)!
    const parents = new Set([source, ...ancestors(source)])
    const common = ancestors(target).find(branch => parents.has(branch))
    const gap = clearance + i % functionalLanes * functionalLane
    const channel = common ? common.node.y + common.node.height + gap : chartSpacing.margin - gap
    const rightward = source.node.x < target.node.x
    function path(branch: Branch, right: boolean): Point[] {
      const { node } = branch
      const x = node.x + node.width * (right ? 0.75 : 0.25)
      if (branch === common) return [{ x, y: node.y + node.height }, { x, y: channel }]
      const points = [{ x, y: node.y }, { x, y: node.y - gap }]
      let current = branch
      while (current !== common) {
        const side = right ? current.right + gap : current.left - gap
        const y = current.parent ? current.parent.node.y + current.parent.node.height + gap : channel
        points.push({ x: side, y: points.at(-1)!.y }, { x: side, y })
        if (!current.parent) break
        current = current.parent
      }
      return points
    }
    const from = path(source, rightward)
    const to = path(target, !rightward)
    // Preferir una conexión directa o un único lateral libre antes de
    // remontar ambas ramas (p. ej., entre miembros de la misma columna).
    const a = from[1], b = to[1]
    if (a.y === b.y && clear(a, b)) {
      edge.points = [from[0], a, b, to[0]]
      return
    }
    for (const side of [from[2], to[2]]) {
      if (!side) continue
      const u = { x: side.x, y: a.y }, v = { x: side.x, y: b.y }
      if (clear(a, u) && clear(u, v) && clear(v, b)) {
        edge.points = simplify([from[0], a, u, v, b, to[0]])
        return
      }
    }
    edge.points = simplify([...from, ...to.reverse()])
  })
}
