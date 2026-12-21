import { prerender } from 'react-dom/static'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import ELK from 'elkjs/lib/elk.bundled'
import { utils, write } from 'xlsx'
import { ChartCanvas } from '../src/components/ChartCanvas'
import App from '../src/App'
import OrganizationChart, { type ChartFilters } from '../src/components/OrganizationChart'
import { Review } from '../src/components/Review'
import { layoutOrganization } from '../src/layout/layoutOrganization'
import { importXlsx } from '../src/services/importXlsx'
import { reviewSheet } from '../src/services/review'
import { buildOrganizationView } from '../src/engine/organizationView'
import fixture from './fixtures/FTE_Casos_Prueba.json'
import { coordinators, teams } from './hybridCases'

it('usa las mismas posiciones y rutas híbridas en React Flow y en presentación', async () => {
  const model = await layoutOrganization(coordinators(teams, 3, 'mixed'), new ELK(), text => text.length * 8)
  for (const presentation of [false, true]) {
    const html = renderToStaticMarkup(<ChartCanvas model={model} presentation={presentation} />)
    for (const node of model.nodes) expect(html).toContain(`translate(${node.x}px,${node.y}px)`)
    for (const edge of model.edges) {
      const path = edge.points.map(({ x, y }, i) => `${i ? 'L' : 'M'}${x} ${y}`).join(' ')
      expect(html).toContain(`d="${path}"`)
    }
  }
})

it('limita la navegación principal a la carga, el validador y los organigramas', () => {
  const html = renderToStaticMarkup(<App />)
  const nav = html.match(/<nav.*?<\/nav>/)?.[0]
  expect(nav?.match(/<button/g)).toHaveLength(3)
  expect(nav).toContain('Cargar FTE')
  expect(nav).toContain('Validador FTE')
  expect(nav).toContain('Organigramas')
  expect(html).not.toMatch(/Validación|Exportación|Ver validación/)
})

function validSheet() {
  const { headers, rows } = fixture.cases.find(item => item.id === 'valid')!
  const book = utils.book_new()
  utils.book_append_sheet(book, utils.aoa_to_sheet([headers, ...rows]), 'FTE ficticio')
  const sheet = importXlsx(write(book, { type: 'array', bookType: 'xlsx' }))
  if (sheet.status !== 'processed') throw new Error('No se importó la hoja de prueba')
  return sheet
}

it('abre Por gerencia al entrar desde una carga sin raíces aprobadas', async () => {
  const noop = () => undefined
  const { prelude } = await prerender(<Review sheet={validSheet()} filename="Ficticio.xlsx" page="tree"
    navigate={noop} superiors={new Map()} changeSuperior={noop} />)
  const html = await new Response(prelude).text()
  expect(html).toContain('value="division" selected="">Por gerencia')
  expect(html).not.toMatch(/Configurar raíces corporativas|Ver incidencias del archivo/)
})

it('ofrece vistas locales y avisa si la selección de otro mes ya no es válida', () => {
  const sheet = validSheet()
  const { graph } = reviewSheet(sheet, [])
  const superiors = new Map([['direccion', 'ausente']])
  const noop = () => undefined
  const review = renderToStaticMarkup(<Review sheet={sheet} filename="Ficticio.xlsx" page="upload"
    navigate={noop} superiors={superiors} changeSuperior={noop} />)
  expect(review).toContain('Ver organigramas')
  expect(review).toContain('Ficticio.xlsx · Hoja FTE ficticio')
  expect(review).toContain('<details><summary>Ver incidencias del archivo</summary>')
  expect(review).toContain('Colaboradores<strong>13')
  expect(review).toContain('Divisiones<strong>3')
  expect(review).toContain('Áreas<strong>5')
  expect(review).toContain('ya no es válido')
  const filters = {
    kind: 'division' as const, selectedDivision: '', selectedArea: '', relative: true, direct: false, presentation: false,
  }
  const chart = (options: Partial<ChartFilters>) =>
    renderToStaticMarkup(<OrganizationChart graph={graph} filters={{ ...filters, ...options }} setFilters={noop}
      superiors={superiors} changeSuperior={noop}>Raíces corporativas</OrganizationChart>)
  const html = chart({})
  expect(html).toContain('<summary>Opciones avanzadas</summary>')
  expect(html).not.toContain('Configurar raíces corporativas')
  expect(html).toContain('Exportar PowerPoint (.pptx)')
  expect(html).toContain('Líder superior')
  expect(html).toContain('Confirmar cambio')
  expect(html).toContain('Restablecer líder')
  expect(html).toContain('ya no es un ancestro válido')
  expect(html).toMatch(/type="checkbox" checked=""/)
  expect(html).not.toMatch(/Otras incidencias generales|Ir a Validación/)
  const division = chart({ selectedDivision: 'Operaciones' })
  expect(division).not.toContain('Exportación deshabilitada')
  expect(division).toContain('Ver detalles')
  const area = chart({ kind: 'area', selectedDivision: 'Finanzas', selectedArea: 'Contabilidad' })
  expect(area).not.toMatch(/Configurar raíces corporativas|Líder superior/)
  for (const blocked of [chart({ kind: 'corporate' }), chart({ relative: false })]) {
    expect(blocked).toContain('Configurar raíces corporativas')
    expect(blocked).toContain('Estructura incompleta. Exportación deshabilitada.')
    expect(blocked).toMatch(/disabled="">Exportar PowerPoint/)
  }
})

it('representa el XLSX ficticio en React Flow con conectores y sin exponer identificadores', async () => {
  const sheet = validSheet()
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
