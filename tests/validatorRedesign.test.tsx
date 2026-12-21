import { renderToStaticMarkup as render } from 'react-dom/server'
import { expect, it } from 'vitest'
import { buildModel } from '../src/components/validator/model'
import { buildTasks, filterPeople } from '../src/components/validator/tasks'
import { TaskDetail, type Task } from '../src/components/validator/TaskDetail'
import { Validator } from '../src/components/validator/Validator'
import { diagnoseReview, type DiagnosisOptions } from '../src/engine/fteValidation/diagnose'
import { buildOrganizationView } from '../src/engine/organizationView'
import { importXlsx } from '../src/services/importXlsx'
import { reviewSheet } from '../src/services/review'
import type { Employee } from '../src/types/employee'
import { id, matrixRows, sector } from './matrixCases'
import { division, employee, leaderName, name, team } from './provisionalCases'
import { workbook } from './styledWorkbook'

const root = employee('R', '', { divisionManager: name('R') })
const child = (key: string, manager = root.fullName, changes: Partial<Employee> = {}) =>
  employee(key, manager, { divisionManager: root.fullName, ...changes })
const others = ['P', 'Q'].map(k => employee(k, '', { division: k, divisionManager: name(k) }))
const mixed = [...team(12, 168), employee('A', name('P')), employee('B', name('Q')), ...others]

function review(rows: Employee[], approved: string[] = [], options: DiagnosisOptions = {}) {
  const sheet = importXlsx(workbook(rows))
  if (sheet.status !== 'processed') throw new Error(sheet.status)
  const report = reviewSheet(sheet, approved)
  const diagnosis = diagnoseReview(sheet, report, options)
  const model = buildModel(diagnosis, sheet)
  const tasks = buildTasks(diagnosis, model, sheet)
  const props = { sheet, diagnosis, navigate: () => {} }
  return { ...tasks, ...props, model, report,
    html: () => render(<Validator {...props} filename="Simulado.xlsx" />),
    detail: (task: Task) => render(<TaskDetail {...props} task={task} dismiss={() => {}} />) }
}

it('conserva 180 vinculados a un jefe provisional y explica las dos salidas entre divisiones', () => {
  const { leaders, people, model, report, detail } = review(mixed, others.map(e => e.id))
  const view = buildOrganizationView(report.graph, division)
  expect(view).toMatchObject({ scopeCount: 182, linkedCount: 180 })
  expect(view.nodes.some(n => n.kind === 'provisional' && n.quantity === 0)).toBe(true)
  expect(leaders).toMatchObject([{ name: leaderName, conditional: true }])
  expect(people.map(p => p.person.name)).toEqual([name('A'), name('B')])
  expect(people.map(p => p.person.reason)).toEqual(view.pending.map(p => p.reason))
  for (const [i, entry] of people.entries()) {
    expect(entry.person).toMatchObject({ manager: others[i].fullName, managerDivision: others[i].division, level: null })
    expect(entry.reason).toBe('Jefe de otra división')
    expect(detail(entry)).toContain('conserve el jefe')
    expect(entry.leader).toBeUndefined()
  }
  expect(model.actions.corrections.size).toBe(0)
})

it('distingue los jefes existentes todavía sin confirmar de una única posible alta', () => {
  const { leaders, people } = review(mixed)
  expect(leaders.filter(t => t.conditional)).toHaveLength(1)
  expect(leaders.filter(t => t.principal).map(t => t.name)).toEqual(others.map(e => e.fullName))
  expect(people).toHaveLength(2)
})

it('compara cada identidad de las 14 divisiones con V2 y descarta contexto y duplicados', () => {
  const { people, sheet, report, model } = review(matrixRows(), [id(1)])
  const ids = new Map(sheet.rows.map(r => [r.row, r.normalized.id]))
  const expected = new Set<string>()
  for (const group of model.divisions) {
    const view = buildOrganizationView(report.graph, { kind: 'division', division: group.name })
    for (const row of view.pending) expected.add(row.id)
    for (const node of view.nodes) {
      if (node.quantity && (node.status !== 'valid' || node.level === null)) {
        for (const member of node.memberIds) expected.add(member)
      }
    }
  }
  expect(expected.size).toBe(29)
  expect(people).toHaveLength(expected.size)
  expect(new Set(people.map(t => ids.get(t.person.row)))).toEqual(expected)
  expect(filterPeople(people, 'fícha', sector(9))).toHaveLength(2)
  expect(filterPeople(people, 'inexistente', '')).toHaveLength(0)
  expect(people).toHaveLength(29)
})

it('una relación entre divisiones que vuelve al jefe principal no genera tareas', () => {
  const other = { ...others[0], directManager: root.fullName }
  const { leaders, people } = review([root, other, child('A', other.fullName), child('B')], [root.id])
  expect(leaders).toHaveLength(0)
  expect(people).toHaveLength(0)
})

it('agrupa menciones directas y de división aun con mayúsculas, tildes o espacios distintos', () => {
  const { leaders } = review([employee('A'), employee('B', '  LIDER   SINTETICO ', { division: 'Otra' })])
  expect(leaders).toHaveLength(1)
  expect(leaders[0].divisions).toEqual([division.division, 'Otra'])
  expect(leaders[0].requests.map(r => r.field)).toEqual(['id', 'division', 'divisionManager', 'area', 'directManager', 'position'])
  expect(leaders[0].action).toContain('Perú')
})

it('incluye la jefatura mencionada únicamente en el campo de división', () => {
  const rows = [root, child('A')].map(e => ({ ...e, divisionManager: 'Responsable ausente' }))
  const { leaders, people } = review(rows, [root.id])
  expect(leaders).toMatchObject([{ name: 'Responsable ausente', conditional: true }])
  expect(people.map(p => p.reason)).toEqual(Array(2).fill('Jefe de división por confirmar'))
})

it('presenta una sola decisión por división si las fichas discrepan sobre la jefatura', () => {
  const { leaders, people, model } = review([root, child('A', undefined, { divisionManager: name('B') }),
    child('B')], [root.id])
  expect(leaders).toMatchObject([{ problem: 'Jefe de división por confirmar', conditional: false }])
  expect(leaders[0].requests.map(r => r.address)).toEqual(['E4', 'E5', 'E6'])
  expect(people).toHaveLength(3)
  expect(model.actions.corrections.size).toBe(0)
})

it('señala solo las celdas de la ficha incompleta aunque tenga varios reportes', () => {
  const { leaders, people, detail } = review([root, child('A', undefined, { area: '', position: '' }),
    child('B', name('A')), child('C', name('A'))], [root.id])
  expect(leaders).toHaveLength(1)
  expect(leaders[0].requests.map(r => r.address)).toEqual(['D5', 'B5'])
  expect(detail(leaders[0])).toMatch(/Área.*Fila 5 · D5.*Puesto.*Fila 5 · B5/)
  expect(detail(leaders[0])).not.toMatch(/DNI|\balta\b|ID-TEST-/)
  expect(people).toHaveLength(2)
  expect(people.every(t => t.leader === leaders[0])).toBe(true)
})

it('pide comparar una posible errata e identifica a los homónimos sin crear fichas', () => {
  const typo = review([root, child('A', 'Jefatura Naranja'),
    child('B', undefined, { fullName: 'Jefatura Naranjo' })], [root.id])
  expect(typo.leaders).toMatchObject([{ problem: 'Nombre por confirmar', conditional: false }])
  expect(typo.detail(typo.leaders[0])).toContain('Jefatura Naranjo · G6')
  const same = review([root, child('A', name('B')), child('B'), child('C', undefined, { fullName: name('B') })], [root.id])
  expect(same.leaders).toMatchObject([{ problem: 'Varias fichas con el mismo nombre', conditional: false }])
  expect(same.leaders[0].requests.map(r => r.address)).toEqual(['G6', 'G7', 'C5'])
  expect(same.people[0].person.managerDivision).toBeUndefined()
})

it('mantiene una corrección compartida para afectados directos e indirectos', () => {
  const { leaders, people, model } = review([root, child('A', 'Ausente'), child('B', name('A')), child('C', 'ausente')], [root.id])
  expect(leaders).toHaveLength(1)
  expect(people).toHaveLength(3)
  expect(people.every(t => t.leader === leaders[0])).toBe(true)
  expect(people[1].action).toContain('jefatura superior')
  expect(model.actions.corrections.size).toBe(0)
})

it('separa el recorrido circular de sus descendientes y de una ficha sin jefe directo', () => {
  const { people } = review([root, child('A', name('B')), child('B', name('A')),
    child('C', name('A')), child('D', '')], [root.id])
  expect(people.map(t => t.reason)).toEqual(['Los jefes reportan entre sí', 'Los jefes reportan entre sí',
    'El equipo no llega al jefe principal', 'Sin jefe directo'])
})

it('recoge al jefe pendiente incluso con nivel 1 y respeta la confirmación posterior de V2', () => {
  const rows = [{ ...root, directManager: root.fullName }, child('A')]
  const before = review(rows)
  const view = buildOrganizationView(before.report.graph, division)
  expect(view.pending).toHaveLength(0)
  expect(view.nodes.find(n => n.memberIds.includes(root.id))).toMatchObject({ level: 1, status: 'pending' })
  expect(before.people).toMatchObject([{ reason: 'Figura como su propio jefe', principal: true }])
  expect(before.detail(before.people[0])).toContain('nivel 1')
  const after = review(rows, [root.id])
  expect(after.people).toHaveLength(0)
  expect(after.leaders).toHaveLength(0)
})

it('una confirmación externa evita proponer el alta y mantiene el caso local pendiente', () => {
  const { leaders, people } = review([root, child('A', 'Equipo exterior')], [root.id], {
    confirmations: [{ row: 5, field: 'directManager', expectedName: 'Equipo exterior', kind: 'external' }],
  })
  expect(leaders).toHaveLength(0)
  expect(people).toMatchObject([{ reason: 'Jefe externo confirmado' }])
})

it('presenta dos totales, sin DNI y con descarga directa del reporte, y reemplaza la información al cambiar la carga', () => {
  const first = review([root, child('A', 'Jefatura ausente')], [root.id], { loadKey: 1 })
  const second = review([root, child('B')], [root.id], { loadKey: 2 })
  const html = first.html()
  expect(html.match(/aria-pressed=/g)).toHaveLength(2)
  expect(html).toMatch(/vt-download"[^>]*>.*Descargar reporte de pendientes/)
  expect(html).not.toMatch(/vt-download"[^>]*(disabled|aria-haspopup)/)
  expect(html).not.toContain('Próximamente')
  expect(html).not.toMatch(/<a |download=|vt-checks|vt-filters|vt-divisions|vt-stats|ID-TEST-/)
  expect(first.detail(first.leaders[0])).not.toMatch(/<details[^>]* open|ID-TEST-|V08|E002/)
  expect(second.html()).not.toContain('Jefatura ausente')
  expect(second.people).toHaveLength(0)
})
