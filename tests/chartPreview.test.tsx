import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import ELK from 'elkjs/lib/elk.bundled'
import { utils, write } from 'xlsx'
import { ChartCanvas } from '../src/components/ChartCanvas'
import OrganizationChart from '../src/components/OrganizationChart'
import { Review } from '../src/components/Review'
import { layoutOrganization } from '../src/layout/layoutOrganization'
import { importXlsx } from '../src/services/importXlsx'
import { reviewSheet } from '../src/services/review'
import { buildOrganizationView } from '../src/engine/organizationView'
import fixture from './fixtures/FTE_Casos_Prueba.json'

it('ofrece vistas locales y avisa si la selección de otro mes ya no es válida', () => {
  const { headers, rows } = fixture.cases.find(item => item.id === 'valid')!
  const book = utils.book_new()
  utils.book_append_sheet(book, utils.aoa_to_sheet([headers, ...rows]), 'FTE ficticio')
  const sheet = importXlsx(write(book, { type: 'array', bookType: 'xlsx' }))
  if (sheet.status !== 'processed') throw new Error('No se importó la hoja de prueba')
  const { graph } = reviewSheet(sheet, [])
  const superiors = new Map([['direccion', 'ausente']])
  const noop = () => undefined
  const review = renderToStaticMarkup(<Review sheet={sheet} filename="Ficticio.xlsx" page="check"
    replace={noop} navigate={noop} superiors={superiors} changeSuperior={noop} />)
  expect(review).toContain('Ver gerencias y áreas')
  expect(review).toContain('ya no es válido')
  const html = renderToStaticMarkup(<OrganizationChart graph={graph} review={noop}
    superiors={superiors} changeSuperior={noop} />)
  expect(html).toContain('Líder superior')
  expect(html).toContain('Confirmar cambio')
  expect(html).toContain('Restablecer líder')
  expect(html).toContain('ya no es un ancestro válido')
  expect(html).toMatch(/type="checkbox" checked=""/)
  expect(html).toContain('Otras incidencias generales')
})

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
