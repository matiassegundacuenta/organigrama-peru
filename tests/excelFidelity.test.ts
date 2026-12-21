import { expect, it } from 'vitest'
import { CFB, read, utils, write } from 'xlsx'
import { importXlsx } from '../src/services/importXlsx'
import { fields, headers } from '../src/types/employee'
import { employee } from './provisionalCases'

interface TestPackage {
  FullPaths: string[]
}

const unpack = (data: ArrayBuffer): TestPackage => CFB.read(new Uint8Array(data), { type: 'array' })
const pack = (zip: TestPackage) => Uint8Array.from(CFB.write(zip, { type: 'buffer', fileType: 'zip' })).buffer
const tablePath = '/xl/tables/table1.xml'
const relPath = '/xl/worksheets/_rels/sheet2.xml.rels'
const xmlHeader = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'

// Solo fixture sintético. CE no genera tablas estructuradas ni rellenos personalizados.
function fixture() {
  const book = utils.book_new()
  const order = fields.toReversed()
  const data = [employee('A', 'Referencia ficticia', { id: '00000001' }), employee('B')]
  const sheet = utils.aoa_to_sheet([[], order.map(k => headers[k]), ...data.map(row => order.map(k => row[k]))])
  sheet.G4 = { t: 'n', v: 2, z: '00000000' }
  sheet.A4 = { t: 's', f: '"Cargo "&"B"', v: 'Cargo B' }
  sheet['!autofilter'] = { ref: 'A2:G4' }
  utils.book_append_sheet(book, sheet, 'Ficticio')
  const aux = utils.aoa_to_sheet([['Control sintético'], [], ['Clave', 'Valor'], ['X', 10]])
  aux['!merges'] = [utils.decode_range('A1:B1')]
  utils.book_append_sheet(book, aux, 'Auxiliar')
  const zip = unpack(write(book, { type: 'array', bookType: 'xlsx' }))
  function replace(path: string, edit: (xml: string) => string) {
    const part = CFB.find(zip, path)
    const xml = new TextDecoder().decode(part.content)
    const changed = edit(xml)
    expect(changed).not.toEqual(xml)
    part.content = new TextEncoder().encode(changed)
    part.size = part.content.length
  }
  function add(path: string, xml: string) {
    CFB.utils.cfb_add(zip, path, new TextEncoder().encode(xmlHeader + xml))
  }

  replace('/xl/styles.xml', xml => xml
    .replace('<fonts count="1">', '<fonts count="2">')
    .replace('</fonts>', '<font><b/><sz val="12"/><name val="Calibri"/></font></fonts>')
    .replace('<fills count="2">', '<fills count="3">')
    .replace('</fills>', '<fill><patternFill patternType="solid"><fgColor rgb="FFFFFF00"/></patternFill></fill></fills>')
    .replace('<cellXfs count="2">', '<cellXfs count="3">')
    .replace('</cellXfs>', '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFill="1" ' +
      'applyFont="1" applyAlignment="1"><alignment horizontal="center"/></xf></cellXfs>'))
  replace('/xl/worksheets/sheet1.xml', xml => xml.replace(/<c r="([A-G]3)"/g, '<c r="$1" s="2"'))
  replace('/[Content_Types].xml', xml => xml.replace('</Types>',
    '<Override PartName="/xl/tables/table1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.table+xml"/></Types>'))
  replace('/xl/worksheets/sheet2.xml', xml => xml.replace('</worksheet>',
    '<tableParts count="1"><tablePart r:id="rId1"/></tableParts></worksheet>'))
  add(relPath, '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/table" ' +
    'Target="../tables/table1.xml"/></Relationships>')
  add(tablePath, '<table xmlns="' + main + '" id="1" name="Control" displayName="Control" ref="A3:B4" totalsRowShown="0">' +
    '<autoFilter ref="A3:B4"/><tableColumns count="2"><tableColumn id="1" name="Clave"/>' +
    '<tableColumn id="2" name="Valor"/></tableColumns></table>')
  return pack(zip)
}

function observe(bytes: ArrayBuffer) {
  const book = read(bytes, { type: 'array', cellStyles: true, sheetStubs: true })
  const sheet = book.Sheets.Ficticio
  const fte = importXlsx(bytes)
  if (fte.status !== 'processed') throw new Error(fte.status)
  const zip = unpack(bytes)
  const styles = new TextDecoder().decode(CFB.find(zip, '/xl/styles.xml').content)
  return {
    names: book.SheetNames,
    rows: fte.rows.map(r => [r.row, ...fields.map(field => r.original[field])]),
    addresses: fields.map(field => fte.trace.headers[field].address),
    ids: [sheet.G3.v, sheet.G4.v, sheet.G4.z, sheet.G4.w],
    formula: [sheet.A4.f, sheet.A4.v],
    filter: sheet['!autofilter']?.ref,
    merged: book.Sheets.Auxiliar['!merges'],
    auxiliary: utils.sheet_to_json(book.Sheets.Auxiliar, { header: 1 }),
    regional: fte.rows.map(r => r.regional),
    centeredBold: styles.includes('<b/>') && styles.includes('horizontal="center"'),
    table: Boolean(CFB.find(zip, tablePath)),
    tableRelation: Boolean(CFB.find(zip, relPath)),
  }
}

it('caracteriza la pérdida de la marca regional y la tabla al regenerar el XLSX con CE 0.20.3', () => {
  const input = fixture()
  const before = observe(input)
  expect(before).toMatchObject({
    names: ['Ficticio', 'Auxiliar'], addresses: ['G2', 'F2', 'E2', 'D2', 'C2', 'B2', 'A2'],
    ids: ['00000001', 2, '00000000', '00000002'], formula: ['"Cargo "&"B"', 'Cargo B'],
    filter: 'A2:G4', merged: [utils.decode_range('A1:B1')],
    regional: [true, false], centeredBold: true, table: true, tableRelation: true,
  })
  const book = read(input, { type: 'array', cellStyles: true, sheetStubs: true })
  const rewritten = write(book, { type: 'array', bookType: 'xlsx', cellStyles: true })
  expect(observe(rewritten)).toEqual({
    ...before, regional: [false, false], centeredBold: false, table: false, tableRelation: false,
  })
})

it('reempaquetar las partes OOXML sin reescribirlas conserva su contenido exacto', () => {
  const input = fixture()
  const source = unpack(input)
  const repacked = pack(source)
  const copy = unpack(repacked)
  const files = (zip: TestPackage) => zip.FullPaths.filter(path => /\.(xml|rels)$/.test(path)).sort()
  expect(files(copy)).toEqual(files(source))
  for (const path of files(source)) {
    expect(CFB.find(copy, path).content).toEqual(CFB.find(source, path).content)
  }
  expect(observe(repacked)).toEqual(observe(input))
})

it('aísla un cambio de texto en A3 de la muestra sin regenerar estilos, relaciones ni tablas', () => {
  const input = fixture()
  const expected = observe(input)
  const zip = unpack(input)
  const part = CFB.find(zip, '/xl/worksheets/sheet1.xml')
  const xml = new TextDecoder().decode(part.content)
  // Exclusivo de esta muestra con texto literal. No es una edición general de OOXML.
  const before = '<c r="A3" s="2" t="str"><v>Puesto de prueba</v></c>'
  expect(xml).toContain(before)
  const changed = before.replace('Puesto de prueba', 'Puesto de ensayo')
  part.content = new TextEncoder().encode(xml.replace(before, changed))
  part.size = part.content.length
  expected.rows[0][fields.indexOf('position') + 1] = 'Puesto de ensayo'
  expect(observe(pack(zip))).toEqual(expected)
})
