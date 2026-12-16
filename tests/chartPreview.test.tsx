import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import ELK from 'elkjs/lib/elk.bundled'
import { utils, write } from 'xlsx'
import { ChartCanvas } from '../src/components/ChartCanvas'
import { layoutOrganization } from '../src/layout/layoutOrganization'
import { importXlsx } from '../src/services/importXlsx'
import { reviewSheet } from '../src/services/review'
import { buildOrganizationView } from '../src/engine/organizationView'
import fixture from './fixtures/FTE_Casos_Prueba.json'

it('representa el XLSX ficticio en React Flow con conectores y sin exponer identificadores', async () => {
  const { headers, rows } = fixture.cases.find(item => item.id === 'valid')!
  const book = utils.book_new()
  utils.book_append_sheet(book, utils.aoa_to_sheet([headers, ...rows]), 'FTE ficticio')
  const sheet = importXlsx(write(book, { type: 'array', bookType: 'xlsx' }))
  if (sheet.status !== 'processed') throw new Error('No se importó la hoja de prueba')
  const { graph } = reviewSheet(sheet, fixture.defaultConfiguration.approvedRootIds)
  const elk = new ELK()
  const regional = fixture.cases.find(c => c.id === 'functional-config')!.configuration!
  const view = buildOrganizationView(graph, { kind: 'corporate' }, { version: '1', ...regional })
  const model = await layoutOrganization(view, elk, text => text.length * 8)
  const html = renderToStaticMarkup(<ChartCanvas model={model} />)
  expect(html.match(/class="chart-box /g)).toHaveLength(11)
  expect(html.match(/react-flow__edge-path hierarchical/g)).toHaveLength(9)
  expect(html.match(/react-flow__edge-path functional/g)).toHaveLength(1)
  expect(html).toContain('3 personas')
  expect(html).toContain('Ajustar a pantalla')
  expect(html.match(/chart-box leader/g)).toHaveLength(1)
  const slide = renderToStaticMarkup(<ChartCanvas model={model} presentation />)
  expect(slide).not.toContain('Ajustar a pantalla')
  expect(slide.match(/class="chart-box /g)).toHaveLength(model.nodes.length)
  expect(slide.match(/react-flow__edge-path functional/g)).toHaveLength(1)
  for (const employee of graph.employees) {
    expect(html).not.toContain(employee.id)
    if (employee.level! >= 4) expect(html).not.toContain(employee.original.fullName)
  }
})
