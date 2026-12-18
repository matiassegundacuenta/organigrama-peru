import { chartDesign, chartSpacing, contentWidth } from '../config/chartDesign'
import type { OrganizationView, ViewNode } from '../types/organizationView'
import type { VisualEdge, VisualNode } from '../types/visualModel'

export type MeasureText = (text: string, bold: boolean) => number
const { width, paddingX, paddingY } = chartDesign.box
const { line } = chartDesign.font

// El salto de línea forma parte del modelo y se conserva en cada representación.
function wrap(value: string, bold: boolean, measure: MeasureText) {
  const lines: string[] = []
  const fits = (text: string) => measure(text, bold) <= width - 2 * paddingX
  let line = ''
  for (const word of value.trim().split(/\s+/u)) {
    if (line && fits(line + ' ' + word)) {
      line += ' ' + word
      continue
    }
    if (line) lines.push(line)
    if (fits(word)) {
      line = word
      continue
    }
    line = ''
    for (const char of word) {
      if (line && !fits(line + char)) {
        lines.push(line)
        line = ''
      }
      line += char
    }
  }
  if (line) lines.push(line)
  return lines
}

function box(node: ViewNode, id: string, measure: MeasureText, functional: Set<string>, roots: Set<string>): VisualNode {
  const { memberIds, quantity, level, corporateLevel, status, fullName } = node
  const kind = node.kind === 'provisional' ? 'person' : node.kind
  const description = node.kind === 'provisional' ? node.role : node.position
  const summary = kind === 'group' || (kind === 'context' && (level ?? 0) >= 4)
  const title = wrap(summary ? description : fullName ?? '', true, measure)
  const count = quantity > 1 ? quantity + ' personas' : '1 persona'
  const subtitle = wrap(summary ? (kind === 'context' ? '' : count) : description, false, measure)
  const reports = memberIds.filter(id => functional.has(id)).length
  const note = [
    kind === 'context' && 'Contexto',
    node.kind === 'provisional' ? 'Provisional' : node.regional && 'Regional',
    status === 'blocked' ? 'Bloqueado' : status === 'pending' && 'Pendiente',
    level === null && corporateLevel === null && kind !== 'context' && 'Sin nivel',
    reports > 0 && quantity > 1 && `Reporte funcional: ${reports} de ${quantity}`,
  ].filter(Boolean).join(' · ')
  const notes = [note, node.originDivision && 'División: ' + node.originDivision]
    .flatMap(value => value ? wrap(value, false, (text) => measure(text, false) * chartDesign.font.note / chartDesign.font.regular) : [])
  return {
    id, regional: node.kind !== 'provisional' && node.regional,
    kind, memberIds: [...memberIds], quantity,
    isLeader: node.kind === 'provisional' || (kind === 'person' && memberIds.some(id => roots.has(id))),
    level, corporateLevel, status, title, subtitle, note: notes.join('\n'), width,
    height: 2 * paddingY + (title.length + subtitle.length + notes.length) * line, x: 0, y: 0,
  }
}

// Si las hojas en fila ya desbordan el ancho legible, recuperar solo
// espacio interior sobrante. Todas las cajas conservan el mismo ancho,
// los saltos originales y la altura completa de cada línea.
function fitBoxes(nodes: VisualNode[], edges: VisualEdge[], measure: MeasureText) {
  const managers = new Set(edges.filter(e => e.type === 'hierarchical').map(e => e.source))
  const leaves = nodes.filter(n => n.quantity && !managers.has(n.id)).length
  const { peer, minBoxWidth, textReserve, densePaddingY } = chartSpacing
  if ((leaves * width + (leaves - 1) * peer) * chartDesign.minReadableZoom <= contentWidth) return
  const { regular, note } = chartDesign.font
  let widest = 0
  for (const node of nodes) {
    for (const text of node.title) widest = Math.max(widest, measure(text, true))
    for (const text of node.subtitle) widest = Math.max(widest, measure(text, false))
    for (const text of node.note.split('\n')) widest = Math.max(widest, measure(text, false) * note / regular)
  }
  const required = 2 * Math.ceil((widest + textReserve) / 2) + 2 * paddingX
  for (const node of nodes) {
    node.width = Math.min(width, Math.max(minBoxWidth, required))
    node.height -= 2 * (paddingY - densePaddingY)
  }
}

export function buildVisualGraph(view: OrganizationView, measure: MeasureText) {
  const functional = new Set(view.connections.filter(edge => edge.type === 'functional').map(edge => edge.employeeId))
  const roots = new Set(view.rootIds)
  const byMember = new Map<string, string>()
  const nodes = view.nodes.map((node, index) => {
    const key = node.kind === 'provisional' ? 'temporary-' + index : node.visualKey
    const visual = box(node, key, measure, functional, roots)
    if (node.kind === 'provisional') byMember.set(node.id, visual.id)
    for (const id of node.memberIds) byMember.set(id, visual.id)
    return visual
  })
  for (const manager of view.externalManagers) {
    const id = 'external-' + nodes.length
    const title = wrap(manager.name, true, measure)
    nodes.push({
      id, kind: 'external', isLeader: false, memberIds: [], quantity: 0, level: null, corporateLevel: null,
      status: 'valid', title, subtitle: ['Contexto externo'], note: '',
      width, height: 2 * paddingY + (title.length + 1) * line, x: 0, y: 0,
    })
    byMember.set(manager.id, id)
  }

  const cycle = new Set(view.issues.filter(issue => issue.code === 'E005').map(issue => issue.id))
  const edges = new Map<string, VisualEdge>()
  for (const connection of view.connections) {
    const { type, managerId, employeeId } = connection
    // Los miembros del ciclo se muestran bloqueados, sin elegir un superior ficticio.
    if (type === 'hierarchical' && cycle.has(employeeId)) continue
    const source = byMember.get(managerId)
    const target = byMember.get(employeeId)
    if (!source || !target) throw new Error('Conexión sin caja de origen o destino.')
    const id = JSON.stringify([type, source, target])
    const edge = edges.get(id)
    if (edge) edge.connections.push(connection)
    else edges.set(id, { id, type, source, target, connections: [connection], points: [] })
  }
  const links = [...edges.values()]
  fitBoxes(nodes, links, measure)
  const legend = [
    'Continua = jerarquía',
    functional.size && 'Punteada = función',
    nodes.some(n => n.kind === 'context' || n.kind === 'external') && 'Gris = contexto sin FTE',
    nodes.some(n => n.regional) && 'Amarillo = regional',
  ].filter(Boolean).join(' · ')
  const count = view.employeeCount
  const summary = view.national ? `${count} directivos visibles · Plantilla nacional: ${view.national.workforce}` :
    `${count} ${count === 1 ? 'colaborador' : 'colaboradores'} · Estructura ${view.incomplete ? 'incompleta' : 'completa'}`
  return { nodes, edges: links, employeeCount: count, incomplete: view.incomplete, footer: summary + ' · ' + legend }
}
