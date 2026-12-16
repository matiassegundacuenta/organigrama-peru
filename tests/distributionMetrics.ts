import type { VisualModel, VisualNode } from '../src/types/visualModel'

interface Rect { x: number; y: number; width: number; height: number }

function distance(a: Rect, b: Rect) {
  return Math.hypot(Math.max(0, a.x - b.x - b.width, b.x - a.x - a.width),
    Math.max(0, a.y - b.y - b.height, b.y - a.y - a.height))
}

// Distancia mínima entre rectángulos completos de ramas hermanas donde al
// menos una tiene equipo. Incluye el espacio más corto si quedaron apiladas.
export function geometry({ nodes, edges }: VisualModel) {
  const byId = new Map(nodes.map(n => [n.id, n]))
  const children = new Map(nodes.map(n => [n.id, [] as VisualNode[]]))
  for (const edge of edges) {
    if (edge.type === 'hierarchical') children.get(edge.source)!.push(byId.get(edge.target)!)
  }
  const bounds = new Map<string, Rect>()
  function subtree(node: VisualNode): Rect {
    const cached = bounds.get(node.id)
    if (cached) return cached
    const parts = [node, ...children.get(node.id)!.map(subtree)]
    const x = Math.min(...parts.map(p => p.x))
    const y = Math.min(...parts.map(p => p.y))
    const width = Math.max(...parts.map(p => p.x + p.width)) - x
    const height = Math.max(...parts.map(p => p.y + p.height)) - y
    const rect = { x, y, width, height }
    bounds.set(node.id, rect)
    return rect
  }
  let teamGap = Infinity, stacked = 0
  for (const siblings of children.values()) {
    const managers = siblings.filter(n => children.get(n.id)!.length)
    for (const manager of managers) {
      if (managers.some(n => n.y + n.height <= manager.y)) stacked++
      for (const peer of siblings) {
        if (manager !== peer) teamGap = Math.min(teamGap, distance(subtree(manager), subtree(peer)))
      }
    }
  }
  let boxGap = Infinity, overlaps = 0, clearance = Infinity, crossings = 0
  nodes.forEach((a, i) => {
    for (const b of nodes.slice(i + 1)) {
      boxGap = Math.min(boxGap, distance(a, b))
      if (a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height) overlaps++
    }
  })
  for (const edge of edges) {
    let hit = false
    edge.points.slice(1).forEach((b, i) => {
      const a = edge.points[i]
      const line = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y) }
      for (const node of nodes) {
        if (node.id === edge.source || node.id === edge.target) continue
        clearance = Math.min(clearance, distance(line, node))
        if (line.x < node.x + node.width && line.x + line.width > node.x &&
          line.y < node.y + node.height && line.y + line.height > node.y) hit = true
      }
    })
    if (hit) crossings++
  }
  return { boxGap, teamGap, stacked, overlaps, crossings, clearance }
}
