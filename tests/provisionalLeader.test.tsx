import ELK from 'elkjs/lib/elk.bundled'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ChartCanvas } from '../src/components/ChartCanvas'
import OrganizationChart, { PowerPointButton } from '../src/components/OrganizationChart'
import { buildOrganizationView, divisionSuperiors } from '../src/engine/organizationView'
import { createPowerPoint } from '../src/exporters/powerPoint'
import { layoutOrganization } from '../src/layout/layoutOrganization'
import type { OrganizationView } from '../src/types/organizationView'
import { division, employee, leaderName, load, name, team } from './provisionalCases'

const measure = (text: string) => text.length * 8
const layout = (view: OrganizationView) => layoutOrganization(view, new ELK(), measure)
const registered = employee('L', '', { fullName: leaderName, position: 'Dirección de prueba' })
const elsewhere = 'Otro sector'

function withoutProvisional(view: OrganizationView) {
  expect(view.nodes.some(n => n.kind === 'provisional')).toBe(false)
  expect(view.issues.some(i => i.code === 'E010')).toBe(false)
}

function blocked(view: OrganizationView) {
  withoutProvisional(view)
  expect(view.incomplete).toBe(true)
}

describe('Gerencia con responsable declarado en D', () => {
  it.each([
    { scenario: 'A', direct: 13, indirect: 12, total: 25 },
    { scenario: 'B', direct: 3, indirect: 0, total: 3 },
  ])('$scenario · recupera $total FTE antes de filtrar y habilita la exportación', async ({ direct, indirect, total }) => {
    const report = load(team(direct, indirect))
    const before = structuredClone(report.graph)
    const view = buildOrganizationView(report.graph, division)
    expect(view).toMatchObject({
      employeeCount: total, incomplete: false, outsideBranchIds: [], affectedIds: [],
      unresolvedLeaderNames: [], missingCorporateLevels: false, generalIssueCount: direct,
    })
    expect(view.rootIds).toHaveLength(1)
    const [id] = view.rootIds
    expect(view.nodes.filter(n => n.kind === 'provisional')).toEqual([{
      kind: 'provisional', id, level: 1, corporateLevel: null, fullName: leaderName,
      quantity: 0, memberIds: [], managerId: null, position: null, role: 'Jefe de división', status: 'valid',
    }])
    expect(view.nodes).toHaveLength(total + 1)
    expect(view.nodes.filter(n => n.level === 2 && n.managerId === id)).toHaveLength(direct)
    expect(view.nodes.filter(n => n.level === 3)).toHaveLength(indirect)
    expect(view.nodes.every(n => n.corporateLevel === null && n.status === 'valid')).toBe(true)
    expect(view.nodes.reduce((sum, n) => sum + n.quantity, 0)).toBe(total)
    expect(view.nodes.flatMap(n => n.memberIds)).toEqual(report.graph.employees.map(e => e.id))
    expect(view.connections).toEqual(report.graph.employees.map(e => ({
      type: 'hierarchical', line: 'solid', managerId: e.managerId ?? id, employeeId: e.id,
    })))
    expect(view.issues).toMatchObject([{ code: 'E010', id, status: 'notice', severity: 'warning' }])
    const model = await layout(view)
    expect(createPowerPoint(model, division.division, measure).presentation).toBeDefined()
    expect(renderToStaticMarkup(<PowerPointButton layout={{ model, measure }} title={division.division} />))
      .not.toContain('disabled')
    expect(report.graph).toEqual(before)
    expect(report).toMatchObject({ employees: total, complete: false })
    expect(report.findings.filter(f => f.issue.code === 'E002')).toHaveLength(direct)
    expect(report.graph.employees.every(e => e.status === 'pending')).toBe(true)
  })

  it('C · respeta el cargo, la relación y el superior configurable del líder registrado', () => {
    const top = employee('TOP', '', { division: elsewhere, divisionManager: name('TOP') })
    const { graph } = load([top, { ...registered, directManager: top.fullName }, ...team(2, 1)], [top.id])
    expect(divisionSuperiors(graph, division.division).map(e => e.id)).toEqual([top.id])
    const view = buildOrganizationView(graph, { ...division, superiorId: top.id })
    withoutProvisional(view)
    expect(view).toMatchObject({ incomplete: false, employeeCount: 4, rootIds: [registered.id], invalidSuperior: false })
    expect(view.nodes.find(n => n.fullName === leaderName)).toMatchObject({
      kind: 'person', managerId: top.id, position: registered.position, memberIds: [registered.id], level: 1,
    })
    expect(view.nodes.find(n => n.fullName === top.fullName)).toMatchObject({ kind: 'context', quantity: 0 })
    expect(view.issues.map(i => i.code)).toEqual(['E009'])
  })

  it('D · bloquea al intermedio ausente aunque el líder exista', async () => {
    const orphan = employee('X', 'Intermedio ausente')
    const { graph } = load([registered, ...team(2), orphan], [registered.id])
    const view = buildOrganizationView(graph, division)
    blocked(view)
    expect(view.issues).toMatchObject([{ code: 'E002', id: orphan.id }])
    expect(view.outsideBranchIds).toEqual([orphan.id])
    expect(view.connections.some(edge => edge.employeeId === orphan.id)).toBe(false)
    expect(createPowerPoint(await layout(view), 'Prueba', measure).presentation).toBeUndefined()
  })

  it('E · conserva las 182 cadenas pendientes cuando dos terminan en otros responsables', async () => {
    const rows = [...team(10, 170), employee('X', 'Otro extremo'), employee('Y', 'Segundo extremo')]
    const { graph } = load(rows)
    for (const reports of ['all', 'direct'] as const) {
      const view = buildOrganizationView(graph, { ...division, reports })
      blocked(view)
      expect(view.rootIds).toEqual([])
      expect(view.nodes).toHaveLength(reports === 'all' ? 182 : 0)
      expect(view.connections).toHaveLength(reports === 'all' ? 170 : 0)
      expect(view.outsideBranchIds).toEqual(graph.employees.map(e => e.id))
      expect(view.affectedIds).toHaveLength(182)
      expect(view.issues).toEqual(graph.issues)
      for (const { id } of rows.slice(-2)) {
        expect(view.issues).toContainEqual(expect.objectContaining({ code: 'E002', id }))
      }
      expect(createPowerPoint(await layout(view), 'Prueba', measure).presentation).toBeUndefined()
    }
  })

  it('F · cambia automáticamente a la identidad del nuevo XLSX y revalida el siguiente', () => {
    const rows = team(3, 2)
    const first = buildOrganizationView(load(rows).graph, division)
    expect(first.nodes.filter(n => n.kind === 'provisional')).toHaveLength(1)
    const next = buildOrganizationView(load([...rows, registered]).graph, division)
    withoutProvisional(next)
    expect(next).toMatchObject({ rootIds: [registered.id], employeeCount: 6, incomplete: false })
    expect(next.nodes.filter(n => n.fullName === leaderName))
      .toMatchObject([{ position: registered.position, quantity: 1 }])
    expect(next.connections).toEqual(first.connections.map(edge =>
      edge.managerId === first.rootIds[0] ? { ...edge, managerId: registered.id } : edge))
    blocked(buildOrganizationView(load([...rows, employee('X', 'Sin ficha')]).graph, division))
  })
})

describe('Condiciones de recuperación y aislamiento', () => {
  const foreign = { ...registered, division: elsewhere }
  it.each([
    { label: 'dos jefes en D', extra: [employee('X', leaderName, { divisionManager: 'Otro líder' })] },
    { label: 'una D vacía', extra: [employee('X', leaderName, { divisionManager: '  ' })] },
    { label: 'F vacía', extra: [employee('X', '')], code: 'E007' },
    { label: 'coincidencia aproximada', extra: [employee('X', leaderName + 's')] },
    { label: 'dos intermedios ausentes', extra: [employee('X', 'Falta A'), employee('Y', 'Falta B')] },
    { label: 'ciclo', extra: [employee('X', name('Y')), employee('Y', name('X'))], code: 'E005' },
    { label: 'autorreporte', extra: [employee('X', name('X'))], code: 'E004' },
    { label: 'jefe rechazado sin ID', extra: [{ ...foreign, id: '' }] },
    { label: 'jefe rechazado sin puesto', extra: [{ ...foreign, position: '' }] },
    { label: 'jefe con ID duplicado', extra: [foreign, { ...foreign, fullName: name('Z') }] },
    { label: 'jefe ambiguo', extra: [foreign, { ...foreign, id: 'ID-TEST-Z' }], code: 'E003' },
    { label: 'homónimo rechazado', extra: [foreign, { ...foreign, id: '' }], code: 'E003' },
    { label: 'intermedio ambiguo', extra: [
      employee('X', name('D0')), employee('Y', leaderName, { fullName: name('D0') }),
    ], code: 'E003' },
    { label: 'fila rechazada de la división', extra: [employee('X', leaderName, { area: '' })], code: 'E007' },
  ])('no recupera con $label', ({ extra, code }) => {
    const { graph } = load([...team(2, 1), ...extra])
    const view = buildOrganizationView(graph, division)
    blocked(view)
    expect(view.rootIds).toEqual([])
    if (code) expect(view.issues.some(i => i.code === code)).toBe(true)
    else expect(view.issues.some(i => i.code === 'E002')).toBe(true)
  })

  it('no recupera una división sin D ni una cadena cortada por una raíz aprobada', () => {
    const rows = team(2, 1)
    blocked(buildOrganizationView(load(rows.map(row => ({ ...row, divisionManager: '' }))).graph, division))
    blocked(buildOrganizationView(load(rows, [rows[0].id]).graph, division))
  })

  it('prioriza al líder registrado en otra división y conserva E009', () => {
    const { graph } = load([foreign, ...team(3)], [foreign.id])
    const view = buildOrganizationView(graph, division)
    withoutProvisional(view)
    expect(view).toMatchObject({
      incomplete: false, rootIds: [foreign.id], employeeCount: 3, otherDivisionIds: [foreign.id],
    })
    expect(view.issues.map(i => i.code)).toEqual(['E009', 'E009', 'E009'])
    expect(view.nodes.find(n => n.fullName === leaderName)).toMatchObject({
      kind: 'context', quantity: 0, position: foreign.position, originDivision: elsewhere, corporateLevel: 1,
    })
  })

  it('normaliza D, F y división, conserva el original y es estable al invertir filas', () => {
    const rows = team(3, 2)
    rows[0].divisionManager = '  LÍDER   sintético '
    rows[1].division = ' SECTOR  FICTICIO '
    rows[2].directManager = 'lider  SINTETICO'
    const view = buildOrganizationView(load(rows).graph, division)
    expect(view.incomplete).toBe(false)
    expect(view.nodes[0].fullName).toBe(rows[0].divisionManager)
    expect(buildOrganizationView(load(rows.toReversed()).graph, division)).toEqual(view)
  })

  it('evita colisiones con identificadores de la nómina y funcionales externos', () => {
    const rows = team(2)
    const [id] = buildOrganizationView(load(rows).graph, division).rootIds
    rows[0].id = id
    const externalManagerId = id + '#'
    const view = buildOrganizationView(load(rows).graph, division, { version: '1', functionalReports: [
      { employeeId: id, externalManagerId, externalManagerName: 'Regional de prueba' },
    ] })
    expect(view.incomplete).toBe(false)
    expect(view.rootIds).not.toContain(id)
    expect(view.rootIds).not.toContain(externalManagerId)
    expect(view.connections.filter(e => e.type === 'functional')).toMatchObject([{ managerId: externalManagerId }])
  })

  it('separa gerencias con el mismo D y conserva la vista corporativa y de área', () => {
    const a = team(2, 2)
    const b = employee('B', leaderName, { division: elsewhere })
    const { graph } = load([...a, b])
    const corporate = { kind: 'corporate' } as const
    const area = { ...division, kind: 'area', area: a[0].area } as const
    const before = [corporate, area].map(options => buildOrganizationView(graph, options))
    const first = buildOrganizationView(graph, division)
    const second = buildOrganizationView(graph, { ...division, division: elsewhere })
    expect(first).toMatchObject({ employeeCount: 4, incomplete: false, otherDivisionIds: [] })
    expect(second).toMatchObject({ employeeCount: 1, incomplete: false, otherDivisionIds: [] })
    expect(first.rootIds).not.toEqual(second.rootIds)
    expect(divisionSuperiors(graph, division.division)).toEqual([])
    expect(buildOrganizationView(graph, division)).toEqual(first)
    expect([corporate, area].map(options => buildOrganizationView(graph, options))).toEqual(before)
    for (const view of before) {
      blocked(view)
      expect(view.issues.some(i => i.code === 'E002')).toBe(true)
    }
  })

  it('respeta cruces de división declarados sin incorporar ramas ajenas del mismo jefe', () => {
    const manager = employee('M', leaderName, { division: elsewhere })
    const child = employee('C', manager.fullName)
    const report = employee('R', child.fullName, { division: elsewhere })
    const unrelated = employee('Z', leaderName, { division: elsewhere })
    const { graph } = load([manager, child, report, unrelated])
    const view = buildOrganizationView(graph, division)
    expect(view).toMatchObject({ incomplete: false, employeeCount: 1, otherDivisionIds: [manager.id] })
    expect(view.issues.map(issue => issue.code)).toEqual(['E009', 'E010'])
    expect(view.connections).toContainEqual(expect.objectContaining({ managerId: manager.id, employeeId: child.id }))
    expect(view.connections).not.toContainEqual(expect.objectContaining({ managerId: child.id, employeeId: report.id }))
  })

  it('mantiene la agrupación desde el cuarto nivel separada por responsable', () => {
    const rows = [...team(1, 2), employee('A', name('I0')), employee('B', name('I0')),
      employee('C', name('I1')), employee('D', name('I1'))]
    const view = buildOrganizationView(load(rows).graph, division)
    expect(view.incomplete).toBe(false)
    expect(view.nodes.filter(n => n.kind === 'group')).toMatchObject([
      { level: 4, managerId: rows[1].id, quantity: 2, memberIds: [rows[3].id, rows[4].id] },
      { level: 4, managerId: rows[2].id, quantity: 2, memberIds: [rows[5].id, rows[6].id] },
    ])
  })

  it('exporta solo los 13 directos, sin omitir bloqueos funcionales de los indirectos', async () => {
    const rows = team(13, 12)
    const { graph } = load(rows)
    const options = { ...division, reports: 'direct' } as const
    const view = buildOrganizationView(graph, options)
    expect(view).toMatchObject({ employeeCount: 13, incomplete: false, outsideBranchIds: [], affectedIds: [] })
    expect(view.nodes).toHaveLength(14)
    expect(view.connections).toHaveLength(13)
    expect(view.connections.every(edge => edge.managerId === view.rootIds[0])).toBe(true)
    expect(createPowerPoint(await layout(view), 'Directos', measure).presentation).toBeDefined()
    const bad = buildOrganizationView(graph, options, { version: '1', functionalReports: [
      { employeeId: rows[13].id, internalManagerId: 'Sin identidad' },
    ] })
    blocked(bad)
    expect(bad.issues.some(i => i.code === 'E008')).toBe(true)
  })

  it('explicita los niveles locales y la advertencia única en la interfaz y ambas representaciones', async () => {
    const { graph } = load(team(3))
    const view = buildOrganizationView(graph, { ...division, levels: 'corporate' })
    expect(view.incomplete).toBe(false)
    expect(view.nodes.map(n => n.level)).toEqual([1, 2, 2, 2])
    expect(view.nodes.every(n => n.corporateLevel === null)).toBe(true)
    const noop = () => undefined
    const model = await layout(view)
    for (const presentation of [false, true]) {
      const filters = { kind: division.kind, selectedDivision: division.division, selectedArea: '',
        direct: false, relative: false, presentation }
      const html = renderToStaticMarkup(<OrganizationChart graph={graph} filters={filters} setFilters={noop}
        superiors={new Map()} changeSuperior={noop}>Raíces</OrganizationChart>)
      expect(html.match(/E010/g)).toHaveLength(1)
      expect(html).toContain('Se muestran niveles locales')
      expect(html).toContain('3 colaboradores')
      expect(html).not.toMatch(/Exportación deshabilitada|E002/)
      const canvas = renderToStaticMarkup(<ChartCanvas model={model} presentation={presentation} />)
      expect(canvas.match(/chart-box leader/g)).toHaveLength(1)
      expect(canvas).toContain(leaderName)
      expect(canvas).toContain('Jefe de división')
      expect(canvas).not.toMatch(/ID-TEST-|provisional/)
    }
  })
})
