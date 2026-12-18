import { CFB } from 'xlsx'
import { expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import ELK from 'elkjs/lib/elk.bundled'
import { ChartCanvas } from '../src/components/ChartCanvas'
import { importXlsx } from '../src/services/importXlsx'
import { reviewSheet } from '../src/services/review'
import { buildOrganizationView } from '../src/engine/organizationView'
import { layoutOrganization } from '../src/layout/layoutOrganization'
import { createPowerPoint } from '../src/exporters/powerPoint'
import { workbook } from './styledWorkbook'
import { division, employee, leaderName, name } from './provisionalCases'

it.each([false, true])('lee estilos XLSX, respeta ámbito, agrupación y XML (estilos %s)', async styled => {
  const rows = [employee('L', 'Superior', { fullName: leaderName }), employee('B', leaderName, { division: 'Otra' }),
    employee('C', name('B')), employee('D', name('C')), employee('E', name('C')), employee('F', name('C'))]
  const sheet = importXlsx(workbook(rows, styled ? /<c r="([B-H][3457]|B8)"/g : undefined))
  if (sheet.status !== 'processed') throw new Error(sheet.status)
  expect(sheet.rows.map(row => row.regional)).toEqual([styled, styled, false, styled, false, false])
  if (styled) expect(sheet.styleWarning).toContain('Filas con amarillo parcial: 1')
  const { graph } = reviewSheet(sheet, [employee('L').id])
  const view = buildOrganizationView(graph, division)
  expect(view.incomplete).toBe(false)
  expect(view.nodes.filter(n => n.kind === 'group').map(n => n.quantity)).toEqual(styled ? [1, 2] : [3])
  expect(view.connections.every(e => e.line === 'solid')).toBe(true)
  const measure = (t: string) => t.length * 8
  const model = await layoutOrganization(view, new ELK(), measure)
  const html = renderToStaticMarkup(<ChartCanvas model={model} />)
  expect(html.includes('Contexto · Regional')).toBe(styled)
  expect(html.includes('aria-label="Ficha B')).toBe(true)
  expect(model.nodes.every(n => !n.id.includes('ID-TEST-'))).toBe(true)
  expect(model.footer?.includes('Amarillo = regional')).toBe(styled)
  const { presentation } = createPowerPoint(model, 'Prueba', measure)
  expect(presentation).toBeDefined()
  const zip = CFB.read(await presentation!.write({ outputType: 'nodebuffer' }), { type: 'buffer' })
  const xml = new TextDecoder().decode(CFB.find(zip, '/ppt/slides/slide1.xml').content)
  expect(xml.includes('F5D76E')).toBe(styled)
  expect(xml).toContain('929292')
  expect(xml).not.toContain('sysDot')
  for (const part of zip.FileIndex as { content?: Uint8Array }[]) {
    if (part.content) expect(new TextDecoder().decode(part.content)).not.toMatch(/ID-TEST-|DNI|<p:pic/i)
  }
})

it('avisa sin rechazar datos si el libro no expone estilos', () => {
  const bytes = workbook([employee('A')])
  const zip = CFB.read(new Uint8Array(bytes), { type: 'array' })
  CFB.utils.cfb_del(zip, '/xl/styles.xml')
  for (const path of ['/[Content_Types].xml', '/xl/_rels/workbook.xml.rels']) {
    const part: { content: Uint8Array; size: number } = CFB.find(zip, path)
    const xml = new TextDecoder().decode(part.content).replace(/<[^<>]*styles\.xml[^<>]*\/>/g, '')
    part.content = new TextEncoder().encode(xml)
    part.size = part.content.length
  }
  const result: Uint8Array = CFB.write(zip, { type: 'buffer', fileType: 'zip' })
  const sheet = importXlsx(Uint8Array.from(result).buffer)
  if (sheet.status !== 'processed') throw new Error(sheet.status)
  expect(sheet.rows).toHaveLength(1)
  expect(sheet.styleWarning).toContain('sin interpretar: 1')
  expect(sheet.rows[0].regional).toBe(false)
})
