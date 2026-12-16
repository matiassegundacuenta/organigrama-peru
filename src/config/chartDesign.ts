// Medidas en píxeles del modelo, independientes del zoom del navegador.
export const chartDesign = {
  colors: {
    background: '#FFFFFF', leader: '#3D64AC', person: '#41719C', group: '#759FCC',
    title: '#3968C0', text: '#FFFFFF', groupText: '#102743', context: '#365A82',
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
