import { describe, expect, it } from 'vitest'
import { utils, write } from 'xlsx'
import type { WorkSheet } from 'xlsx'
import { importXlsx } from '../src/services/importXlsx'
import { fields } from '../src/types/employee'
import fixture from './fixtures/FTE_Casos_Prueba.json'

function sample(id: string) {
  const item = fixture.cases.find(item => item.id === id)
  if (!item) throw new Error('Caso ficticio inexistente')
  return item
}

function sheet(id: string) {
  const { headers, rows } = sample(id)
  return utils.aoa_to_sheet([headers, ...rows])
}

function workbook(...sheets: WorkSheet[]): ArrayBuffer {
  const book = utils.book_new()
  sheets.forEach((item, index) => utils.book_append_sheet(book, item, `Datos ${index + 1}`))
  return write(book, { bookType: 'xlsx', type: 'array' })
}

function processSheet(input: WorkSheet, approvedRootIds?: string[]) {
  const result = importXlsx(workbook(input), { approvedRootIds })
  if (result.status !== 'processed') throw new Error(result.status)
  return result
}

const { headers, rows } = sample('valid')

describe('Importación XLSX en memoria', () => {
  it.each(['valid', 'updated'])('conserva los siete campos de %s', id => {
    const result = processSheet(sheet(id))
    expect(result.issues).toEqual([])
    expect(result.rows).toHaveLength(sample(id).expected.employeeCount!)
    expect(result.rows.every(row => row.status === 'valid')).toBe(true)
    expect(result.rows.map(row => fields.map(field => row.original[field])))
      .toEqual(sample(id).rows)
  })

  it('rechaza todas las apariciones del DNI repetido', () => {
    const result = processSheet(sheet('duplicate-id'))
    expect(result.issues.map(({ code, row }) => [code, row]))
      .toEqual([['E001', 7], ['E001', 15]])
    expect(result.rows.filter(row => row.status === 'rejected')).toHaveLength(2)
  })

  it('informa el puesto vacío sin perder el identificador', () => {
    const result = processSheet(sheet('empty-position'))
    expect(result.issues).toMatchObject([{ code: 'E007', field: 'position', row: 7 }])
    expect(result.rows[5]).toMatchObject({
      status: 'rejected', original: { id: sample('empty-position').expected.affectedId },
    })
  })

  it('detecta columnas ausentes, mal escritas y repetidas', () => {
    const invalid = utils.aoa_to_sheet([[...headers.slice(0, 6), 'Puest', ' ÁREA ']])
    expect(importXlsx(workbook(sheet('missing-column'), invalid))).toMatchObject({
      status: 'invalid-headers',
      sheets: [
        { issues: [{ code: 'E006', field: 'position' }] },
        { issues: [{ code: 'E006', field: 'area' }, { code: 'E006', field: 'position' }] },
      ],
    })
  })

  it('normaliza encabezados reordenados y nombres sin alterar el original', () => {
    const name = '  RAÍZ   Ficticia '
    const input = utils.aoa_to_sheet([
      ['Extra', ' Apellidos  Y NOMBRES ', ' DNI ', ...headers.slice(2)],
      ['x', name, ' 001 ', ...rows[0].slice(2)],
    ])
    expect(processSheet(input).rows[0]).toMatchObject({
      original: { fullName: name, id: ' 001 ' },
      normalized: { fullName: 'raiz ficticia', id: '001' },
    })
  })

  it('respeta el formato numérico del DNI sin inventar ceros', () => {
    const input = utils.aoa_to_sheet([headers, [1, ...rows[0].slice(1)], [2, ...rows[1].slice(1)]])
    input.A2.z = '00000000'
    expect(processSheet(input).rows.map(row => row.original.id)).toEqual(['00000001', '2'])
  })

  it.each(fields)('detecta espacios en %s e ignora filas vacías', field => {
    const values = rows[0].map((value, i) => fields[i] === field ? '   ' : value)
    const input = utils.aoa_to_sheet([[], headers, [], [' '], values])
    const result = processSheet(input)
    expect(result.rows).toHaveLength(1)
    expect(result.issues).toMatchObject([{ code: 'E007', field, row: 5 }])
    expect(result.rows[0].original[field]).toBe('   ')
  })

  it('deja jefaturas vacías pendientes salvo aprobación explícita', () => {
    const input = utils.aoa_to_sheet([headers, rows[0].map((v, i) => i === 3 || i === 5 ? '' : v)])
    expect(processSheet(input).rows[0].status).toBe('pending')
    expect(processSheet(input, fixture.defaultConfiguration.approvedRootIds).issues).toEqual([])
  })

  it('selecciona automáticamente solo si hay una única hoja compatible', () => {
    const invalid = sheet('missing-column')
    expect(importXlsx(workbook(invalid, sheet('valid')))).toMatchObject({
      status: 'processed', sheet: 'Datos 2',
    })
    const buffer = workbook(invalid, sheet('valid'), sheet('updated'))
    expect(importXlsx(buffer)).toEqual({
      status: 'selection-required', sheets: ['Datos 2', 'Datos 3'],
    })
    expect(importXlsx(buffer, { sheet: 'Datos 3' })).toMatchObject({
      status: 'processed', sheet: 'Datos 3',
    })
    expect(importXlsx(buffer, { sheet: 'Otra' }).status).toBe('unknown-sheet')
  })

  it('rechaza texto plano y libros dañados', () => {
    for (const value of ['texto', 'PK\u0003\u0004']) {
      expect(importXlsx(new TextEncoder().encode(value).buffer).status).toBe('invalid-file')
    }
  })
})
