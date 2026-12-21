import type { Chain, Component } from '../../types/fteValidation'
import { type Context, type Draft, keyFor, ordered } from './context'

/** Proyección por número de fila de los enlaces efectivos de V2, incluida la evidencia del ciclo. */
export function inspectStructure(ctx: Context) {
  const parents = new Map<number, number>()
  const children = new Map<number, number[]>()
  const components: Component[] = []
  const roots = new Set(ctx.report.graph.rootIds.map(id => ctx.byId.get(id)!))
  const terminals = new Map<number, Draft>()
  for (const d of ctx.drafts.values()) {
    for (const row of d.propagate) terminals.set(row, d)
  }
  for (const e of ctx.report.graph.employees) {
    if (e.managerId === null) continue
    const row = ctx.byId.get(e.id)!
    const parent = ctx.byId.get(e.managerId)!
    parents.set(row, parent)
    const reports = children.get(parent) ?? []
    reports.push(row)
    children.set(parent, reports)
  }
  const visited = new Set<number>()
  const componentFor = new Map<number, Component>()
  function component(start: number, end: Component['end'], cycle?: number[]) {
    const rows = [start]
    const item = { rows, end, terminal: start, cycle }
    visited.add(start)
    for (const row of rows) {
      componentFor.set(row, item)
      for (const child of children.get(row) ?? []) {
        if (!visited.has(child)) {
          visited.add(child)
          rows.push(child)
        }
      }
    }
    components.push(item)
  }
  for (const row of ctx.byId.values()) {
    if (!parents.has(row)) component(row, roots.has(row) ? 'root' : 'unresolved')
  }
  // E005 ya distingue a los miembros del ciclo de sus descendientes bloqueados.
  for (const e of ctx.report.graph.employees) {
    const start = ctx.byId.get(e.id)!
    if (visited.has(start) || e.indirectReports !== null) continue
    const cycle = [start]
    let next = parents.get(start)!
    while (next !== start) {
      cycle.push(next)
      next = parents.get(next)!
    }
    const d = ctx.draft(keyFor('cycle', start))
    d.add('V15', 'red', 'relationship', 'Las jefaturas forman un recorrido circular entre varias personas.',
      'Revise las jefaturas del recorrido y confirme qué vínculo se debe corregir.',
      cycle.map(row => ctx.evidence(row, 'directManager', 'E005')))
    for (const row of cycle) {
      ctx.request(d, 'directManager', 'Verificar el enlace del ciclo.', row, true)
      ctx.affect(d, row, 'red', true)
      d.breaks.set(row, ctx.sheet.trace.rows.get(row)!.cells.directManager)
    }
    const closed = [...cycle, start]
    d.paths = [{ rows: closed, end: 'cycle' }]
    component(start, 'cycle', closed)
    terminals.set(start, d)
  }

  for (const item of components) {
    const row = item.terminal
    const cell = ctx.sheet.trace.rows.get(row)!.cells.directManager
    if (item.end === 'root') {
      const d = ctx.drafts.get(keyFor('self', row)) ?? ctx.drafts.get(keyFor('override', row)) ??
        ctx.draft(keyFor('root', row))
      d.add('V17', 'blue', 'confirmation', 'Esta rama termina en una raíz aprobada.',
        'Conserve su independencia mientras siga vigente la aprobación.', [ctx.evidence(row, 'directManager')])
      ctx.affect(d, row, 'blue')
      continue
    }
    const d = terminals.get(row) ?? ctx.draft(keyFor('boundary', row))
    if (item.end === 'unresolved') {
      d.breaks.set(row, cell)
      if (!terminals.has(row)) ctx.affect(d, row, 'yellow', true)
    }
    const ref = ctx.evidence(row, 'directManager', 'E002')
    d.add('V17', 'yellow', 'confirmation', 'Esta rama no alcanza una raíz aprobada.',
      'Revise el extremo indicado sin unir la rama a otra autoridad por suposición.', [ref])
  }
  for (const d of ctx.drafts.values()) {
    if (!d.propagate.size) continue
    const seen = new Set(d.propagate)
    for (const current of seen) {
      for (const child of children.get(current) ?? []) {
        if (seen.has(child)) continue
        seen.add(child)
        if (d.direct.has(child)) continue
        d.indirect.add(child)
        d.related.add(child)
        ctx.mark(child, d.severity)
      }
    }
    if (d.indirect.size) {
      d.add('V16', d.severity, 'relationship', 'Hay subordinados cuya cadena se interrumpe en una jefatura superior.',
        'Corrija el origen de la interrupción. No cambie los enlaces válidos de los subordinados.',
        ordered(d.propagate).map(row => ctx.evidence(row, 'directManager')))
    }
  }

  function pathFor(start: number): Chain {
    const component = componentFor.get(start)
    if (!component) return { rows: [], end: 'not-evaluated' }
    const rows = [start]
    const seen = new Set(rows)
    let current = start
    let lastLink: [number, number] | undefined
    while (parents.has(current)) {
      const parent = parents.get(current)!
      if (ctx.report.indexes.relationsByRow.get(current)?.effective.kind === 'linked') lastLink = [current, parent]
      rows.push(parent)
      current = parent
      if (seen.has(current)) break
      seen.add(current)
    }
    return { rows, end: component.end, lastLink, breakCell: component.end === 'root'
      ? undefined : ctx.sheet.trace.rows.get(current)!.cells.directManager }
  }
  return { components, pathFor }
}
