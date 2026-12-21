import { read, utils } from 'xlsx'
import type { CellObject, WorkBook } from 'xlsx'
import { cellReader } from './formulaCache'
import type { CellReading, HeaderRef, RowTrace, SheetTrace } from '../types/fteValidation'
import { mapFields, normalizeText, validateEmployees } from '../engine/validation'
import { fields, headers } from '../types/employee'
import type { EmployeeField, ImportResult, ValidationIssue } from '../types/employee'

interface ImportOptions {
  sheet?: string
  approvedRootIds?: readonly string[]
}

interface CellFill {
  patternType?: string
  fgColor?: { rgb?: string }
}

function fillSignal(style?: CellFill) {
  if (!style?.patternType) return 'unknown'
  if (style.patternType === 'none') return 'none'
  if (style.patternType !== 'solid') return 'unknown'
  const rgb = style.fgColor?.rgb
  if (!rgb || !/^(?:[a-f\d]{2})?[a-f\d]{6}$/i.test(rgb)) return 'unknown'
  return rgb.slice(-6).toUpperCase() === 'FFFF00' ? 'yellow' : 'none'
}

function inspectSheet(sheet: string, book: WorkBook) {
  const worksheet = book.Sheets[sheet]
  const readState = cellReader(book, sheet)
  // Recorrer únicamente celdas existentes evita materializar rangos vacíos.
  const rows = new Map<number, Map<number, string>>()
  const specialCells = new Map<number, Set<number>>()
  for (const address of Object.keys(worksheet)) {
    if (address.startsWith('!')) continue
    const cell: CellObject | undefined = worksheet[address]
    if (!cell) continue
    const { r, c } = utils.decode_cell(address)
    if (cell.t === 'e' || (cell.f !== undefined && !cell.v)) {
      const columns = specialCells.get(r + 1) ?? new Set<number>()
      columns.add(c)
      specialCells.set(r + 1, columns)
    }
    if (cell.t === 'e' || cell.v == null) continue
    const value = utils.format_cell(cell)
    const cells = rows.get(r + 1) ?? new Map<number, string>()
    cells.set(c, value)
    rows.set(r + 1, cells)
  }

  const numbers = [...rows.keys()]
    .filter(row => [...rows.get(row)!.values()].some(value => value.trim()))
    .sort((a, b) => a - b)
  const headerRow = numbers.shift() ?? 1
  function reading(row: number, column: string, original: string, normalized: string): CellReading {
    const address = column + row
    const cell: CellObject | undefined = worksheet[address]
    const style: CellFill | undefined = cell?.s
    const state = readState(cell, address)
    return {
      sheet, row, column, address, state, original, normalized,
      rawValue: state === 'formula-uncached' ? undefined : cell?.v,
      formula: cell?.f, numberFormat: cell?.z?.toString(),
      fill: { signal: fillSignal(style), pattern: style?.patternType, rgb: style?.fgColor?.rgb },
      error: state === 'error'
        ? { text: cell?.w, code: typeof cell?.v === 'number' ? cell.v : undefined }
        : undefined,
    }
  }
  const labels = rows.get(headerRow)
  const headerColumns = new Set([...(labels?.keys() ?? []), ...(specialCells.get(headerRow) ?? [])])
  const headerRefs: HeaderRef[] = [...headerColumns].sort((a, b) => a - b).map(c => {
    const original = labels?.get(c) ?? ''
    return reading(headerRow, utils.encode_col(c), original, normalizeText(original))
  })
  const columns = new Map<EmployeeField, number>()
  const mapped = {} as SheetTrace['headers']
  const issues: ValidationIssue[] = []
  for (const field of fields) {
    const label = normalizeText(headers[field])
    const matches = headerRefs.filter(header => header.normalized === label)
    if (matches.length === 1) {
      mapped[field] = matches[0]
      columns.set(field, utils.decode_col(matches[0].column))
    } else {
      issues.push({
        code: 'E006', field, row: headerRow, severity: 'error', status: 'rejected',
        description: `Encabezado ${matches.length ? 'repetido' : 'ausente'} (${headers[field]}).`,
      })
    }
  }
  function readRows(styleRead: SheetTrace['styleRead'], roots?: readonly string[]) {
    const traces = new Map<number, RowTrace>()
    let partial = 0, unknown = 0
    const records = numbers.map(row => ({
      row, original: mapFields(field => rows.get(row)?.get(columns.get(field)!) ?? ''),
    }))
    const validation = validateEmployees(records, roots)
    const validated = new Map(validation.rows.map(record => [record.row, record]))
    const dataRows = new Set(numbers)
    const allRows = [...numbers]
    for (const [row, affected] of specialCells) {
      if (row !== headerRow && !dataRows.has(row) && fields.some(field => affected.has(columns.get(field)!))) {
        allRows.push(row)
      }
    }
    if (allRows.length !== numbers.length) allRows.sort((a, b) => a - b)
    for (const row of allRows) {
      const record = validated.get(row)
      const cells = {} as RowTrace['cells']
      for (const field of fields) {
        const header = mapped[field]
        const original = rows.get(row)?.get(columns.get(field)!) ?? ''
        cells[field] = { field, header, ...reading(row, header.column, original, record?.normalized[field] ?? '') }
      }
      const signals = fields.map(field => cells[field].fill.signal)
      const regional = signals.every(value => value === 'yellow')
      if (record) record.regional = regional
      if (record || fields.some(field => cells[field].state === 'error' || cells[field].formula !== undefined)) {
        traces.set(row, { row, cells, regional, status: record?.status ?? 'evidence-only' })
      }
      // V2 solo contabiliza avisos de estilo de filas con texto legible.
      if (!dataRows.has(row)) continue
      if (!regional && signals.includes('yellow')) partial++
      else if (signals.includes('unknown')) unknown++
    }
    const styleWarning = partial || unknown
      ? `Señal regional sin confirmar. Filas con amarillo parcial: ${partial}. Filas con estilos sin interpretar: ${unknown}. Revise los siete campos.`
      : undefined
    return { ...validation, styleWarning, trace: { sheet, headerRow, headers: mapped, styleRead, rows: traces } }
  }
  return { sheet, issues, readRows, headers: headerRefs }
}

export interface SheetSelection {
  status: 'selection-required'
  sheets: string[]
  select: (name: string) => ImportResult
}

/** La sesión conserva el libro ya abierto únicamente si debe permitir cambiar de hoja. */
export function openXlsx(buffer: ArrayBuffer, options: ImportOptions = {}):
  Exclude<ImportResult, { status: 'selection-required' }> | SheetSelection {
  // SheetJS también interpreta texto plano como una hoja de cálculo.
  const bytes = new Uint8Array(buffer)
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) return { status: 'invalid-file' }
  let workbook: WorkBook
  let styleRead: SheetTrace['styleRead'] = 'requested'
  try {
    workbook = read(bytes, { type: 'array', cellHTML: false, cellStyles: true, sheetStubs: true, bookFiles: true })
  } catch {
    // Si falla la lectura de estilos, conservar los valores e informar la limitación.
    try {
      styleRead = 'fallback'
      workbook = read(bytes, { type: 'array', cellHTML: false, bookFiles: true, sheetStubs: true })
    } catch {
      return { status: 'invalid-file' }
    }
  }
  const names = workbook.SheetNames
  if (!names.length) return { status: 'invalid-file' }
  if (options.sheet !== undefined && !names.includes(options.sheet)) {
    return { status: 'unknown-sheet' }
  }
  const candidates = names
    .filter(name => options.sheet === undefined || name === options.sheet)
    .map(name => inspectSheet(name, workbook))
  const compatible = candidates.filter(candidate => !candidate.issues.length)
  if (!compatible.length) {
    return {
      status: 'invalid-headers',
      sheets: candidates.map(({ sheet, issues, headers }) => ({ sheet, issues, headers })),
    }
  }
  function select(name: string): Exclude<ImportResult, { status: 'selection-required' }> {
    const selected = compatible.find(item => item.sheet === name)
    if (!selected) return { status: 'unknown-sheet' }
    return {
      status: 'processed', sheet: selected.sheet,
      ...selected.readRows(styleRead, options.approvedRootIds),
    }
  }
  if (compatible.length > 1) {
    return { status: 'selection-required', sheets: compatible.map(item => item.sheet), select }
  }
  return select(compatible[0].sheet)
}

export function importXlsx(buffer: ArrayBuffer, options: ImportOptions = {}): ImportResult {
  const result = openXlsx(buffer, options)
  return result.status === 'selection-required' ? { status: result.status, sheets: result.sheets } : result
}
