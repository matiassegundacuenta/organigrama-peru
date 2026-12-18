import ELK from 'elkjs/lib/elk.bundled'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { PowerPointButton } from '../src/components/OrganizationChart'
import { CFB, utils, write } from 'xlsx'
import { chartDesign } from '../src/config/chartDesign'
import { buildOrganizationView } from '../src/engine/organizationView'
import { createPowerPoint } from '../src/exporters/powerPoint'
import { powerPointLayout } from '../src/exporters/powerPointLayout'
import { layoutHorizontal, layoutOrganization } from '../src/layout/layoutOrganization'
import { importXlsx } from '../src/services/importXlsx'
import { reviewSheet } from '../src/services/review'
import type { ViewOptions } from '../src/types/organizationView'
import type { VisualModel } from '../src/types/visualModel'
import fixture from './fixtures/FTE_Casos_Prueba.json'
import { coordinators, direct, teams } from './hybridCases'
import { scenario, scenarios } from './distributionCases'
import { geometry } from './distributionMetrics'
import { division, leaderName, load, team } from './provisionalCases'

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

async function readSlide(model: VisualModel, heading = title, extended = false) {
  const result = createPowerPoint(model, heading, measure)
  if (!result.presentation) throw new Error(result.warning)
  // SheetJS permite leer las partes del ZIP en memoria sin otra dependencia.
  const bytes = await result.presentation.write({ outputType: 'nodebuffer' })
  const archive: { FullPaths: string[]; FileIndex: { content: Uint8Array }[] } = CFB.read(bytes, { type: 'buffer' })
  const paths = archive.FullPaths
  const xml = (path: string) => new TextDecoder().decode(archive.FileIndex[paths.indexOf('Root Entry/' + path)].content)
  expect(paths.filter(path => /\/slides\/slide\d+\.xml$/.test(path))).toHaveLength(1)
  const presentation = xml('ppt/presentation.xml')
  expect(presentation).toContain(extended ? '<p:sldSz cx="51206400" cy="28803600"' : '<p:sldSz cx="12192000" cy="6858000"')
  const slideId = presentation.match(/<p:sldId [^>]*r:id="([^"]+)"/)![1]
  const relationship = xml('ppt/_rels/presentation.xml.rels').match(new RegExp('<Relationship [^>]*Id="' + slideId + '"[^>]*>'))![0]
  expect(relationship).toContain('Target="slides/slide1.xml"')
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
  expect(model.employeeCount).toBe(1)
  expect(slide).toContain('1 colaborador')
  expect(slide).not.toMatch(/Jefatura externa|Contexto externo/)
})

it('exporta los niveles locales, el contexto y la división de origen sin aprobar raíces globales', async () => {
  const options = { kind: 'division', division: 'Operaciones' } as const
  const heading = 'Organigrama de gerencia · Operaciones'
  const plain = await readSlide(await layout(options, 'valid', []), heading)
  expect(plain).toContain('Persona Ficticia 06')
  expect(plain).not.toContain('Raíz Ficticia')
  const model = await layout({ ...options, superiorId: '00000001' }, 'valid', [])
  const slide = await readSlide(model, heading)
  for (const label of [heading, 'Raíz Ficticia', 'Contexto', 'División: Dirección', '5 colaboradores',
    'Coordinadora Ficticia A', 'Analista', 'Persona Ficticia 06']) expect(slide).toContain(label)
  expect(slide).not.toMatch(/División: Finanzas|Gerente Ficticio B/)
  expect(model.nodes.find(n => n.memberIds.includes('00000006'))?.level).toBe(3)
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

const notice = 'El organigrama se ajustará a una sola diapositiva. Algunos textos podrían verse pequeños. Puedes utilizar el zoom de PowerPoint para visualizarlos.'

it('avisa y exporta la estructura o el título por debajo del umbral de legibilidad', async () => {
  const model = await layout()
  expect(createPowerPoint(model, title, measure).warning).toBeUndefined()
  for (const size of [{ width: 1380 }, { height: 690 }]) {
    const result = createPowerPoint({ ...model, ...size }, title, measure)
    expect(result.warning).toBe(notice)
    expect(result.presentation).toBeDefined()
  }
  const longTitle = title.repeat(10)
  expect(createPowerPoint(model, longTitle, measure).warning).toBe(notice)
  expect(await readSlide(model, longTitle)).toContain(longTitle)
})

function tree(branches: number, levels: number): VisualModel {
  const nodes: VisualModel['nodes'] = []
  const edges: VisualModel['edges'] = []
  const width = 256 * branches ** (levels - 1)
  for (let row = 0; row < levels; row++) {
    const count = branches ** row
    for (let i = 0; i < count; i++) {
      const id = row + '-' + i
      const center = (i + 0.5) * width / count
      const y = 12 + row * 128
      nodes.push({
        id, kind: 'person', isLeader: !row, memberIds: [id], quantity: 1, level: row + 1,
        corporateLevel: row + 1, status: 'valid', title: ['Caja ' + id], subtitle: ['Cargo'],
        note: 'División: Prueba', width: 224, height: 91, x: center - 112, y,
      })
      if (!row) continue
      const parent = Math.floor(i / branches)
      const x = (parent + 0.5) * width * branches / count
      edges.push({
        id, source: (row - 1) + '-' + parent, target: id, connections: [],
        type: i % 3 ? 'hierarchical' : 'functional',
        points: [{ x, y: y - 37 }, { x, y: y - 20 }, { x: center, y: y - 20 }, { x: center, y }],
      })
    }
  }
  return { nodes, edges, width, height: levels * 128 - 13, employeeCount: nodes.length, incomplete: false }
}

it.each([
  ['pequeño', 2, 2, false, false],
  ['mediano', 2, 4, true, false],
  ['muy ancho', 120, 2, true, true],
  ['profundo', 1, 100, true, true],
  ['ramificado', 4, 4, true, true],
] as const)('ajusta el árbol %s en una diapositiva editable', async (_, branches, levels, small, extended) => {
  const model = tree(branches, levels)
  expect(createPowerPoint(model, title, measure).warning).toBe(small ? notice : undefined)
  const xml = await readSlide(model, title, extended)
  expect(xml).not.toMatch(/NaN|Infinity|<p:pic/)
  const shapes = xml.match(/<p:sp>.*?<\/p:sp>/gs)!
  const boxes = shapes.filter(shape => shape.includes('name="Caja '))
  const edges = shapes.filter(shape => /name="(Jerárquica|Funcional) /.test(shape))
  expect(boxes).toHaveLength(model.nodes.length)
  expect(edges).toHaveLength(model.edges.length)
  const unit = extended ? 40005 : 9525
  const scale = unit * Math.min(1222 / model.width, 605 / model.height, 1.25)
  const x0 = (1280 * unit - scale * model.width) / 2
  const y0 = 65 * unit + (605 * unit - scale * model.height) / 2
  for (const shape of [...boxes, ...edges]) {
    const { x, y, w, h } = bounds(shape)
    expect(x).toBeGreaterThanOrEqual(29 * unit)
    expect(y).toBeGreaterThanOrEqual(65 * unit)
    expect(x + w).toBeLessThanOrEqual(1251 * unit)
    expect(y + h).toBeLessThanOrEqual(670 * unit)
  }
  boxes.forEach((shape, i) => {
    const node = model.nodes[i]
    const { x, y, w, h } = bounds(shape)
    expect(Math.abs(x - x0 - node.x * scale)).toBeLessThan(1)
    expect(Math.abs(y - y0 - node.y * scale)).toBeLessThan(1)
    expect(Math.abs(w - node.width * scale)).toBeLessThan(1)
    expect(Math.abs(h - node.height * scale)).toBeLessThan(1)
    expect(shape).toContain('typeface="Arial"')
    expect(shape).toContain('<a:t>' + node.title[0] + '</a:t>')
    expect(shape).toContain('<a:t>' + node.note + '</a:t>')
    const sizes = [...shape.matchAll(/<a:rPr [^>]*sz="(\d+)"/g)].map(match => Number(match[1]))
    expect(sizes).toEqual([16, 15, 13].map(px => Math.round(px * scale / 127)))
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(100)
    expect(shape).toContain('lIns="' + Math.round(12 * scale) + '"')
    expect(shape).toContain('tIns="' + Math.round(14 * scale) + '"')
  })
  edges.forEach((shape, i) => {
    const { type, points } = model.edges[i]
    expect(shape).toContain(type === 'functional' ? 'val="sysDot"' : 'val="solid"')
    expect(shape).toContain('<a:ln w="' + Math.round(chartDesign.line[type] * scale) + '"')
    const { x, y, w, h } = bounds(shape)
    if (!w) {
      expect(shape).toContain('prst="line"')
      expect(Math.abs(h - 37 * scale)).toBeLessThan(1)
      return
    }
    const path = [...shape.matchAll(/<a:pt x="(\d+)" y="(\d+)"/g)]
    expect(path).toHaveLength(points.length)
    path.forEach(([, dx, dy], j) => {
      expect(Math.abs(x + Number(dx) - x0 - points[j].x * scale)).toBeLessThan(2)
      expect(Math.abs(y + Number(dy) - y0 - points[j].y * scale)).toBeLessThan(2)
    })
  })
})

it('incluye los desvíos fuera del lienzo sin depender del zoom ni del desplazamiento', async () => {
  const model = tree(2, 2)
  model.edges[0].points[1] = { x: -500, y: -100 }
  model.edges[0].points[2] = { x: 1200, y: -100 }
  const xml = await readSlide(model)
  const route = bounds(xml.match(/<p:sp>(?:(?!<\/p:sp>).)*name="Funcional 1".*?<\/p:sp>/s)![0])
  expect(route.x).toBeGreaterThan(29 * 9525)
  expect(route.x + route.w).toBeLessThan(1251 * 9525)
  const moved = { ...model, viewport: { zoom: 0.12, x: -800, y: 200 }, presentation: true }
  expect(await readSlide(moved)).toBe(xml)
})

it('muestra el aviso con el botón habilitado y distingue errores técnicos y de integridad', () => {
  const model = tree(2, 4)
  const render = () => renderToStaticMarkup(createElement(PowerPointButton, { layout: { model, measure }, title }))
  const html = render()
  expect(html).toContain('<small role="status">' + notice + '</small>')
  expect(html).not.toMatch(/disabled|role="alert"/)
  model.width = 100000
  expect(render()).toMatch(/disabled.*role="alert".*1 pt/)
  model.incomplete = true
  expect(render()).toContain('disabled')
  expect(render()).not.toContain(notice)
})

it('mantiene los bloqueos de integridad aunque la vista sea grande', async () => {
  const unconfirmed = await layout({ kind: 'corporate' }, 'valid', [])
  expect(createPowerPoint(unconfirmed, title, measure).presentation).toBeUndefined()
  for (const status of ['pending', 'blocked'] as const) {
    const model = tree(2, 4)
    model.nodes[1].status = status
    expect(createPowerPoint(model, title, measure)).toEqual({ warning: expect.stringContaining('validación') })
  }
})

it('explica límites técnicos sin emitir un PPTX inválido', () => {
  const model = tree(2, 2)
  expect(createPowerPoint({ ...model, width: 100000 }, title, measure)).toEqual({ warning: expect.stringContaining('1 pt') })
  model.edges[0].points[0].x = NaN
  expect(createPowerPoint(model, title, measure)).toEqual({ warning: expect.stringContaining('trazados') })
  model.edges[0].points = []
  expect(createPowerPoint(model, title, measure).presentation).toBeUndefined()
})

function median(values: number[]) {
  const sorted = values.toSorted((a, b) => a - b)
  return (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2
}

async function inspectLayout(model: VisualModel) {
  const fit = powerPointLayout(model, title, measure)
  if (fit.error !== undefined) throw new Error(fit.error)
  const xml = await readSlide(model, title, fit.pageHeight !== 7.5)
  expect(xml).not.toMatch(/<p:pic|NaN|Infinity/)
  const shapes = xml.match(/<p:sp>.*?<\/p:sp>/gs)!
  const boxes = shapes.filter(shape => shape.includes('name="Caja '))
  const edges = shapes.filter(shape => /name="(Jerárquica|Funcional) /.test(shape))
  expect(boxes).toHaveLength(model.nodes.length)
  expect(edges).toHaveLength(model.edges.length)
  const emu = 914400
  const unit = fit.inches(1) * emu
  const scale = fit.size(1) / fit.inches(1)
  const fonts: number[] = []
  const standard: number[] = []
  for (const shape of shapes) {
    const { x, y, w, h } = bounds(shape)
    expect(x + w).toBeLessThanOrEqual(1280 * unit + 1)
    expect(y + h).toBeLessThanOrEqual(720 * unit + 1)
  }
  boxes.forEach((shape, i) => {
    const node = model.nodes[i]
    const { x, y, w, h } = bounds(shape)
    expect(Math.abs(x - fit.x(node.x) * emu)).toBeLessThan(1)
    expect(Math.abs(y - fit.y(node.y) * emu)).toBeLessThan(1)
    expect(Math.abs(w - fit.size(node.width) * emu)).toBeLessThan(1)
    expect(Math.abs(h - fit.size(node.height) * emu)).toBeLessThan(1)
    expect(shape).toContain('<a:prstGeom prst="rect"')
    const notes = node.note.split('\n').filter(Boolean)
    const rows = [...shape.matchAll(/<a:t>(.*?)<\/a:t>/g)].map(match => match[1])
    expect(rows).toEqual([...node.title, ...node.subtitle, ...notes])
    const paddingY = (node.height - chartDesign.font.line * rows.length) / 2
    expect(shape).toContain('tIns="' + Math.round(fit.size(paddingY) * emu) + '"')
    expect(shape).toContain('bIns="' + Math.round(fit.size(paddingY) * emu) + '"')
    const sizes = [...shape.matchAll(/<a:rPr [^>]*sz="(\d+)"/g)].map(match => Number(match[1]))
    const px = [...node.title.map(() => 16), ...node.subtitle.map(() => 15), ...notes.map(() => 13)]
    expect(sizes).toEqual(px.map(size => Math.round(fit.pt(size) * 100)))
    fonts.push(...sizes.map(size => size / 100))
    // Mismo papel de 13⅓ × 7½ incluso cuando el límite de 1 pt obliga a ampliarlo.
    standard.push(...px.map(size => size * scale * 0.75))
  })
  edges.forEach((shape, i) => {
    const { type, points } = model.edges[i]
    expect(shape).toContain(type === 'functional' ? 'val="sysDot"' : 'val="solid"')
    const { x, y, w, h } = bounds(shape)
    const route = [...shape.matchAll(/<a:pt x="(\d+)" y="(\d+)"/g)].map(([, dx, dy]) => [x + Number(dx), y + Number(dy)])
    if (shape.includes('prst="line"')) route.push([x, y], [x + w, y + h])
    expect(route).toHaveLength(points.length)
    route.forEach(([u, v], j) => {
      expect(Math.abs(u - fit.x(points[j].x) * emu)).toBeLessThan(2)
      expect(Math.abs(v - fit.y(points[j].y) * emu)).toBeLessThan(2)
      expect(u >= 29 * unit && u <= 1251 * unit && v >= 65 * unit && v <= 670 * unit).toBe(true)
    })
  })
  return {
    width: model.width, height: model.height, scale, pageHeight: fit.pageHeight,
    min: Math.min(...fonts), median: median(fonts),
    standardMin: Math.min(...standard), standardMedian: median(standard),
  }
}

it('exporta la gerencia provisional con 25 FTE, cajas editables y rutas del modelo compartido', async () => {
  const rows = team(13, 12)
  const view = buildOrganizationView(load(rows).graph, division)
  const model = await layoutOrganization(view, elk, measure)
  const { pageHeight } = await inspectLayout(model)
  const xml = await readSlide(model, 'Organigrama de gerencia · ' + division.division, pageHeight !== 7.5)
  expect(xml).toContain('25 colaboradores · Estructura completa')
  expect(xml).not.toMatch(/ID-TEST-|DNI|\[&quot;provisional|<p:pic|Funcional |Área ficticia/i)
  expect(xml).not.toContain(view.rootIds[0])
  const boxes = xml.match(/<p:sp>.*?<\/p:sp>/gs)!.filter(shape => shape.includes('name="Caja '))
  expect(boxes).toHaveLength(26)
  const leader = boxes.find(box => box.includes(leaderName))!
  expect(leader).toContain(chartDesign.colors.leader.slice(1))
  expect([...leader.matchAll(/<a:t>(.*?)<\/a:t>/g)].map(match => match[1]))
    .toEqual([leaderName, 'Jefe de división', 'Provisional'])
  expect(xml.match(/name="Jerárquica /g)).toHaveLength(25)
  const labels = new Map(model.nodes.map(node => [node.id, node.title.join(' ')]))
  expect(model.edges.map(edge => [labels.get(edge.target), labels.get(edge.source)]).sort())
    .toEqual(rows.map(row => [row.fullName, row.directManager]).sort())
})

it.each(scenarios)('exporta la distribución corporativa %s con texto y recorridos editables', async pattern => {
  const view = scenario(pattern)
  const model = await layoutOrganization(view, elk, measure)
  const result = await inspectLayout(model)
  expect(result.pageHeight).toBe(7.5)
  expect(result.min).toBeGreaterThanOrEqual(1)
  if (process.env.LAYOUT_REPORT) {
    const times: number[] = []
    for (let i = -2; i < 15; i++) {
      const start = performance.now()
      await layoutOrganization(view, elk, measure)
      if (i >= 0) times.push(performance.now() - start)
    }
    console.table([{ pattern, ...result, ...geometry(model), ms: median(times) }])
  }
})

it.each([
  ['pequeño', direct(3)],
  ['siete equipos', coordinators()],
  ['130 colaboradores', coordinators(Array(8).fill(5), 3)],
  ['48 directos', direct(48)],
  ['120 directos', direct(120)],
  ['mixto', coordinators(teams, 3, 'mixed')],
] as const)('compara ELK y el ajuste híbrido en PPTX editable, caso %s', async (label, view) => {
  const before = await inspectLayout(await layoutHorizontal(view, elk, measure))
  const after = await inspectLayout(await layoutOrganization(view, elk, measure))
  if (label === 'pequeño') expect(after).toEqual(before)
  else {
    expect(after.scale).toBeGreaterThan(before.scale * 1.5)
    expect(after.standardMin).toBeGreaterThan(before.standardMin)
    expect(after.standardMedian).toBeGreaterThan(before.standardMedian)
    expect(after.pageHeight).toBe(7.5)
  }
  if (process.env.LAYOUT_REPORT) {
    console.table({ antes: before, después: after })
    console.log(label, view.employeeCount, ((after.scale / before.scale - 1) * 100).toFixed(1) + '%')
  }
})
