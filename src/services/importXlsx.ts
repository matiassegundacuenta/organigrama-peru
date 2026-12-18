import { read, utils } from 'xlsx'
import type { WorkBook, WorkSheet } from 'xlsx'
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

function inspectSheet(sheet: string, worksheet: WorkSheet) {
  // Recorrer únicamente celdas existentes evita materializar rangos vacíos.
  const rows = new Map<number, Map<number, string>>()
  for (const address of Object.keys(worksheet)) {
    if (address.startsWith('!')) continue
    const cell = worksheet[address]
    if (!cell || cell.t === 'e' || cell.v == null) continue
    const value = utils.format_cell(cell)
    const { r, c } = utils.decode_cell(address)
    const cells = rows.get(r + 1) ?? new Map<number, string>()
    cells.set(c, value)
    rows.set(r + 1, cells)
  }

  const numbers = [...rows.keys()]
    .filter(row => [...rows.get(row)!.values()].some(value => value.trim()))
    .sort((a, b) => a - b)
  const headerRow = numbers.shift() ?? 1
  const labels = [...(rows.get(headerRow) ?? [])]
  const columns = new Map<EmployeeField, number>()
  const issues: ValidationIssue[] = []
  for (const field of fields) {
    const label = normalizeText(headers[field])
    const matches = labels.filter(([, value]) => normalizeText(value) === label)
    if (matches.length === 1) {
      columns.set(field, matches[0][0])
    } else {
      issues.push({
        code: 'E006', field, row: headerRow, severity: 'error', status: 'rejected',
        description: `Encabezado ${matches.length ? 'repetido' : 'ausente'} (${headers[field]}).`,
      })
    }
  }
  function readRows() {
    let partial = 0, unknown = 0
    const records = numbers.map(row => {
      const signals = fields.map(field => {
        const address = utils.encode_cell({ r: row - 1, c: columns.get(field)! })
        return fillSignal(worksheet[address]?.s)
      })
      const regional = signals.every(value => value === 'yellow')
      if (!regional && signals.includes('yellow')) partial++
      else if (signals.includes('unknown')) unknown++
      return { row, regional, original: mapFields(field => rows.get(row)?.get(columns.get(field)!) ?? '') }
    })
    const styleWarning = partial || unknown
      ? `Señal regional sin confirmar. Filas con amarillo parcial: ${partial}. Filas con estilos sin interpretar: ${unknown}. Revise los siete campos.`
      : undefined
    return { records, styleWarning }
  }
  return { sheet, issues, readRows }
}

export function importXlsx(buffer: ArrayBuffer, options: ImportOptions = {}): ImportResult {
  // SheetJS también interpreta texto plano como una hoja de cálculo.
  const bytes = new Uint8Array(buffer)
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) return { status: 'invalid-file' }
  let workbook: WorkBook
  try {
    workbook = read(bytes, { type: 'array', cellHTML: false, cellStyles: true, sheetStubs: true })
  } catch {
    // Si falla la lectura de estilos, conservar los valores e informar la limitación.
    try {
      workbook = read(bytes, { type: 'array', cellHTML: false })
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
    .map(name => inspectSheet(name, workbook.Sheets[name]))
  const compatible = candidates.filter(candidate => !candidate.issues.length)
  if (!compatible.length) {
    return {
      status: 'invalid-headers',
      sheets: candidates.map(({ sheet, issues }) => ({ sheet, issues })),
    }
  }
  if (compatible.length > 1) {
    return { status: 'selection-required', sheets: compatible.map(item => item.sheet) }
  }
  const selected = compatible[0]
  const { records, styleWarning } = selected.readRows()
  return {
    status: 'processed',
    sheet: selected.sheet, styleWarning,
    ...validateEmployees(records, options.approvedRootIds),
  }
}
