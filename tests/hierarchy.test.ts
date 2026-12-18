import { describe, expect, it } from 'vitest'
import { utils, write } from 'xlsx'
import { buildHierarchy } from '../src/engine/hierarchy'
import { validateEmployees } from '../src/engine/validation'
import { importXlsx } from '../src/services/importXlsx'
import type { HierarchyResult } from '../src/types/hierarchy'
import fixture from './fixtures/FTE_Casos_Prueba.json'

const config = fixture.defaultConfiguration

function sample(id: string) {
  const item = fixture.cases.find(item => item.id === id)
  if (!item) throw new Error('Caso ficticio inexistente')
  return item
}

function load(id: string, reverse = false, options = config) {
  const { headers, rows } = sample(id)
  const book = utils.book_new()
  const sheet = utils.aoa_to_sheet([headers, ...(reverse ? [...rows].reverse() : rows)])
  utils.book_append_sheet(book, sheet, 'Datos')
  const input = importXlsx(write(book, { type: 'array', bookType: 'xlsx' }), options)
  if (input.status !== 'processed') throw new Error(input.status)
  return buildHierarchy(input, options)
}

function employee(result: HierarchyResult, id: string) {
  const node = result.employees.find(node => node.id === id)
  if (!node) throw new Error('Empleado ficticio ausente')
  return node
}

describe('Jerarquía corporativa', () => {
  it('resuelve cada jefe, nivel y recuento en el grafo completo', () => {
    const { expected } = sample('valid')
    const result = load('valid')
    const { employees, rootIds, issues } = result
    expect(employees).toHaveLength(expected.employeeCount!)
    expect(rootIds).toEqual(expected.rootIds)
    expect(Object.fromEntries(employees.map(e => [e.id, e.managerId]))).toEqual(expected.parents)
    expect(Object.fromEntries(employees.map(e => [e.id, e.level]))).toEqual(expected.levels)
    expect(Math.max(...employees.map(e => e.level ?? 0))).toBe(expected.maxLevel)
    expect(employees.every(e => e.status === 'valid')).toBe(true)
    expect(employee(result, rootIds[0])).toMatchObject({
      directReports: expected.rootDirectReports, indirectReports: expected.rootIndirectReports,
    })
    expect(employee(result, '00000005')).toMatchObject({ directReports: 2, indirectReports: 2 })
    expect(employee(result, '00000004')).toMatchObject({ directReports: 4, indirectReports: 0 })
    expect(employee(result, '00000006').original.directManager).toBe('  COORDINADORA FICTICIA A  ')
    expect(issues.some(issue => issue.severity === 'error')).toBe(expected.blockingIssues)
    expect([...new Set(issues.map(issue => issue.code))]).toEqual(['E004', ...expected.notices!])
    expect(issues.map(issue => issue.id)).toEqual(['00000001', '00000002', '00000003', '00000010'])
    expect(employee(result, '00000010')).toMatchObject({ managerId: '00000004', level: 4 })
  })

  it('reconstruye altas, bajas, jefaturas y puestos en cada carga', () => {
    const before = load('valid')
    const after = load('updated')
    const { expected } = sample('updated')
    const previous = before.employees.map(e => e.id)
    const current = after.employees.map(e => e.id)
    expect(current).toHaveLength(expected.employeeCount!)
    expect(previous.filter(id => !current.includes(id))).toEqual(expected.removedIds)
    expect(current.filter(id => !previous.includes(id))).toEqual(expected.addedIds)
    for (const [id, managerId] of Object.entries(expected.changedManager!)) {
      expect(employee(after, id).managerId).toBe(managerId)
      expect(employee(before, id).managerId).not.toBe(managerId)
    }
    for (const [id, position] of Object.entries(expected.changedPosition!)) {
      expect(employee(after, id).original.position).toBe(position)
    }
    expect(employee(after, '00000004').directReports).toBe(3)
    expect(employee(after, '00000005').directReports).toBe(3)
  })

  it.each(['missing-manager', 'ambiguous-manager', 'self-report'])(
    'deja pendiente %s sin sustituir al jefe directo por el de división', id => {
      const { expected } = sample(id)
      const result = load(id)
      expect(result.issues).toContainEqual(expect.objectContaining({
        code: expected.issue, id: expected.affectedId, status: 'pending',
      }))
      expect(employee(result, expected.affectedId!)).toMatchObject({
        managerId: null, level: null, status: 'pending', affectedById: expected.affectedId,
      })
      expect(result.employees).toHaveLength(sample(id).rows.length)
      expect(result.rootIds).toEqual(config.approvedRootIds)
    },
  )

  it('distingue el ciclo de sus descendientes y mantiene las otras ramas', () => {
    const { expected } = sample('cycle')
    const result = load('cycle')
    const members = result.issues.filter(issue => issue.code === expected.issue)
    expect(members.map(issue => issue.id)).toEqual(expected.cycleIds)
    for (const id of expected.cycleIds!) {
      expect(employee(result, id)).toMatchObject({
        status: 'blocked', level: null, indirectReports: null, affectedById: id,
      })
    }
    for (const id of ['00000009', '00000012', '00000013']) {
      const node = employee(result, id)
      expect(node).toMatchObject({ status: 'blocked', level: null, affectedById: node.managerId })
      expect(expected.cycleIds).toContain(node.managerId)
    }
    expect(employee(result, '00000010')).toMatchObject({ status: 'valid', level: 4 })
    expect(employee(result, '00000001').indirectReports).toBe(5)
    expect(result.employees).toHaveLength(sample('cycle').rows.length)
  })

  it('sin aprobación no inventa raíces ni niveles y propaga la causa', () => {
    const result = load('valid', false, { approvedRootIds: [] })
    expect(result.rootIds).toEqual([])
    expect(result.employees.every(node =>
      node.status === 'pending' && node.level === null && node.affectedById === '00000001',
    )).toBe(true)
    expect(employee(result, '00000013').managerId).toBe('00000011')
  })

  it.each(['duplicate-id', 'empty-position'])('conserva las filas rechazadas de %s', id => {
    const result = load(id)
    expect(result.rejectedRows).toHaveLength(id === 'duplicate-id' ? 2 : 1)
    expect(result.employees.some(e => e.id === '00000006')).toBe(false)
    expect(result.employees.length + result.rejectedRows.length).toBe(sample(id).rows.length)
    expect(result.issues.some(issue => issue.code === sample(id).expected.issue)).toBe(true)
    expect(employee(result, '00000004').directReports).toBe(3)
  })

  it.each([
    { manager: '', code: 'E007' },
    { manager: 'Jefe ficticio duplicado', code: 'E002' },
  ])('propaga la jefatura pendiente por $code sin perder vínculos internos', ({ manager, code }) => {
    const rows = [
      ['01', 'Jefe ficticio duplicado', ''],
      ['01', 'Otra identidad ficticia', ''],
      ['02', 'Coordinación ficticia', manager],
      ['03', 'Asistencia ficticia', ' COORDINACION  FICTICIA '],
      ['04', 'Auxiliar ficticio', 'Asistencia ficticia'],
    ].map(([id, fullName, directManager], i) => ({
      row: i + 2,
      original: { id, fullName, directManager, division: 'D', divisionManager: 'D', area: 'A', position: 'P' },
    }))
    const options = { approvedRootIds: ['01'] }
    const result = buildHierarchy(validateEmployees(rows, options.approvedRootIds), options)
    expect(result.rootIds).toEqual([])
    expect(result.rejectedRows).toHaveLength(2)
    expect(result.issues.filter(issue => issue.id === '02')).toMatchObject([{ code }])
    expect(result.employees.map(node => node.managerId)).toEqual([null, '02', '03'])
    expect(result.employees.every(node =>
      node.status === 'pending' && node.affectedById === '02' && node.level === null,
    )).toBe(true)
    expect(employee(result, '02')).toMatchObject({ directReports: 1, indirectReports: 1 })
  })

  it.each(['valid', 'updated', 'missing-manager', 'ambiguous-manager', 'self-report', 'cycle'])(
    'mantiene la jerarquía y las alertas de %s al invertir las filas', id => {
      expect(load(id, true)).toEqual(load(id))
    },
  )

  it('procesa cadenas profundas sin recursión y admite varias raíces', () => {
    const size = 12000
    const options = { approvedRootIds: ['0', String(size)] }
    const rows = Array.from({ length: size + 1 }, (_, i) => ({
      row: i + 2,
      original: {
        id: String(i), fullName: `Ficticio ${i}`, division: 'D', divisionManager: 'D',
        area: 'A', position: 'P', directManager: i && i < size ? `Ficticio ${i - 1}` : '',
      },
    }))
    const result = buildHierarchy(validateEmployees(rows, options.approvedRootIds), options)
    expect(result.rootIds).toEqual(options.approvedRootIds)
    expect(result.issues).toEqual([])
    expect(employee(result, '0').indirectReports).toBe(size - 2)
    expect(employee(result, String(size - 1)).level).toBe(size)
    expect(employee(result, String(size)).level).toBe(1)
  })
})
