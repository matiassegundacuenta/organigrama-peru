import { describe, expect, it } from 'vitest'
import { CFB, utils, write, type WorkSheet } from 'xlsx'
import { importXlsx } from '../src/services/importXlsx'
import { reviewSheet } from '../src/services/review'
import { fields, headers } from '../src/types/employee'
import { employee, load, name } from './provisionalCases'
import { workbook } from './styledWorkbook'

const labels: string[] = fields.map(field => headers[field])
const values: unknown[] = fields.map(field => employee('A')[field])

function bytes(input: WorkSheet) {
  const book = utils.book_new()
  utils.book_append_sheet(book, utils.aoa_to_sheet([['Auxiliar']]), 'Notas')
  utils.book_append_sheet(book, input, 'Control')
  return write(book, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer
}

function process(buffer: ArrayBuffer) {
  const sheet = importXlsx(buffer)
  if (sheet.status !== 'processed') throw new Error(sheet.status)
  return sheet
}

describe('Evidencia física separada de la validación V2', () => {
  it('ubica cabeceras originales y datos después de Z sin perder texto ni formato de DNI', () => {
    const input = utils.aoa_to_sheet([])
    utils.sheet_add_aoa(input, [labels.toReversed().with(1, ' JEFE   de Área '), [],
      values.toReversed().with(6, 7).with(1, '  LÍDER   Z  ')], { origin: 'Z3' })
    input.AF5.z = '00000000'
    const sheet = process(bytes(input))
    const trace = sheet.trace.rows.get(5)!
    expect(sheet.trace).toMatchObject({ sheet: 'Control', headerRow: 3, styleRead: 'requested' })
    expect(trace.cells.directManager).toMatchObject({
      sheet: 'Control', row: 5, column: 'AA', address: 'AA5', field: 'directManager',
      header: { original: ' JEFE   de Área ', normalized: 'jefe de area', address: 'AA3' },
      original: '  LÍDER   Z  ', normalized: 'lider z', state: 'value',
    })
    expect(trace.cells.id).toMatchObject({
      address: 'AF5', rawValue: 7, original: '00000007', normalized: '00000007', numberFormat: '00000000',
    })
    expect(sheet.rows.map(row => row.row)).toEqual([5])
    expect([...sheet.trace.rows.keys()]).toEqual([5])
  })

  it('mantiene E006 para alias y ubica las dos cabeceras repetidas', () => {
    const result = importXlsx(bytes(utils.aoa_to_sheet([[], [...labels.with(5, 'Jefe directo'), ' ÁREA ']])))
    if (result.status !== 'invalid-headers') throw new Error(result.status)
    const sheet = result.sheets.find(s => s.sheet === 'Control')!
    expect(sheet.issues.map(i => [i.code, i.field, i.row])).toEqual([
      ['E006', 'area', 2], ['E006', 'directManager', 2],
    ])
    expect(sheet.headers.filter(h => h.normalized === 'area').map(h => h.address)).toEqual(['E2', 'H2'])
    expect(sheet.headers[5].original).toBe('Jefe directo')
  })

  it('ubica el error de una cabecera sin dar por válida la columna', () => {
    const input = utils.aoa_to_sheet([labels, values])
    input.C1 = { t: 'e', v: 42 }
    const result = importXlsx(bytes(input), { sheet: 'Control' })
    if (result.status !== 'invalid-headers') throw new Error(result.status)
    expect(result.sheets[0].issues).toMatchObject([{ code: 'E006', field: 'division' }])
    expect(result.sheets[0].headers[2]).toMatchObject({
      address: 'C1', state: 'error', error: { text: '#N/A' },
    })
  })

  it('separa vacío, error, fórmula sin resultado y fórmula con error incluso en filas omitidas', () => {
    const error = { t: 'e', v: 7 }
    const formula = { t: 'n', f: '1+2' }
    const sheet = process(bytes(utils.aoa_to_sheet([
      labels, [error], [], [formula], values, [null, '', null, error, null, formula, { t: 'e', f: 'NA()', v: 42 }],
      [' ', null, null, null, null, null, null, 'extra'],
    ])))
    expect([...sheet.trace.rows.keys()]).toEqual([2, 4, 5, 6])
    expect(sheet.trace.rows.get(2)?.status).toBe('evidence-only')
    expect(sheet.trace.rows.get(4)?.cells.id).toMatchObject({ state: 'formula-uncached', formula: '1+2' })
    const row = sheet.trace.rows.get(6)!
    expect(row.status).toBe('evidence-only')
    expect(row.cells.id.state).toBe('empty')
    expect(row.cells.divisionManager).toMatchObject({ state: 'error', error: { code: 7, text: '#DIV/0!' } })
    expect(row.cells.directManager.state).toBe('formula-uncached')
    expect(row.cells.position).toMatchObject({ state: 'error', formula: 'NA()', error: { text: '#N/A' } })
    expect(sheet.rows.map(r => r.row)).toEqual([5])
    expect(reviewSheet(sheet, []).employees).toBe(1)
  })

  it('conserva fichas parciales y rechazadas y sus valores legibles', () => {
    const sheet = process(bytes(utils.aoa_to_sheet([labels,
      values.with(6, { t: 'e', v: 7 }), values.with(0, 'T-B').with(5, { t: 'n', f: '1+1' }),
    ])))
    expect(sheet.issues.map(i => [i.field, i.status])).toEqual([['position', 'rejected'], ['directManager', 'pending']])
    expect(sheet.trace.rows.get(2)).toMatchObject({ status: 'rejected',
      cells: { position: { state: 'error', original: '' }, fullName: { original: name('A') } } })
    expect(sheet.trace.rows.get(3)?.cells.directManager.state).toBe('formula-uncached')
    expect(reviewSheet(sheet, []).indexes.rejectedRows.map(r => r.row)).toEqual([2])
  })

  it('distingue el cero implícito de SheetJS del resultado cero guardado en la segunda hoja', () => {
    const input = utils.aoa_to_sheet([labels, values])
    input.F2 = { t: 'n', f: '1-1', v: 0 }
    input.G2 = { t: 'n', f: '1+2', v: 0 }
    const zip = CFB.read(new Uint8Array(bytes(input)), { type: 'array' })
    const part = CFB.find(zip, '/xl/worksheets/sheet2.xml')
    const xml = new TextDecoder().decode(part.content).replace('<f>1+2</f><v>0</v>', '<f>1+2</f>')
    part.content = new TextEncoder().encode(xml)
    part.size = part.content.length
    const sheet = process(Uint8Array.from(CFB.write(zip, { type: 'buffer', fileType: 'zip' })).buffer)
    const cells = sheet.trace.rows.get(2)!.cells
    expect(cells.directManager).toMatchObject({ state: 'formula-cached', rawValue: 0 })
    expect(cells.position).toMatchObject({ state: 'formula-uncached', formula: '1+2' })
    expect(cells.position.rawValue).toBeUndefined()
    expect(sheet.rows[0].original.position).toBe('') // SheetJS formatea el cero implícito como vacío.
    expect(sheet.rows[0].original.directManager).toBe('0')
  })

  it('conserva el relleno completo y parcial con columnas reordenadas', () => {
    const sheet = process(workbook([employee('A'), employee('B')], /<c r="([B-H]4|C5)"/g))
    expect(sheet.rows.map(r => r.regional)).toEqual([true, false])
    expect(sheet.trace.rows.get(4)?.regional).toBe(true)
    expect(sheet.trace.rows.get(5)?.cells.directManager.fill).toMatchObject({
      pattern: 'solid', signal: 'yellow', rgb: expect.stringMatching(/FFFF00$/),
    })
    expect(sheet.trace.rows.get(5)?.cells.id.fill.signal).toBe('none')
    expect(sheet.styleWarning).toContain('amarillo parcial: 1')
  })

  it('no cambia los avisos de estilo por filas de evidencia sin valores legibles', () => {
    const error = { t: 'e', v: 7 }
    const control = process(bytes(utils.aoa_to_sheet([labels, values])))
    const withErrors = process(bytes(utils.aoa_to_sheet([labels, values, [' ', error], [error]])))
    expect(withErrors.styleWarning).toBe(control.styleWarning)
    expect([...withErrors.trace.rows.keys()]).toEqual([2, 3, 4])
    expect(reviewSheet(withErrors, [])).toEqual(reviewSheet(control, []))
  })

  it('distingue un resultado de texto vacío guardado de una celda vacía', () => {
    const input = utils.aoa_to_sheet([labels, values])
    input.D2 = { t: 's', f: '""', v: '' }
    input.F2 = { t: 's', v: '' }
    const sheet = process(bytes(input))
    const cells = sheet.trace.rows.get(2)!.cells
    expect(cells.divisionManager).toMatchObject({ state: 'formula-cached', rawValue: '', formula: '""' })
    expect(cells.directManager.state).toBe('empty')
    expect(sheet.issues.map(i => i.field)).toEqual(['divisionManager', 'directManager'])
    const approved = reviewSheet(sheet, [sheet.rows[0].normalized.id])
    expect(approved.findings).toEqual([])
    expect(sheet.trace.rows.get(2)?.status).toBe('pending')
    expect(approved.indexes.byRow.get(2)?.status).toBe('valid')
  })
})

describe('Índices compartidos de la hoja completa', () => {
  it('incluye DNI repetidos, rechazados y homónimos sin desambiguar por descarte', () => {
    const rows = [employee('A'), employee('B', name('A'), { fullName: name('A') }),
      employee('B'), employee('C', name('A')), employee('D', '', { id: '' })]
    const { graph, indexes } = load(rows)
    expect(indexes.byId.get('ID-TEST-B')?.map(r => r.row)).toEqual([3, 4])
    expect(indexes.byName.get('ficha a')?.map(r => r.row)).toEqual([2, 3])
    expect(indexes.directReferences.get('ficha a')?.map(r => r.row)).toEqual([3, 5])
    expect(indexes.rejectedRows).toBe(graph.rejectedRows)
    expect(indexes.relationsByRow.get(3)?.identity).toEqual({ kind: 'unverified', reason: 'duplicate' })
    expect(indexes.relationsByRow.get(6)?.identity).toEqual({ kind: 'unverified', reason: 'missing' })
    expect(graph.issues.some(i => i.code === 'E003' && i.id === 'ID-TEST-C')).toBe(true)
  })

  it('separa ausencia de ficha rechazada aunque ambas generen E002', () => {
    const { indexes, graph } = load([employee('A', 'Ausente'), employee('B', name('C')),
      employee('C', '', { position: '' })])
    expect(graph.issues.filter(i => i.code === 'E002')).toHaveLength(2)
    expect(indexes.byName.has('ausente')).toBe(false)
    expect(indexes.byName.get('ficha c')?.[0].status).toBe('rejected')
    expect(indexes.relationsByRow.get(4)?.identity).toMatchObject({ reason: 'rejected' })
  })

  it('separa D y F y conserva cruces administrativos y áreas homónimas', () => {
    const root = employee('A', '')
    const { indexes, graph } = load([root, employee('B', name('A'), { division: 'Otro' }),
      employee('C', '', { divisionManager: name('A') })], [root.id])
    expect(indexes.byDivision.get('otro')?.[0].row).toBe(3)
    expect(indexes.areasByDivision.get('otro')?.get('area ficticia')).toHaveLength(1)
    expect(indexes.areasByDivision.get('sector ficticio')?.get('area ficticia')).toHaveLength(2)
    expect(indexes.divisionReferences.get('ficha a')?.[0].row).toBe(4)
    expect(indexes.directReferences.get('ficha a')?.[0].row).toBe(3)
    expect(indexes.relationsByRow.get(3)?.effective).toEqual({ kind: 'linked', managerId: root.id })
    expect(indexes.relationsByRow.get(4)?.effective.kind).toBe('unresolved')
    expect(graph.issues.some(i => i.code === 'E009')).toBe(true)
  })

  it.each([name('A'), name('B'), 'Fuera de la hoja'])('guarda la F declarada al aprobar y revocar raíz (%s)', manager => {
    const a = employee('A', manager)
    const sheet = process(workbook([a, employee('B', '')]))
    const before = reviewSheet(sheet, [])
    const approved = reviewSheet(sheet, [a.id])
    expect(approved.indexes.relationsByRow.get(4)).toMatchObject({
      approvalRequested: true, directManager: manager, effective: { kind: 'root' },
    })
    expect(sheet.trace.rows.get(4)?.cells.directManager.original).toBe(manager)
    expect(approved.graph.employees[0].managerId).toBeNull()
    expect(approved.graph.issues.some(i => i.code === 'E004')).toBe(manager === name('A'))
    expect(reviewSheet(sheet, [])).toEqual(before)
  })

  it('conserva la aprobación solicitada sin romper el ciclo ni incluir al subordinado en él', () => {
    const a = employee('A', name('B'))
    const { indexes, graph } = load([a, employee('B', name('A')), employee('C', name('B'))], [a.id])
    expect(graph.rootIds).toEqual([])
    expect(indexes.relationsByRow.get(2)).toMatchObject({ approvalRequested: true, effective: { kind: 'cycle' } })
    expect(indexes.relationsByRow.get(4)?.effective.kind).toBe('linked')
    expect(graph.employees.every(e => e.status === 'blocked')).toBe(true)
  })
})
