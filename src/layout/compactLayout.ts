import { chartScale, chartSpacing, contentHeight, contentWidth } from '../config/chartDesign'
import type { VisualModel, VisualNode } from '../types/visualModel'
import { routeFunctional, type Branch } from './functionalRoutes'

const { margin, trunk, columnRow, peer, team, reports, mainLevels } = chartSpacing

// Costes relativos a la escala. Se da más peso al orden de lectura que
// al desempate por superficie libre o longitud de los trazados.
const weights = {
  splitMixedList: 0.55, splitShortList: 0.18, foldPair: 0.08, excessHeight: 0.04,
  foldMainTeams: 0.55, foldOtherTeams: 0.35, foldedFraction: 0.1,
  empty: 0.015, routing: 0.01, imbalance: 0.03,
}
const fallbackScale = 0.4

interface Plan {
  node: VisualNode
  width: number
  height: number
  columns: Column[]
  generationGap: number
  penalty: number
}

interface Column {
  items: Plan[]
  width: number
  height: number
  manager: boolean
  align: number
  gap: number
}

function separation(a: Column, b: Column) {
  return a.manager || b.manager ? team : peer
}

function rowWidth(columns: Column[]) {
  return columns.reduce((sum, c, i) => sum + c.width + (i ? separation(columns[i - 1], c) : 0), 0)
}

// La calle lateral cabe en el margen o la separación anterior. En el
// respaldo con equipos apilados se reserva otra para sus ramales internos.
function column(items: Plan[], align = 0): Column {
  const manager = items[0].columns.length > 0
  const gap = manager ? team : columnRow
  return {
    items, manager, align, gap,
    width: Math.max(...items.map(item => item.width)) + (manager && items.length > 1 ? trunk : 0),
    height: items.reduce((sum, item) => sum + item.height + gap, align - gap),
  }
}

// Cortes contiguos en el orden estable de la vista. Recalcular el objetivo
// con el espacio restante evita dejar una última columna casi vacía.
function balance(items: Plan[], count: number) {
  const columns: Column[] = []
  const rowGap = items[0].columns.length ? team : columnRow
  let remaining = items.reduce((sum, item) => sum + item.height + rowGap, 0)
  let start = 0
  for (let left = count; left > 1; left--) {
    const target = remaining / left
    let end = start + 1
    let used = items[start].height + rowGap
    while (end <= items.length - left) {
      const next = items[end].height + rowGap
      if (used + next / 2 > target) break
      used += next
      end++
    }
    columns.push(column(items.slice(start, end)))
    remaining -= used
    start = end
  }
  columns.push(column(items.slice(start)))
  return columns
}

const limit = 64

// Mantener los extremos de la frontera y repartir las muestras intermedias.
function samples<T>(values: T[]) {
  if (values.length <= limit) return values
  return Array.from({ length: limit }, (_, i) => values[Math.round(i * (values.length - 1) / (limit - 1))])
}

function columnCounts(size: number) {
  if (size <= limit) return Array.from({ length: size - 1 }, (_, i) => i + 1)
  // Para equipos grandes probar tanto pocas columnas como pocas filas.
  const counts = new Set<number>()
  for (let i = 1; i <= limit / 2; i++) {
    counts.add(i)
    counts.add(Math.ceil(size / (i + 1)))
  }
  return [...counts].sort((a, b) => a - b)
}

function* arrangements(items: Plan[], depth: number) {
  const managers = items.filter(item => item.columns.length)
  const leaves = items.filter(item => !item.columns.length)
  const tallest = Math.max(0, ...managers.map(item => item.node.height))
  const row = managers.map(item => column([item], tallest - item.node.height))
  const leafRow = leaves.map(item => column([item]))
  const stackHeight = leaves.length ? column(leaves).height : 0
  const mixed = managers.length > 0 && leaves.length > 2
  // Mantener una lista manejable junto a sus pares con equipo. Si rebasa
  // el alto útil, se libera la preferencia para poder partirla en columnas.
  let splitCost = 0
  if (stackHeight <= contentHeight) {
    if (mixed) splitCost = weights.splitMixedList
    else if (depth >= 3 && leaves.length <= 4) splitCost = weights.splitShortList
  }
  yield { columns: [...row, ...leafRow], cost: leaves.length > 1 ? splitCost : 0 }
  if (leaves.length > 1) {
    for (const count of columnCounts(leaves.length)) {
      const columns = balance(leaves, count)
      const excess = Math.max(...columns.map(c => c.height)) / contentHeight - 1
      const fold = leaves.length <= 2 && depth < 3 ? weights.foldPair : 0
      const cost = (count > 1 ? splitCost : fold) + Math.max(0, excess) * weights.excessHeight
      yield { columns: [...row, ...columns], cost }
    }
  }
  // Respaldo para filas que por sí solas exigen una escala muy pequeña.
  // Nunca colocar hojas y responsables en la misma columna.
  if (managers.length > 1 && rowWidth(row) * fallbackScale > contentWidth) {
    const terminals = leaves.length ? balance(leaves, Math.min(leaves.length, Math.ceil(stackHeight / contentHeight))) : []
    for (const count of columnCounts(managers.length)) {
      const folded = balance(managers, count)
      const cost = (depth <= 2 ? weights.foldMainTeams : weights.foldOtherTeams) +
        weights.foldedFraction * (1 - count / managers.length)
      yield { columns: [...folded, ...terminals], cost }
    }
  }
}

// El ancho ponderado retiene también alternativas más anchas si preservan
// la fila de responsables. No se enumeran productos cartesianos de planes.
function weightedWidth(plan: Plan) {
  return plan.width * (1 + plan.penalty)
}

function* combinations(children: Plan[][], offsets?: number[]) {
  // El plan de altura mínima ya se usa por defecto. Probar solo cambios.
  const changes = children.flatMap((plans, i) => plans.slice(1).map(plan => plan.height + (offsets?.[i] ?? 0)))
  const heights = [0, ...new Set(changes)].sort((a, b) => a - b)
  for (const height of samples(heights)) {
    yield children.map((plans, i) => plans.findLast(plan => plan.height + (offsets?.[i] ?? 0) <= height) ?? plans[0])
  }
}

function plansFor(node: VisualNode, children: Plan[][], depth: number): Plan[] {
  const generationGap = depth <= 2 ? mainLevels : reports
  if (!children.length) return [{ node, width: node.width, height: node.height, columns: [], generationGap, penalty: 0 }]
  const byHeight = new Map<number, Plan>()
  for (const items of combinations(children)) {
    const inherited = Math.max(...items.map(item => item.penalty))
    for (const { columns, cost } of arrangements(items, depth)) {
      const width = Math.max(node.width, rowWidth(columns))
      const tallest = Math.max(...columns.map(c => c.height))
      const height = node.height + generationGap + tallest
      // Desempate por superficie vacía, longitud de la barra y ramales.
      const used = columns.reduce((sum, c) => sum + c.width * c.height, 0)
      const empty = 1 - used / (width * tallest)
      const routing = (width - node.width + columns.length * trunk) / (width + tallest)
      const penalty = Math.max(inherited, cost) + weights.empty * empty + weights.routing * routing
      const plan = { node, width, height, columns, penalty, generationGap }
      const current = byHeight.get(height)
      if (!current || weightedWidth(plan) < weightedWidth(current)) byHeight.set(height, plan)
    }
  }
  // Conservar la frontera de altura y ancho ponderado de esta rama.
  const candidates = [...byHeight.values()].sort((a, b) => a.height - b.height)
  let width = Infinity
  return samples(candidates.filter(plan => {
    if (weightedWidth(plan) >= width) return false
    width = weightedWidth(plan)
    return true
  }))
}

export function compactLayout(model: VisualModel): VisualModel {
  const nodes = model.nodes.map(node => ({ ...node }))
  const edges = model.edges.map(edge => ({ ...edge }))
  const incoming = new Map(edges.filter(e => e.type === 'hierarchical').map(e => [e.target, e]))
  const children = new Map(nodes.map(node => [node.id, [] as VisualNode[]]))
  const roots: VisualNode[] = []
  for (const node of nodes) {
    const edge = incoming.get(node.id)
    if (edge) children.get(edge.source)!.push(node)
    else roots.push(node)
  }
  // Una raíz de área puede entrar en un nivel corporativo más bajo.
  // Mantener el desfase que ELK asignó a las raíces de distinta profundidad.
  const top = Math.min(...roots.map(node => node.y))
  const offsets = roots.map(node => node.y - top)
  // Profundidad de la vista, incluido el contexto, independiente de level.
  function measure(node: VisualNode, depth: number): Plan[] {
    return plansFor(node, children.get(node.id)!.map(child => measure(child, depth + 1)), depth)
  }
  let best: Column[] | undefined
  let bestScore = 0
  let height = 0
  for (const plans of combinations(roots.map(root => measure(root, 1)), offsets)) {
    const columns = plans.map(plan => column([plan]))
    const h = Math.max(...columns.map((c, i) => c.height + offsets[i])) + 2 * margin
    const w = rowWidth(columns) + 2 * margin
    const ratio = (w / contentWidth) / (h / contentHeight)
    const imbalance = 1 - Math.min(ratio, 1 / ratio)
    const score = chartScale(w, h) / (1 + Math.max(...plans.map(p => p.penalty)) + weights.imbalance * imbalance)
    if (score > bestScore) {
      bestScore = score
      best = columns
      height = h
    }
  }
  if (!best) return model

  const branches = new Map<string, Branch>()
  function place(columns: Column[], left: number, top: number, bus: number, parent?: Branch) {
    for (const [i, col] of columns.entries()) {
      if (i) left += separation(columns[i - 1], col)
      let y = top + (parent ? 0 : offsets[i])
      const stacked = col.items.length > 1
      const start = left + (stacked && col.manager ? trunk : 0)
      const right = left + col.width
      const center = (start + right) / 2
      for (const plan of col.items) {
        const { node } = plan
        node.x = center - node.width / 2
        node.y = y
        const branch = { node, parent, left: start, right }
        branches.set(node.id, branch)
        if (parent) {
          const source = parent.node
          const x = source.x + source.width / 2
          const points = [{ x, y: source.y + source.height }]
          if (stacked) {
            const mid = y + node.height / 2
            const side = left - trunk
            if (side !== x) points.push({ x, y: bus }, { x: side, y: bus })
            points.push({ x: side, y: mid }, { x: node.x, y: mid })
          } else {
            if (x !== center) points.push({ x, y: bus }, { x: center, y: bus })
            points.push({ x: center, y })
          }
          incoming.get(node.id)!.points = points
        }
        if (plan.columns.length) {
          const next = y + node.height + col.align + plan.generationGap
          place(plan.columns, center - plan.width / 2, next, next - plan.generationGap / 2, branch)
        }
        y += plan.height + col.gap
      }
      left = right
    }
  }
  place(best, margin, margin, 0)
  routeFunctional(branches, edges)
  return { ...model, nodes, edges, width: rowWidth(best) + 2 * margin, height }
}
