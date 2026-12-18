import PptxGenJS from 'pptxgenjs'
import { chartDesign } from '../config/chartDesign'
import type { MeasureText } from '../layout/visualModel'
import type { VisualEdge, VisualModel, VisualNode } from '../types/visualModel'
import { contentWidth, headingHeight, inset, powerPointLayout, type Placement } from './powerPointLayout'

const { slide, colors, font, box, line } = chartDesign
const hex = (color: string) => color.slice(1)
const textStyle = {
  fontFace: font.family.split(',')[0], lang: 'es-PE', align: 'center', valign: 'middle',
  margin: 0, wrap: false, paraSpaceBefore: 0, paraSpaceAfter: 0,
} as const

function addFrame(page: PptxGenJS.Slide, inches: Placement['inches']) {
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
  const paddingY = Math.max(0, Math.min(box.paddingY, (node.height - rows.length * font.line) / 2))
  page.addText(rows.map(({ text, size, bold }, i) => ({
    text, options: { bold, fontSize: fit.pt(size), breakLine: i < rows.length - 1 },
  })), {
    ...textStyle, objectName: 'Caja ' + (index + 1), shape: 'rect',
    x: fit.x(node.x), y: fit.y(node.y), w: fit.size(node.width), h: fit.size(node.height),
    fill: { color: hex(colors[kind]) }, color: hex(kind === 'group' || kind === 'context' ? colors.groupText : colors.text),
    margin: [fit.pt(box.paddingX), fit.pt(box.paddingX), fit.pt(paddingY), fit.pt(paddingY)],
    lineSpacing: fit.pt(font.line),
  })
  if (node.regional) {
    page.addShape('rect', {
      objectName: 'Regional ' + (index + 1), x: fit.x(node.x), y: fit.y(node.y),
      w: fit.size(node.width), h: fit.size(5), fill: { color: hex(colors.regional) }, line: { type: 'none' },
    })
  }
}

export function createPowerPoint(model: VisualModel, title: string, measure: MeasureText) {
  const fit = powerPointLayout(model, title, measure)
  if (fit.error !== undefined) return { warning: fit.error }
  const { inches, points, titleSize, pageHeight } = fit
  const presentation = new PptxGenJS()
  if (pageHeight === 7.5) presentation.layout = 'LAYOUT_WIDE'
  else {
    presentation.defineLayout({ name: 'Extended', width: inches(slide.width), height: pageHeight })
    presentation.layout = 'Extended'
  }
  presentation.title = title
  presentation.author = 'Organigrama Perú'
  const page = presentation.addSlide()
  page.background = { color: hex(colors.background) }
  addFrame(page, inches)
  page.addText(title, {
    ...textStyle, objectName: 'Título', x: inches(inset), y: inches(inset),
    w: inches(contentWidth), h: inches(headingHeight), bold: true,
    fontSize: points(titleSize), color: hex(colors.title),
  })
  model.edges.forEach((edge, i) => addEdge(page, edge, i, fit))
  model.nodes.forEach((node, i) => addBox(page, node, i, fit))
  const count = model.employeeCount
  page.addText(model.footer ?? `${count} ${count === 1 ? 'colaborador' : 'colaboradores'} · Estructura completa`, {
    ...textStyle, objectName: 'Resumen', x: inches(inset), y: inches(slide.height - inset - font.line),
    w: inches(contentWidth), h: inches(font.line), fontSize: points(font.note), color: hex(colors.groupText),
  })
  return { presentation, warning: fit.notice }
}
