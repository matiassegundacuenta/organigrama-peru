import { CFB, utils, write } from 'xlsx'
import { fields, headers, type Employee } from '../src/types/employee'

// SheetJS CE no escribe rellenos personalizados. Editar las partes OOXML del libro en memoria.
export function workbook(rows: Employee[], yellowCells?: RegExp): ArrayBuffer {
  const book = utils.book_new()
  const order = fields.toReversed()
  const data = [order.map(k => headers[k]), ...rows.map(e => order.map(k => e[k]))]
  utils.book_append_sheet(book, utils.aoa_to_sheet([[], [], ...data.map(row => ['Extra', ...row])]), 'Simulación')
  const bytes = write(book, { type: 'array', bookType: 'xlsx' })
  if (!yellowCells) return bytes
  const zip = CFB.read(new Uint8Array(bytes), { type: 'array' })
  function change(path: string, update: (xml: string) => string) {
    const part: { content: Uint8Array; size: number } = CFB.find(zip, path)
    part.content = new TextEncoder().encode(update(new TextDecoder().decode(part.content)))
    part.size = part.content.length
  }
  change('/xl/styles.xml', xml => xml
    .replace('<color theme="1"/>', '<color rgb="FFFFFF00"/>')
    .replace('<fills count="2">', '<fills count="3">')
    .replace('</fills>', '<fill><patternFill patternType="solid"><fgColor rgb="FFFFFF00"/></patternFill></fill></fills>')
    .replace('<cellXfs count="1">', '<cellXfs count="2">')
    .replace('</cellXfs>', '<xf numFmtId="0" fontId="0" fillId="2" borderId="0" xfId="0" applyFill="1"/></cellXfs>'))
  change('/xl/worksheets/sheet1.xml', xml =>
    xml.replace(yellowCells, '<c r="$1" s="1"'))
  const result: Uint8Array = CFB.write(zip, { type: 'buffer', fileType: 'zip' })
  return Uint8Array.from(result).buffer
}
