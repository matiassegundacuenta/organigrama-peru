import type { CellObject, WorkBook } from 'xlsx'
import type { ReadState } from '../types/fteValidation'

// bookFiles expone las partes del mismo XLSX ya abierto por SheetJS.
// Los tipos de SheetJS CE no declaran el mapa de partes ni el ID de relación.
type Package = WorkBook & { files?: Record<string, { content?: Uint8Array }> }

function worksheetXml(book: Package, sheet: string) {
  const info = book.Workbook?.Sheets?.find(item => item.name === sheet)
  const rels = book.files?.['xl/_rels/workbook.xml.rels']?.content
  if (!info || !('id' in info) || !rels) return
  const decoder = new TextDecoder()
  for (const [tag] of decoder.decode(rels).matchAll(/<(?:\w+:)?Relationship\b[^>]*>/g)) {
    if (/\bId\s*=\s*["']([^"']+)["']/.exec(tag)?.[1] !== info.id) continue
    const target = /\bTarget\s*=\s*["']([^"']+)["']/.exec(tag)?.[1]
    if (!target) return
    const path = target.startsWith('/') ? target.slice(1) : 'xl/' + target
    const content = book.files?.[path]?.content
    if (content) return decoder.decode(content)
  }
}

// Solo se consulta el XML si el valor de una fórmula podría ser un valor
// predeterminado de SheetJS. No se evalúan fórmulas ni se modifica la hoja.
function cachedResults(xml?: string) {
  const cache = new Map<string, boolean>()
  if (!xml) return cache
  for (const match of xml.matchAll(/<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
    const body = match[2]
    if (!body || !/<(?:\w+:)?f\b/.test(body)) continue
    const address = /\br\s*=\s*["']([A-Z]+\d+)["']/.exec(match[1])?.[1]
    if (!address) continue
    const value = /<(?:\w+:)?v\b[^>]*>([^<]*)<\/(?:\w+:)?v>/.exec(body)?.[1]
    cache.set(address, value !== undefined && (value !== '' || /\bt=["']str["']/.test(match[1])))
  }
  return cache
}

export function cellReader(book: WorkBook, sheet: string) {
  let cache: Map<string, boolean> | undefined
  return (cell: CellObject | undefined, address: string): ReadState => {
    if (!cell) return 'empty'
    if (cell.f !== undefined) {
      if (cell.v == null && !cell.w) return 'formula-uncached'
      if (cell.t !== 'e') {
        if (cell.v) return 'formula-cached'
        cache ??= cachedResults(worksheetXml(book, sheet))
        const cached = cache.get(address)
        if (cached === undefined) return 'formula-unverified'
        return cached ? 'formula-cached' : 'formula-uncached'
      }
    }
    if (cell.t === 'e') return 'error'
    return cell.v == null || cell.v === '' ? 'empty' : 'value'
  }
}
