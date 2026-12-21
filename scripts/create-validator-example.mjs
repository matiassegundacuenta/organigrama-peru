// Node 24. Solo utiliza el libro sintético de las pruebas. Nunca reemplaza un archivo.
import { writeFileSync } from 'node:fs'
import { registerHooks } from 'node:module'

registerHooks({
  resolve(specifier, context, next) {
    const local = /^(?:\.{1,2}\/)+[\w/]+$/.test(specifier)
    return next(local ? specifier + '.ts' : specifier, context)
  },
})
const { sample } = await import('../tests/exportCases.ts')
const result = sample().download()
const path = new URL('../docs/Reporte_Pendientes_FTE.xlsx', import.meta.url)
try {
  writeFileSync(path, new Uint8Array(result), { flag: 'wx' })
  console.log('Ejemplo creado en docs/Reporte_Pendientes_FTE.xlsx')
} catch (error) {
  if (error.code !== 'EEXIST') throw error
  console.log('El ejemplo ya existe. Se conserva el archivo actual.')
}
