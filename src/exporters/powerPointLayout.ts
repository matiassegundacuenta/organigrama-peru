import { chartDesign, chartScale, contentHeight, contentWidth, headingHeight, inset } from '../config/chartDesign'
import type { MeasureText } from '../layout/visualModel'
import type { VisualModel } from '../types/visualModel'

const { slide, font, box, line, minFontPt, minReadableZoom } = chartDesign
export { contentWidth, headingHeight, inset }
const notice = 'El organigrama se ajustará a una sola diapositiva. Algunos textos podrían verse pequeños. Puedes utilizar el zoom de PowerPoint para visualizarlos.'

export function powerPointLayout(model: VisualModel, title: string, measure: MeasureText) {
  if (!model.nodes.length || model.incomplete || model.nodes.some(node => node.status !== 'valid')) {
    return { error: 'Solo se pueden exportar vistas completas. Revisa la validación y los filtros.' }
  }
  const invalid = { error: 'No se puede generar el PowerPoint. Hay dimensiones, posiciones o trazados inválidos en la vista.' }
  if (!(model.width > 0 && model.height > 0)) return invalid
  // Conservar el espacio del modelo e incluir cualquier tramo que sobresalga.
  let left = 0, top = 0, right = model.width, bottom = model.height
  function include(x: number, y: number, w: number, h: number) {
    left = Math.min(left, x)
    top = Math.min(top, y)
    right = Math.max(right, x + w)
    bottom = Math.max(bottom, y + h)
  }
  let smallest = Infinity
  let wideNote = false
  for (const node of model.nodes) {
    if (!(node.width > 0 && node.height > 0)) return invalid
    include(node.x, node.y, node.width, node.height)
    // El modelo ya contiene los saltos de línea y el relleno de cada caja.
    if (node.title.length) smallest = Math.min(smallest, font.bold)
    if (node.subtitle.length) smallest = Math.min(smallest, font.regular)
    if (node.note) {
      smallest = Math.min(smallest, font.note)
      wideNote ||= node.note.split('\n').some(text =>
        measure(text, false) * font.note / font.regular > node.width - 2 * box.paddingX)
    }
  }
  for (const edge of model.edges) {
    const stroke = line[edge.type]
    if (edge.points.length < 2 || edge.points.every(p => p.x === edge.points[0].x && p.y === edge.points[0].y)) return invalid
    for (const p of edge.points) include(p.x - stroke / 2, p.y - stroke / 2, stroke, stroke)
  }
  const width = right - left, height = bottom - top
  const scale = chartScale(width, height)
  const titleSize = Math.min(font.title, (contentWidth - 2 * box.paddingX) * font.bold / measure(title, true))
  if (!(scale > 0 && titleSize > 0)) return invalid

  // Evaluar la legibilidad a tamaño panorámico normal, incluso si se amplía el papel.
  const standardPt = 7.5 * 72 / slide.height
  const small = wideNote || titleSize < font.title * minReadableZoom || scale < minReadableZoom ||
    font.regular * scale * standardPt < minFontPt.body ||
    (smallest === font.note && font.note * scale * standardPt < minFontPt.note)
  // DrawingML expresa las fuentes en centésimas de punto (mínimo 100).
  // Ampliar toda la diapositiva hasta 56 pulgadas de ancho antes de rechazarla.
  const minSize = Math.min(titleSize, smallest * scale)
  const pageHeight = Math.round(minSize * standardPt * 100) >= 100 ? 7.5 : 56 * slide.height / slide.width
  const inches = (px: number) => px * pageHeight / slide.height
  const points = (px: number) => inches(px) * 72
  if (Math.round(points(minSize) * 100) < 100) {
    return { error: 'La vista requiere fuentes inferiores a 1 pt incluso con una diapositiva de 56 pulgadas de ancho. Reduce el alcance de la selección.' }
  }
  // Evitar que una dimensión positiva se redondee a cero al serializar en EMU.
  const tooShort = (px: number) => Math.round(inches(px * scale) * 914400) === 0
  if (model.nodes.some(node => tooShort(node.width) || tooShort(node.height))) return invalid
  const x0 = (slide.width - width * scale) / 2
  const y0 = inset + headingHeight + (contentHeight - height * scale) / 2
  return {
    notice: small ? notice : undefined, pageHeight, inches, points, titleSize,
    x: (x: number) => inches(x0 + (x - left) * scale),
    y: (y: number) => inches(y0 + (y - top) * scale),
    size: (px: number) => inches(px * scale),
    pt: (px: number) => points(px * scale),
  }
}

export type Placement = Extract<ReturnType<typeof powerPointLayout>, { pageHeight: number }>
