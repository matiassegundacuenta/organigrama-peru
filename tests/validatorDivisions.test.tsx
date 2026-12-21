import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { DivisionTable } from '../src/components/validator/DivisionTable'
import { divisionState } from '../src/components/validator/divisions'
import { buildModel } from '../src/components/validator/model'
import { diagnoseReview, type DiagnosisOptions } from '../src/engine/fteValidation/diagnose'
import { buildOrganizationView } from '../src/engine/organizationView'
import { importXlsx } from '../src/services/importXlsx'
import { reviewSheet } from '../src/services/review'
import type { Employee } from '../src/types/employee'
import { matrixRows, sector, id, key } from './matrixCases'
import { employee, name, team } from './provisionalCases'
import { workbook } from './styledWorkbook'

function analyze(rows: Employee[], approved: string[] = [], options: DiagnosisOptions = {}) {
  const sheet = importXlsx(workbook(rows))
  if (sheet.status !== 'processed') throw new Error(sheet.status)
  const report = reviewSheet(sheet, approved)
  const diagnosis = diagnoseReview(sheet, report, options)
  const model = buildModel(diagnosis, sheet)
  return { sheet, report, model }
}

const leader = employee('R', '', { divisionManager: name('R') })
const member = (key: string, boss = leader.fullName) => employee(key, boss, { divisionManager: leader.fullName })

it('iguala a V2 por persona, jefe, motivo y nivel en las 14 divisiones de la matriz', () => {
  const { model, report, sheet } = analyze(matrixRows(), [id(1)])
  const byRow = new Map(sheet.rows.map(r => [r.row, r]))
  expect(model.divisions).toHaveLength(14)
  for (const group of model.divisions) {
    const view = buildOrganizationView(report.graph, { kind: 'division', division: group.name })
    expect(group.counts).toMatchObject({ own: view.scopeCount, linked: view.linkedCount, pending: view.pending.length })
    expect(group.counts!.linked + group.pending.length).toBe(group.counts!.own)
    expect(group.pending.map(p => ({
      id: byRow.get(p.row)!.normalized.id,
      managerId: p.managerRow ? byRow.get(p.managerRow)!.normalized.id : null,
      reason: p.reason,
    }))).toEqual(view.pending)
    const noLevel = view.nodes.filter(n => n.level === null && n.quantity > 0).flatMap(n => n.memberIds)
    expect(new Set(noLevel)).toEqual(new Set(view.pending.map(p => p.id)))
    for (const person of group.pending) {
      expect(person.declared.address).toBe('C' + person.row)
      expect(person.name).toBe(byRow.get(person.row)!.original.fullName)
      if (person.managerRow) {
        const manager = byRow.get(person.managerRow)!.original
        expect(person.manager).toBe(manager.fullName)
        expect(person.managerDivision).toBe(manager.division)
      }
    }
  }
  expect(model.divisions.reduce((sum, g) => sum + g.counts!.own, 0)).toBe(857)
  expect(model.divisions.reduce((sum, g) => sum + g.pending.length, 0)).toBe(29)
})

it('identifica solo a los dos pendientes de los 182 colaboradores y conserva al jefe provisional sin sumar FTE', () => {
  const { model } = analyze(matrixRows(), [id(1)])
  const group = model.divisions.find(g => g.name === sector(9))!
  expect(group.counts).toMatchObject({ own: 182, linked: 180, pending: 2 })
  expect(group.review?.provisionalLeader).toBe(name(key(9)))
  expect(divisionState(group)).toBe('Por revisar')
  expect(group.pending).toMatchObject([
    { name: name(key(9, 0)), manager: name(key(7, 2)), managerDivision: sector(7) },
    { name: name(key(9, 0, 1)), manager: name(key(6, 2)), managerDivision: sector(6) },
  ])
  expect(group.pending.every(p => p.explanation.includes('Jefe de otra división'))).toBe(true)
  expect(group.missing.size).toBe(1)
  expect(group.corrections).toBe(0)
  expect(group.actions).toHaveLength(3)
  expect(group.actions.find(c => c.title === name(key(9, 0)))?.manager).toBe(name(key(7, 2)) + ' · ' + sector(7))
  expect(model.unlinked.size).toBe(29)
  expect(group.actions.filter(c => c.types.includes('V18')).every(c => c.nextStep.includes('Conserve'))).toBe(true)
})

it('respeta las relaciones entre divisiones que sí llegan al jefe principal', () => {
  const other = employee('Otro', leader.fullName, { division: 'Otra', divisionManager: name('Otro') })
  const { model } = analyze([leader, other, member('A', other.fullName), member('B')], [leader.id])
  const group = model.divisions.find(g => g.name === leader.division)!
  expect(group.counts).toMatchObject({ own: 3, linked: 3, pending: 0 })
  expect(group.pending).toHaveLength(0)
  expect(group.actions).toHaveLength(0)
  expect(group.corrections).toBe(0)
  expect(divisionState(group)).toBe('Completa con observaciones')
})

it('distingue una dependencia indirecta de un jefe de otra división y no duplica la acción', () => {
  const other = employee('Otra', '', { division: 'Otra', divisionManager: name('Otra') })
  const { model } = analyze([leader, member('A', other.fullName), member('B', name('A')), other], [leader.id, other.id])
  const group = model.divisions.find(g => g.name === leader.division)!
  expect(group.pending).toHaveLength(2)
  expect(group.pending.find(p => p.name === name('B'))).toMatchObject({
    manager: name('A'), managerDivision: leader.division, otherDivision: false,
    explanation: expect.stringContaining('no está conectado'),
  })
  expect(group.actions).toHaveLength(1)
  expect(group.corrections).toBe(0)
  expect(model.divisions.find(g => g.name === 'Otra')!.actions).toHaveLength(0)
})

it('separa una ficha faltante de la aprobación del jefe y del rechazo de una ficha', () => {
  const { model } = analyze([leader, member('A', 'Persona ausente'), member('B', 'Persona ausente')], [leader.id])
  const group = model.divisions[0]
  expect(group.missing.size).toBe(1)
  expect(group.pending.every(p => !p.managerDivision && p.explanation.includes('Jefe no registrado'))).toBe(true)
  expect(divisionState(group)).toBe('Incompleta')
  const noLeader = analyze([member('A', ''), { ...member('B', name('A')), divisionManager: '' }]).model.divisions[0]
  expect(noLeader.review?.needsLeader).toBe(true)
  expect(noLeader.pending.some(p => p.explanation.includes('confirmar el jefe principal'))).toBe(true)
  const rejected = analyze([{ ...member('C'), position: '' }]).model.divisions[0]
  expect(divisionState(rejected)).toBe('Sin evaluar')
  expect(rejected.corrections).toBe(1)
  expect(rejected.counts).toBeUndefined()
})

it('un aviso por encima de la división no convierte sus fichas en errores ni genera tareas locales', () => {
  const { model } = analyze([{ ...leader, directManager: 'Superior sin ficha' }, member('A')])
  const group = model.divisions[0]
  expect(divisionState(group)).toBe('Completa')
  expect(group.general.some(item => item.types.includes('V08'))).toBe(true)
  expect(group.missing.size).toBe(0)
  expect(group.actions).toHaveLength(0)
  expect(group.corrections).toBe(0)
  expect(group.pending).toHaveLength(0)
})

it('mantiene el resumen de todos los niveles aunque se consulte una vista adicional de reportes directos', () => {
  const rows = team(3, 12)
  const base = analyze(rows).model.divisions[0]
  const { model } = analyze(rows, [], { extraViews: [
    { kind: 'division', division: rows[0].division, reports: 'direct' },
  ] })
  expect(model.divisions[0].counts).toEqual(base.counts)
  expect(model.divisions[0].actions.length).toEqual(base.actions.length)
  expect(divisionState(model.divisions[0])).toBe('Completa con observaciones')
  const html = renderToStaticMarkup(<DivisionTable model={model} filter={() => {}} />)
  expect(html.match(/<th scope/g)).toHaveLength(5)
  expect(html).toMatch(/División.*Registros.*Pendientes.*Estado.*Ver detalle/s)
  expect(html).not.toMatch(/ID-TEST-|recuperada por excepción|impacto estructural|causa raíz|nodo/i)
})

it('conserva el jefe declarado cuando la ubicación acordada para esa división es distinta', () => {
  const other = employee('X', '', { division: 'Otra', divisionManager: name('X') })
  const a = member('A', other.fullName)
  const b = member('B', other.fullName)
  const { model } = analyze([leader, a, b, other], [leader.id, other.id], { config: {
    version: 'prueba', functionalReports: [], localPlacements: [{
      division: leader.division, employeeId: a.id, expectedManagerId: other.id, managerId: b.id,
    }],
  } })
  expect(model.divisions[0].pending.find(p => p.name === a.fullName)).toMatchObject({
    manager: other.fullName, managerDivision: 'Otra', declaredRow: 7, managerRow: 6, placed: b.fullName,
    declared: { address: 'C5', original: other.fullName },
  })
})

it('una coincidencia ambigua no asigna una división al jefe ni lo declara ausente', () => {
  const first = member('Primero')
  const second = { ...member('Segundo'), fullName: first.fullName, division: 'Otra' }
  const { model } = analyze([leader, first, second, member('A', first.fullName)], [leader.id])
  const group = model.divisions.find(g => g.name === leader.division)!
  const person = group.pending.find(p => p.name === name('A'))!
  expect(person.manager).toBe(first.fullName)
  expect(person.managerDivision).toBeUndefined()
  expect(person.explanation).toContain('Varias fichas')
  expect(group.missing.size).toBe(0)
})
