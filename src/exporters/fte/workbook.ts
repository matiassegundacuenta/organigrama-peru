import { CFB, utils } from 'xlsx'

interface ReportSheet {
  name: string
  headers: string[]
  widths: number[]
  rows: string[][]
}

const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const office = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const relationships = 'http://schemas.openxmlformats.org/package/2006/relationships'
const types = 'application/vnd.openxmlformats-officedocument.spreadsheetml.'

const styles = `<styleSheet xmlns="${main}">
  <fonts count="3">
    <font><sz val="11"/><color rgb="FF253E5E"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FF163B69"/><name val="Calibri"/></font>
  </fonts>
  <fills count="5">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    ${['15365C', 'FFFFFF', 'EFF5FD'].map(rgb =>
      '<fill><patternFill patternType="solid"><fgColor rgb="FF' + rgb + '"/><bgColor indexed="64"/></patternFill></fill>').join('')}
  </fills>
  <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="6">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    ${[[1, 2], [0, 3], [2, 3], [0, 4], [2, 4]].map(([font, fill]) =>
      `<xf numFmtId="0" fontId="${font}" fillId="${fill}" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1">
        <alignment vertical="center" horizontal="left" indent="1" wrapText="1"/>
      </xf>`).join('')}
  </cellXfs>
  <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`

function literal(value: string) {
  if (value.length > 32767) throw new Error('Texto demasiado largo para una celda de Excel.')
  return value.replace(/_x[\da-f]{4}_/gi, token => '_x005F_' + token.slice(1))
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replace(/\p{Cc}/gu, char => char === '\n' ? char : ' ')
}

function worksheet({ headers, widths, rows }: ReportSheet) {
  if (rows.length >= 1048576) throw new Error('Se superó el límite de filas de Excel.')
  const ref = 'A1:' + utils.encode_col(headers.length - 1) + (rows.length + 1)
  const cols = widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
  function row(values: string[], n: number) {
    const base = n % 2 ? 4 : 2
    let lines = 1
    const cells = values.map((text, i) => {
      const style = n === 1 ? 1 : base + Number(i === 0)
      const width = Math.floor((widths[i] - 4) * 0.85)
      lines = Math.max(lines, text.split('\n').reduce((sum, s) => sum + Math.max(1, Math.ceil(s.length / width)), 0))
      // inlineStr mantiene como texto los nombres que empiezan por signos de fórmula.
      return `<c r="${utils.encode_col(i)}${n}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${literal(text)}</t></is></c>`
    })
    const height = n === 1 ? 42 : Math.min(409, Math.max(34, lines * 17 + 12))
    return `<row r="${n}" ht="${height}" customHeight="1">${cells.join('')}</row>`
  }
  return `<worksheet xmlns="${main}">
    <dimension ref="${ref}"/>
    <sheetViews><sheetView workbookViewId="0" showGridLines="0">
      <pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>
      <selection pane="bottomLeft" activeCell="A2" sqref="A2"/>
    </sheetView></sheetViews>
    <cols>${cols.join('')}</cols>
    <sheetData>${row(headers, 1)}${rows.map((values, i) => row(values, i + 2)).join('')}</sheetData>
    <autoFilter ref="${ref}"/>
  </worksheet>`
}

// Paquete nuevo y mínimo. No se recibe ningún archivo de origen ni se copian sus partes.
export function createReport(sheets: [ReportSheet, ReportSheet]) {
  const zip = CFB.utils.cfb_new()
  const encoder = new TextEncoder()
  function add(path: string, xml: string) {
    CFB.utils.cfb_add(zip, '/' + path, encoder.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' + xml))
  }
  add('[Content_Types].xml', `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
    <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
    <Default Extension="xml" ContentType="application/xml"/>
    <Override PartName="/xl/workbook.xml" ContentType="${types}sheet.main+xml"/>
    <Override PartName="/xl/styles.xml" ContentType="${types}styles+xml"/>
    ${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${types}worksheet+xml"/>`).join('')}
  </Types>`)
  add('_rels/.rels', `<Relationships xmlns="${relationships}">
    <Relationship Id="rId1" Type="${office}/officeDocument" Target="xl/workbook.xml"/>
  </Relationships>`)
  add('xl/workbook.xml', `<workbook xmlns="${main}" xmlns:r="${office}"><sheets>
    ${sheets.map((s, i) => `<sheet name="${s.name}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}
  </sheets></workbook>`)
  add('xl/_rels/workbook.xml.rels', `<Relationships xmlns="${relationships}">
    ${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${office}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}
    <Relationship Id="rId3" Type="${office}/styles" Target="styles.xml"/>
  </Relationships>`)
  add('xl/styles.xml', styles)
  sheets.forEach((s, i) => add('xl/worksheets/sheet' + (i + 1) + '.xml', worksheet(s)))
  return Uint8Array.from(CFB.write(zip, { type: 'buffer', fileType: 'zip', compression: true })).buffer
}
