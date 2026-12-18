import { expect, it } from 'vitest'
import { utils, write } from 'xlsx'
import { importXlsx } from '../src/services/importXlsx'
import { reviewSheet } from '../src/services/review'
import fixture from './fixtures/FTE_Casos_Prueba.json'

const roots = fixture.defaultConfiguration.approvedRootIds

function sample(id: string) {
  const { headers, rows } = fixture.cases.find(item => item.id === id)!
  const workbook = utils.book_new()
  utils.book_append_sheet(workbook, utils.aoa_to_sheet([headers, ...rows]), 'Prueba')
  const sheet = importXlsx(write(workbook, { type: 'array', bookType: 'xlsx' }))
  if (sheet.status !== 'processed') throw new Error('No se importó la hoja')
  return sheet
}

it('exige aprobación y cuenta áreas por división sin duplicar incidencias', () => {
  const sheet = sample('valid')
  expect(reviewSheet(sheet, []).complete).toBe(false)
  const report = reviewSheet(sheet, roots)
  expect(report).toMatchObject({ complete: true, employees: 13, divisions: 3, areas: 5 })
  expect(report.findings.map(({ issue }) => issue.code)).toEqual(['E004', 'E009', 'E009', 'E009'])
  expect(reviewSheet(sample('updated'), []).complete).toBe(false)
})

it('conserva las filas rechazadas fuera del recuento y marca las ramas incompletas', () => {
  const sheet = sample('duplicate-id')
  const report = reviewSheet(sheet, roots)
  expect(report.rejected).toBe(2)
  expect(report.employees).toBe(sheet.rows.length - 2)
  expect(report.complete).toBe(false)
  expect(reviewSheet(sample('cycle'), roots).complete).toBe(false)
})

it('revalida jefaturas en blanco al confirmar una raíz', () => {
  const sheet = sample('valid')
  const first = sheet.rows[0]
  first.original.directManager = ''
  first.original.divisionManager = ''
  expect(reviewSheet(sheet, roots).complete).toBe(true)
})
