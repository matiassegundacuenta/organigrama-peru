import { expect, it } from 'vitest'
import ELK from 'elkjs/lib/elk.bundled'
import { buildOrganizationView } from '../src/engine/organizationView'
import { normalizeText } from '../src/engine/validation'
import { layoutOrganization } from '../src/layout/layoutOrganization'
import { createPowerPoint } from '../src/exporters/powerPoint'
import { importXlsx } from '../src/services/importXlsx'
import { reviewSheet } from '../src/services/review'
import { id, key, matrix, matrixRows, sector } from './matrixCases'
import { load, name } from './provisionalCases'
import { workbook } from './styledWorkbook'

const rows = matrixRows()
const marks = new Set([id(2, 0), ...matrix.map((_, i) => id(i + 1, 2)).slice(1)])
const numbers = rows.flatMap((e, i) => marks.has(e.id) ? [i + 4] : [])
const sheet = importXlsx(workbook(rows, new RegExp('<c r="([B-H](?:' + numbers.join('|') + '))"', 'g')))
if (sheet.status !== 'processed') throw new Error('Falló el XLSX de control')
const { graph } = reviewSheet(sheet, [id(1)])
const before = structuredClone(graph)
const byId = new Map(graph.employees.map(e => [e.id, e]))
const options = (g: number) => ({ kind: 'division', division: sector(g) }) as const
const view = (g: number) => buildOrganizationView(graph, options(g))
const owns = (g: number) => graph.employees.filter(e => e.original.division === sector(g))
const count = (g: number, index: number) => view(g).connections
  .filter(c => c.managerId === id(g, 2, index) && byId.get(c.employeeId)?.original.division === sector(g)).length

it('integra 857 propios, 29 cruces registrados y 14 señales independientes', () => {
  expect(graph.employees).toHaveLength(857)
  const crossings = graph.issues.filter(i => i.code === 'E009')
  const roots = new Set(matrix.map((_, i) => id(i + 1)))
  expect(crossings).toHaveLength(29)
  expect(crossings.filter(i => roots.has(i.id))).toHaveLength(7)
  expect(crossings.filter(i => !roots.has(i.id))).toHaveLength(22)
  expect(new Set(graph.employees.filter(e => e.regional).map(e => e.id))).toEqual(marks)
  expect(buildOrganizationView(graph, { kind: 'national' })).toMatchObject({
    national: { represented: 14, workforce: 857 }, employeeCount: 13, incomplete: true,
  })
  expect(graph).toEqual(before)
})

it.each(matrix.map((values, i) => ({ g: i + 1, values })))('reconcilia cadena estricta e identidades del sector $g', ({ g, values }) => {
  const own = owns(g)
  const bins = [own.length, 0, 0, 0, 0, 0]
  const exits = [0, 0, 0]
  for (const member of own) {
    let e = member, depth = 1
    while (e.id !== id(g) && depth <= own.length) {
      if (g === 9 && normalizeText(e.original.directManager) === normalizeText(name(key(g)))) {
        depth++
        break
      }
      const parent = e.managerId && byId.get(e.managerId)
      if (!parent || parent.original.division !== sector(g)) {
        exits[depth > 1 ? 1 : parent ? 0 : 2]++
        depth = 0
        break
      }
      e = parent
      depth++
    }
    bins[depth ? Math.min(depth, 4) : 5]++
  }
  expect(bins).toEqual(values)
  expect(exits).toEqual(new Map([[2, [0, 0, 1]], [5, [11, 0, 1]], [6, [7, 5, 0]],
    [7, [2, 2, 0]], [9, [2, 0, 0]]]).get(g) ?? [0, 0, 0])
  const full = view(g)
  const expected = own.map(e => e.id).sort()
  const actual = full.nodes.filter(n => n.quantity).flatMap(n => n.memberIds).sort()
  expect(actual).toEqual(expected)
  expect(full.scopeCount).toBe(full.linkedCount + full.pending.length)
  expect(full.employeeCount).toBe(values[0])
  expect(full.pending).toHaveLength(g === 5 ? 10 : values[5])
  expect(full.incomplete).toBe(values[5] > 0)
  expect(full.directCount).toBe(values[2])
  expect(full.indirectCount).toBe(values[3] + values[4] + (g === 5 ? 2 : 0))
  const direct = buildOrganizationView(graph, { ...options(g), reports: 'direct' })
  expect(direct.incomplete).toBe(full.incomplete)
  expect(direct.pending).toEqual(full.pending)
  expect(direct.employeeCount).toBe(values[1] + values[2])
  expect(graph).toEqual(before)
})

it('conserva los repartos por jefe y las ramas que no coinciden con una lámina', () => {
  for (const [g, expected] of [[3, [6, 2, 0]], [4, [9, 6]], [7, [27, 11]], [8, [10, 15, 7, 0]],
    [9, [9, 6, 36]], [10, [5, 5, 5, 5, 3, 2, 2]], [12, [3, 7, 0]]] as const) {
    expect(expected.map((_, i) => count(g, i))).toEqual(expected)
  }
  expect(byId.get(id(4, 2, 1))?.directReports).toBe(15)
  expect(byId.get(id(7, 2))?.directReports).toBe(30)
  expect(byId.get(id(7, 2, 1))?.directReports).toBe(12)
  expect(view(11).nodes.flatMap(n => n.memberIds)).not.toContain(id(6, 0, 4))
  expect(view(6).connections.filter(e => e.managerId === id(6, 0))).toHaveLength(5)
  expect(view(6).connections.filter(e => e.managerId === id(7, 2))).toHaveLength(2)
  expect(view(7).nodes.filter(n => n.memberIds.includes(id(6, 0)))).toMatchObject([{ quantity: 0 }])
  expect(view(7).pending.filter(e => e.managerId === id(7, 0))).toHaveLength(2)
  expect(view(2).issues.some(i => i.code === 'E002' && i.id === id(2, 0))).toBe(true)
})

it('recupera el puente una vez y solo ubica a la responsable externa con autorización vigente', () => {
  const base = view(5)
  expect(base.linkedCount).toBe(84)
  expect(base.nodes.filter(n => n.memberIds.includes(id(6, 0)))).toMatchObject([{ quantity: 0, level: 3 }])
  const boss = id(4, 2, 1)
  expect(base.pending.filter(e => e.managerId === boss)).toHaveLength(9)
  const config = { version: '1', functionalReports: [], localPlacements: [{
    division: sector(5), employeeId: boss, expectedManagerId: id(4), managerId: id(5, 2),
  }] }
  const approved = buildOrganizationView(graph, options(5), config)
  expect(approved.linkedCount).toBe(93)
  expect(approved.pending.map(e => e.id)).toEqual([id(5, 0, 11)])
  expect(approved.connections.find(e => e.employeeId === boss)?.managerId).toBe(id(5, 2))
  expect(byId.get(boss)?.managerId).toBe(id(4))
  expect(buildOrganizationView(graph, options(4), config)).toEqual(view(4))
})

it('reconcilia 176 hojas por jefe y puesto sin mezclar identidades', async () => {
  const full = view(8)
  const groups = full.nodes.filter(n => n.level === 4)
  expect(groups.reduce((sum, n) => sum + n.quantity, 0)).toBe(176)
  for (const group of groups) {
    expect(group.memberIds).toEqual(owns(8).filter(e => e.managerId === group.managerId &&
      e.original.position === group.position).map(e => e.id))
  }
  const measure = (s: string) => s.length * 8
  const model = await layoutOrganization(full, new ELK(), measure)
  expect(model.edges.flatMap(e => e.connections)).toHaveLength(212)
  expect(createPowerPoint(model, 'Control', measure).presentation).toBeDefined()
})

it('distingue 180 cadenas demostradas con dos responsables externos de dos ausencias injustificadas', async () => {
  const preview = view(9)
  expect(preview.issues.filter(i => i.code === 'E010')).toHaveLength(1)
  expect([2, 3, 4, 5].map(l => preview.nodes.filter(n => n.level === l)
    .reduce((sum, n) => sum + n.quantity, 0))).toEqual([3, 51, 62, 64])
  const invalidRows = rows.filter(r => r.division === sector(9))
  expect(invalidRows).toHaveLength(182)
  const invalid = buildOrganizationView(load(invalidRows).graph, options(9))
  expect(invalid.nodes.some(n => n.kind === 'provisional')).toBe(false)
  expect(invalid.incomplete).toBe(true)
  const measure = (s: string) => s.length * 8
  for (const reports of ['all', 'direct'] as const) {
    const filtered = buildOrganizationView(graph, { ...options(9), reports })
    const model = await layoutOrganization(filtered, new ELK(), measure)
    expect(createPowerPoint(model, 'Control', measure).presentation).toBeUndefined()
  }
})
