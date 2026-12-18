// Medidas en píxeles del modelo, independientes del zoom del navegador.
export const chartDesign = {
  colors: {
    background: '#FFFFFF', leader: '#355B9B', person: '#3D7295', group: '#739BC2',
    title: '#3968C0', text: '#FFFFFF', groupText: '#08192B', context: '#929292', regional: '#F5D76E',
    // Variante más oscura de #A1B7E1 para distinguir trazos finos sobre blanco.
    hierarchical: '#7890BF', functional: '#783C99', warning: '#EFA931',
    frameBlue: '#3968C0', frameLight: '#A1B7E1', frameViolet: '#7451A7',
  },
  font: { family: 'Arial, sans-serif', title: 24, bold: 16, regular: 15, note: 13, line: 21 },
  box: { width: 224, paddingX: 12, paddingY: 14, radius: 0 },
  line: { hierarchical: 1.6, functional: 2.5, dash: '1 6' },
  slide: { width: 1280, height: 720, margin: 24, frame: 5 },
  minFontPt: { body: 10, note: 9 },
  minReadableZoom: 0.85,
} as const

// Píxeles del modelo. Referencia de dos líneas con relleno: 224 × 70.
export const chartSpacing = {
  columnRow: 20, peer: 36, team: 68,
  reports: 44, mainLevels: 48,
  trunk: 18, clearance: 6, margin: 26,
  functionalLane: 3, functionalLanes: 3,
  minBoxWidth: 184, densePaddingY: 9, textReserve: 8,
} as const

// El motor y el PPTX comparan el mismo rectángulo útil del lienzo 16:9.
const { slide, font } = chartDesign
export const inset = slide.margin + slide.frame
export const contentWidth = slide.width - 2 * inset
export const headingHeight = font.title * 1.5
export const contentHeight = slide.height - 2 * inset - headingHeight - font.line

export function chartScale(width: number, height: number) {
  return Math.min(contentWidth / width, contentHeight / height, 1.25)
}
