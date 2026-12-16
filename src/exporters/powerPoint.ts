import PptxGenJS from 'pptxgenjs'
import { chartDesign } from '../config/chartDesign'
import type { MeasureText } from '../layout/visualModel'
import type { VisualEdge, VisualModel, VisualNode } from '../types/visualModel'

const { slide, colors, font, box, line, minFontPt } = chartDesign
// LAYOUT_WIDE mide 13⅓ × 7½ pulgadas. El modelo y el marco comparten la misma escala.
const inches = (px: number) => px * 7.5 / slide.height
const points = (px: number) => inches(px) * 72
const hex = (color: string) => color.slice(1)
const inset = slide.margin + slide.frame
const contentWidth = slide.width - 2 * inset
const headingHeight = font.title * 1.5
const contentHeight = slide.height - 2 * inset - headingHeight - font.line
const textStyle = {
  fontFace: font.family.split(',')[0], lang: 'es-PE', align: 'center', valign: 'middle',
  margin: 0, wrap: false, paraSpaceBefore: 0, paraSpaceAfter: 0,
} as const

function addFrame(page: PptxGenJS.Slide) {
  const { width, height, frame } = slide
  function strip(x: number, y: number, w: number, h: number, color: string) {
    page.addShape('rect', {
      objectName: 'Marco', x: inches(x), y: inches(y), w: inches(w), h: inches(h),
      fill: { color: hex(color) }, line: { type: 'none' },
    })
  }
  strip(0, 0, frame, height, colors.frameBlue)
  strip(width - frame, 0, frame, height, colors.frameViolet)
  const inner = width - 2 * frame
  for (const y of [0, height - frame]) {
    const start = y === 0 ? inner / 2 : inner / 4
    strip(frame, y, start, frame, colors.frameBlue)
    strip(frame + start, y, inner / 4, frame, colors.frameLight)
    strip(frame + start + inner / 4, y, inner * 0.75 - start, frame, colors.frameViolet)
  }
}

function placement(model: VisualModel) {
  const scale = Math.min(contentWidth / model.width, contentHeight / model.height, 1.25)
  const left = (slide.width - model.width * scale) / 2
  const top = inset + headingHeight + (contentHeight - model.height * scale) / 2
  return {
    scale,
    x: (x: number) => inches(left + x * scale),
    y: (y: number) => inches(top + y * scale),
    size: (px: number) => inches(px * scale),
    pt: (px: number) => points(px * scale),
  }
}
type Placement = ReturnType<typeof placement>

function addEdge(page: PptxGenJS.Slide, edge: VisualEdge, index: number, fit: Placement) {
  const { type, points } = edge
  const xs = points.map(p => p.x)
  const ys = points.map(p => p.y)
  const left = Math.min(...xs)
  const top = Math.min(...ys)
  const width = Math.max(...xs) - left
  const height = Math.max(...ys) - top
  const functional = type === 'functional'
  const options: PptxGenJS.ShapeProps = {
    objectName: (functional ? 'Funcional ' : 'Jerárquica ') + (index + 1),
    x: fit.x(left), y: fit.y(top), w: fit.size(width), h: fit.size(height),
    line: { color: hex(colors[type]), width: fit.pt(line[type]), dashType: functional ? 'sysDot' : 'solid' },
  }
  if (!width || !height) {
    page.addShape('line', options)
    return
  }
  // 4.0.1 implementa custGeom y tipa sus puntos, pero omite el literal en SHAPE_NAME.
  // Cada ruta es una forma editable independiente, sin anclajes a las cajas.
  page.addShape('custGeom' as PptxGenJS.SHAPE_NAME, {
    ...options, points: points.map(p => ({ x: fit.size(p.x - left), y: fit.size(p.y - top) })),
  })
}

function addBox(page: PptxGenJS.Slide, node: VisualNode, index: number, fit: Placement) {
  const kind = node.isLeader ? 'leader' : node.kind === 'external' ? 'context' : node.kind
  const rows = [
    ...node.title.map(text => ({ text, size: font.bold, bold: true })),
    ...node.subtitle.map(text => ({ text, size: font.regular, bold: false })),
    ...node.note.split('\n').filter(Boolean).map(text => ({ text, size: font.note, bold: false })),
  ]
  page.addText(rows.map(({ text, size, bold }, i) => ({
    text, options: { bold, fontSize: fit.pt(size), breakLine: i < rows.length - 1 },
  })), {
    ...textStyle, objectName: 'Caja ' + (index + 1), shape: 'rect',
    x: fit.x(node.x), y: fit.y(node.y), w: fit.size(node.width), h: fit.size(node.height),
    fill: { color: hex(colors[kind]) }, color: hex(kind === 'group' ? colors.groupText : colors.text),
    lineSpacing: fit.pt(font.line),
  })
}

export function createPowerPoint(model: VisualModel, title: string, measure: MeasureText) {
  if (!model.nodes.length || model.incomplete || model.nodes.some(node => node.status !== 'valid')) {
    return { warning: 'Solo se pueden exportar vistas completas. Revisa la validación y los filtros.' }
  }
  const fit = placement(model)
  // measure utiliza los tamaños del modelo. Reservar el mismo espacio lateral que en las cajas.
  const titleSize = Math.min(font.title, (contentWidth - 2 * box.paddingX) * font.bold / measure(title, true))
  if (titleSize < font.title * chartDesign.minReadableZoom) {
    return { warning: 'El título es demasiado largo para la diapositiva. Selecciona una vista con un título más corto.' }
  }
  const notesFit = model.nodes.every(node => !node.note || (fit.pt(font.note) >= minFontPt.note &&
    node.note.split('\n').every(text => measure(text, false) * font.note / font.regular <= node.width - 2 * box.paddingX)))
  if (fit.scale < chartDesign.minReadableZoom || fit.pt(font.regular) < minFontPt.body || !notesFit) {
    return { warning: 'La vista no cabe de forma legible en una diapositiva. Selecciona una gerencia, un área o solo reportes directos.' }
  }

  const presentation = new PptxGenJS()
  presentation.layout = 'LAYOUT_WIDE'
  presentation.title = title
  presentation.author = 'Organigrama Perú'
  const page = presentation.addSlide()
  page.background = { color: hex(colors.background) }
  addFrame(page)
  page.addText(title, {
    ...textStyle, objectName: 'Título', x: inches(inset), y: inches(inset),
    w: inches(contentWidth), h: inches(headingHeight), bold: true,
    fontSize: points(titleSize), color: hex(colors.title),
  })
  model.edges.forEach((edge, i) => addEdge(page, edge, i, fit))
  model.nodes.forEach((node, i) => addBox(page, node, i, fit))
  const count = model.employeeCount
  page.addText(`${count} ${count === 1 ? 'colaborador' : 'colaboradores'} · Estructura completa`, {
    ...textStyle, objectName: 'Resumen', x: inches(inset), y: inches(slide.height - inset - font.line),
    w: inches(contentWidth), h: inches(font.line), fontSize: points(font.note), color: hex(colors.context),
  })
  return { presentation }
}
