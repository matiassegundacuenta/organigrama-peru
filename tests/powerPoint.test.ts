import ELK from 'elkjs/lib/elk.bundled'
import { expect, it } from 'vitest'
import { CFB, utils, write } from 'xlsx'
import { chartDesign } from '../src/config/chartDesign'
import { buildOrganizationView } from '../src/engine/organizationView'
import { createPowerPoint } from '../src/exporters/powerPoint'
import { layoutOrganization } from '../src/layout/layoutOrganization'
import { importXlsx } from '../src/services/importXlsx'
import { reviewSheet } from '../src/services/review'
import type { ViewOptions } from '../src/types/organizationView'
import type { VisualModel } from '../src/types/visualModel'
import fixture from './fixtures/FTE_Casos_Prueba.json'

const elk = new ELK()
const measure = (text: string) => text.length * 8
const title = 'Organigrama corporativo'
const regional = fixture.cases.find(item => item.id === 'functional-config')!.configuration!

async function layout(options: ViewOptions = { kind: 'corporate' }, id = 'valid',
  roots = fixture.defaultConfiguration.approvedRootIds) {
  const { headers, rows } = fixture.cases.find(item => item.id === id)!
  const book = utils.book_new()
  utils.book_append_sheet(book, utils.aoa_to_sheet([headers, ...rows]), 'FTE ficticio')
  const input = importXlsx(write(book, { type: 'array', bookType: 'xlsx' }))
  if (input.status !== 'processed') throw new Error('Falló la importación del ejemplo')
  const { graph } = reviewSheet(input, roots)
  const view = buildOrganizationView(graph, options, id === 'valid' ? { version: '1', ...regional } : undefined)
  return layoutOrganization(view, elk, measure)
}

async function readSlide(model: VisualModel, heading = title) {
  const result = createPowerPoint(model, heading, measure)
  if (!result.presentation) throw new Error(result.warning)
  // SheetJS permite leer las partes del ZIP en memoria sin otra dependencia.
  const bytes = await result.presentation.write({ outputType: 'nodebuffer' })
  const archive: { FullPaths: string[]; FileIndex: { content: Uint8Array }[] } = CFB.read(bytes, { type: 'buffer' })
  const paths = archive.FullPaths
  const xml = (path: string) => new TextDecoder().decode(archive.FileIndex[paths.indexOf('Root Entry/' + path)].content)
  expect(paths.filter(path => /\/slides\/slide\d+\.xml$/.test(path))).toHaveLength(1)
  expect(xml('ppt/presentation.xml')).toContain('<p:sldSz cx="12192000" cy="6858000"')
  return xml('ppt/slides/slide1.xml')
}

function bounds(shape: string) {
  const [, x, y, w, h] = shape.match(/<a:off x="(\d+)" y="(\d+)"\/><a:ext cx="(\d+)" cy="(\d+)"/)!.map(Number)
  return { x, y, w, h }
}

it('conserva cajas con texto nativo, colores, grupos y rutas sin exponer identificadores', async () => {
  const model = await layout()
  const before = structuredClone(model)
  const slide = await readSlide(model)
  expect(model).toEqual(before)
  expect(slide).toContain('<a:t>' + title + '</a:t>')
  expect(slide).toContain('13 colaboradores')
  expect(slide).toContain('3 personas')
  expect(slide).not.toMatch(/<p:pic|<a:stCxn|<a:endCxn|Ajustar|Pantalla completa|EXT-TEST|DNI/i)
  for (const id of model.nodes.flatMap(node => node.memberIds)) expect(slide).not.toContain(id)
  const shapes = slide.match(/<p:sp>.*?<\/p:sp>/gs)!
  const boxes = shapes.filter(shape => shape.includes('name="Caja '))
  const edges = shapes.filter(shape => /name="(Jerárquica|Funcional) /.test(shape))
  expect(boxes).toHaveLength(11)
  expect(edges).toHaveLength(10)
  const first = bounds(boxes[0])
  const scale = first.w / model.nodes[0].width
  // Tolerar el redondeo a EMU al convertir las coordenadas de cada forma.
  function checkPoint(x: number, y: number, point: { x: number; y: number }) {
    expect(Math.abs(x - first.x - scale * (point.x - model.nodes[0].x))).toBeLessThan(5)
    expect(Math.abs(y - first.y - scale * (point.y - model.nodes[0].y))).toBeLessThan(5)
  }
  const { colors, minFontPt } = chartDesign
  for (const color of [colors.frameBlue, colors.frameLight, colors.frameViolet, colors.leader, colors.group, colors.context]) {
    expect(slide).toContain(color.slice(1))
  }
  model.nodes.forEach((node, i) => {
    const { x, y, w, h } = bounds(boxes[i])
    checkPoint(x, y, node)
    expect(Math.abs(w - scale * node.width)).toBeLessThan(2)
    expect(Math.abs(h - scale * node.height)).toBeLessThan(2)
    expect(boxes[i]).toContain('<a:prstGeom prst="rect"')
    expect(boxes[i]).toContain('<p:txBody>')
    const rows = [...boxes[i].matchAll(/<a:t>(.*?)<\/a:t>/g)].map(match => match[1])
    expect(rows).toEqual([...node.title, ...node.subtitle, node.note].filter(Boolean))
    for (const [, size] of boxes[i].matchAll(/<a:rPr [^>]*sz="(\d+)"/g)) {
      expect(Number(size)).toBeGreaterThanOrEqual(minFontPt.body * 100)
    }
  })
  model.edges.forEach(({ points, type }, i) => {
    expect(edges[i]).toContain(colors[type].slice(1))
    expect(edges[i]).toContain(type === 'functional' ? 'val="sysDot"' : 'val="solid"')
    const { x, y, w, h } = bounds(edges[i])
    if (points.length === 2) {
      expect(edges[i]).toContain('prst="line"')
      checkPoint(x, y, points[0])
      checkPoint(x + w, y + h, points[1])
    } else {
      const path = [...edges[i].matchAll(/<a:pt x="(\d+)" y="(\d+)"/g)]
      expect(path).toHaveLength(points.length)
      path.forEach(([, dx, dy], j) => checkPoint(x + Number(dx), y + Number(dy), points[j]))
    }
  })
  // En LAYOUT_WIDE cada píxel del lienzo equivale a 9525 EMU.
  const { width, height, frame, margin } = chartDesign.slide
  for (const shape of [...edges, ...boxes]) {
    const { x, y, w, h } = bounds(shape)
    expect(Math.min(x, y, width * 9525 - x - w, height * 9525 - y - h)).toBeGreaterThanOrEqual((margin + frame) * 9525)
  }
})

it('exporta solo el área seleccionada y distingue el contexto del recuento', async () => {
  const model = await layout({ kind: 'area', division: 'Operaciones', area: 'Selección', reports: 'direct' })
  const heading = 'Organigrama de área · Selección · Operaciones · Reportes directos'
  const slide = await readSlide(model, heading)
  expect(slide).toContain(heading)
  expect(slide).toContain('<a:t>Contexto</a:t>')
  expect(slide).toContain(model.employeeCount + ' colaboradores')
  expect(slide).not.toContain('Jefatura externa')
})

it('exporta los niveles locales, el contexto y la división de origen sin aprobar raíces globales', async () => {
  const options = { kind: 'division', division: 'Operaciones' } as const
  const heading = 'Organigrama de gerencia · Operaciones'
  const plain = await readSlide(await layout(options, 'valid', []), heading)
  expect(plain).toContain('Persona Ficticia 06')
  expect(plain).not.toContain('Raíz Ficticia')
  const model = await layout({ ...options, superiorId: '00000001' }, 'valid', [])
  const slide = await readSlide(model, heading)
  for (const label of [heading, 'Raíz Ficticia', 'Contexto', 'División: Dirección', 'División: Finanzas',
    '6 colaboradores', 'Coordinadora Ficticia A', 'Analista', '2 personas']) expect(slide).toContain(label)
  expect(slide).not.toMatch(/Persona Ficticia 06|Gerente Ficticio B/)
  expect(model.nodes.find(n => n.quantity === 2)?.level).toBe(4)
})

it('exporta el área con un ciclo ajeno y bloquea esa misma área ante errores internos', async () => {
  const options = { kind: 'area', division: 'Operaciones', area: 'Selección' } as const
  const heading = 'Organigrama de área · Selección · Operaciones'
  const slide = await readSlide(await layout(options, 'cycle', []), heading)
  expect(slide).toContain('Persona Ficticia 06')
  expect(slide).toContain('4 colaboradores')
  for (const id of ['duplicate-id', 'missing-manager']) {
    const model = await layout(options, id, [])
    expect(model.incomplete).toBe(true)
    expect(createPowerPoint(model, heading, measure)).toEqual({ warning: expect.stringContaining('validación') })
  }
})

it.each(['cycle', 'duplicate-id', 'missing-manager'])('impide exportar la vista incompleta de %s', async id => {
  const model = await layout({ kind: 'corporate' }, id)
  expect(model.incomplete).toBe(true)
  expect(createPowerPoint(model, title, measure)).toEqual({ warning: expect.stringContaining('validación') })
})

it('advierte sin generar un archivo si la estructura o el título exceden el espacio legible', async () => {
  const model = await layout()
  for (const size of [{ width: 1380 }, { height: 690 }]) {
    expect(createPowerPoint({ ...model, ...size }, title, measure)).toEqual({ warning: expect.stringContaining('legible') })
  }
  expect(createPowerPoint(model, title.repeat(10), measure).presentation).toBeUndefined()
})
