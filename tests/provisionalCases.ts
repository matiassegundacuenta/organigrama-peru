import { utils, write } from 'xlsx'
import { importXlsx } from '../src/services/importXlsx'
import { reviewSheet } from '../src/services/review'
import { fields, headers, type Employee } from '../src/types/employee'

export const division = { kind: 'division', division: 'Sector ficticio' } as const
export const leaderName = 'Líder sintético'
export const name = (key: string) => 'Ficha ' + key

export function employee(key: string, manager = leaderName, changes: Partial<Employee> = {}): Employee {
  return {
    id: 'ID-TEST-' + key, fullName: name(key), division: division.division, area: 'Área ficticia',
    divisionManager: leaderName, directManager: manager, position: 'Puesto de prueba', ...changes,
  }
}

export function team(direct: number, indirect = 0) {
  return [
    ...Array.from({ length: direct }, (_, i) => employee('D' + i)),
    ...Array.from({ length: indirect }, (_, i) => employee('I' + i, name('D' + (i % direct)))),
  ]
}

export function load(rows: Employee[], approved: string[] = []) {
  const book = utils.book_new()
  const data = [fields.map(f => headers[f]), ...rows.map(row => fields.map(f => row[f]))]
  utils.book_append_sheet(book, utils.aoa_to_sheet(data), 'Prueba')
  const sheet = importXlsx(write(book, { type: 'array', bookType: 'xlsx' }))
  if (sheet.status !== 'processed') throw new Error('Falló la carga de la hoja sintética')
  return reviewSheet(sheet, approved)
}
