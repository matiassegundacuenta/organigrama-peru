import { fields, type ValidatedRow } from '../../types/employee'
import type { Evidence, ManagerEvidence, ManagerField } from '../../types/fteValidation'
import { normalizeText } from '../validation'
import { keyFor, leaderKey, rowKey, type Context } from './context'

/** Confirmación explícita de una mención concreta de la carga actual. */
export interface ExternalConfirmation {
  row: number
  field: ManagerField
  expectedName: string
  kind: 'external' | 'international'
}

// Índice por supresión de un carácter. Solo sugiere revisar y nunca asigna un jefe.
function variants(name: string) {
  if (name.length < 5 || name.length > 80 || /\d/u.test(name)) return []
  return [name, ...Array.from({ length: name.length }, (_, i) => name.slice(0, i) + name.slice(i + 1))]
}

function suggestions(ctx: Context, mentions: Set<string>) {
  let index: Map<string, Set<string>> | undefined
  const names = ctx.report.indexes.byName
  return (name: string) => {
    const keys = variants(name)
    if (!keys.length) return []
    if (!index) {
      index = new Map()
      for (const candidate of new Set([...names.keys(), ...mentions])) {
        for (const key of variants(candidate)) {
          const bucket = index.get(key) ?? new Set<string>()
          bucket.add(candidate)
          index.set(key, bucket)
        }
      }
    }
    const similar = new Set<string>()
    for (const key of keys) for (const candidate of index.get(key) ?? []) {
      if (candidate === name) continue
      if (candidate.length !== name.length) {
        if (key === name || key === candidate) similar.add(candidate)
        continue
      }
      const differences = [...name].flatMap((char, i) => char === candidate[i] ? [] : [i])
      const [a, b] = differences
      if (differences.length === 1 || (differences.length === 2 && a + 1 === b &&
          name[a] === candidate[b] && name[b] === candidate[a])) similar.add(candidate)
    }
    return [...similar].sort()
  }
}

export function inspectManagers(ctx: Context, confirmations: readonly ExternalConfirmation[]) {
  const { report, draft, affect, evidence, request } = ctx
  const { byName, directReferences, divisionReferences, relationsByRow } = report.indexes
  const approved = new Map(confirmations.map(item => [keyFor(item.row, item.field, normalizeText(item.expectedName)), item]))
  const names = new Set([...directReferences.keys(), ...divisionReferences.keys()])
  const suggest = suggestions(ctx, names)
  for (const name of [...names].sort()) {
    const candidates = byName.get(name) ?? []
    const candidateRows = candidates.map(r => r.row)
    const only = candidates.length === 1 ? candidates[0] : undefined
    const variants = candidates.length ? [] : suggest(name)
    const near = variants.flatMap(n => byName.get(n)?.map(r => r.row) ?? [])
    const otherMentions = variants.filter(n => !byName.has(n)).map(n => {
      const first = directReferences.get(n)?.[0]
      return first ? evidence(first.row, 'directManager') : evidence(divisionReferences.get(n)![0].row, 'divisionManager')
    })
    const match: ManagerEvidence['match'] = only
      ? only.status === 'valid' ? 'unique' : only.status === 'pending' ? 'incomplete' : 'rejected'
      : candidates.length ? 'ambiguous' : variants.length ? 'possible-typo' : 'absent'
    const missing: Evidence[] = []
    const ambiguous: Evidence[] = []
    const rejected: Evidence[] = []
    const incomplete: Evidence[] = []
    const spelling: Evidence[] = []
    const external: Evidence[] = []
    let omitted = false
    const refs = (field: ManagerField, group: readonly ValidatedRow[]) => {
      const direct = field === 'directManager'
      for (const record of group) {
        const row = record.row
        const relation = relationsByRow.get(row)!
        const confirmation = approved.get(keyFor(row, field, name))
        const crossed = only && only.normalized.division && record.normalized.division &&
          only.normalized.division !== record.normalized.division
        const code = !direct ? undefined : match === 'ambiguous' ? 'E003' :
          !only || only.status === 'rejected' ? 'E002' : only.row === row ? 'E004' : 'E009'
        const ev = evidence(row, field, code)
        ev.manager = {
          field, match, candidateRows, suggestions: near,
          membership: confirmation ? 'external-confirmed' : 'unknown',
          affiliation: confirmation ? 'external-confirmed' :
            !only?.normalized.division || !record.normalized.division ? 'unconfirmed' :
              crossed ? 'other-division' : 'same-division',
        }
        ctx.mentions.push(ev)
        if (confirmation) {
          ev.detail = confirmation.kind === 'international' ? 'Internacional confirmado' : 'Externo confirmado'
          external.push(ev)
        }
        if (direct && only?.row === row && record.status !== 'rejected') {
          const root = relation.effective.kind === 'root'
          const d = draft(keyFor('self', row))
          d.add('V14', root ? 'blue' : 'yellow', 'confirmation',
            root ? 'La autoridad aprobada figura como su propio jefe en el archivo.'
              : 'La persona figura como su propio jefe.',
            root ? 'Se conserva la declaración original sin crear un enlace a sí misma.'
              : 'Confirme si es una autoridad máxima. En caso contrario, corrija la jefatura declarada.', [ev])
          if (!root) request(d, field, 'Confirmar autoridad o corregir jefe directo.', row, true)
          affect(d, row, root ? 'blue' : 'yellow', !root)
          continue
        }
        if (direct && relation.effective.kind === 'root') {
          omitted = true
          const d = draft(keyFor('override', row))
          d.add('V25', 'blue', 'confirmation', 'La raíz aprobada tiene un superior declarado en el archivo.',
            'La aprobación deja esta relación sin efecto en la jerarquía actual. Revísela si cambia la decisión.', [ev])
          d.newRecord = 'excluded'
          affect(d, row, 'blue')
          continue
        }
        if (confirmation && !candidates.length) continue
        if (only && only.original.fullName !== record.original[field]) spelling.push(ev)
        if (match === 'ambiguous') ambiguous.push(ev)
        else if (!only) missing.push(ev)
        else if (only.status === 'rejected') rejected.push(ev)
        else {
          if (only.status === 'pending') incomplete.push(ev)
          if (crossed) {
            const d = draft(keyFor('cross', name, field))
            d.divisions.add(only.normalized.division)
            d.add('V18', 'blue', 'relationship', direct ?
              'La persona reporta a un jefe de otra división.' : 'El responsable declarado pertenece a otra división.',
            'Conserve la relación si es correcta. Otra división no implica pertenencia externa a Perú.', [ev])
            if (!direct) d.declarants.add(row)
            affect(d, row, 'blue')
          }
        }
      }
    }
    refs('directManager', directReferences.get(name) ?? [])
    refs('divisionManager', divisionReferences.get(name) ?? [])

    if (incomplete.length && only) {
      ctx.incomplete.add(only.row)
      const d = draft(rowKey(only, report))
      const code = only.normalized.directManager ? 'V11' : 'V07'
      d.add(code, 'yellow', 'confirmation', 'La jefatura está registrada y su ficha tiene datos pendientes.',
        'Complete solo los campos señalados en la fila ' + only.row + '. No cree otra ficha.', incomplete)
      d.newRecord = 'excluded'
    }
    if (spelling.length && only) {
      const d = draft(keyFor('spelling', name))
      d.add('V06', 'blue', 'data', 'La escritura varía en mayúsculas, espacios o acentos.',
        'La referencia coincide al normalizar. Puede uniformar la escritura.',
        [...spelling, evidence(only.row, 'fullName')])
      for (const ev of spelling) affect(d, ev.row!, 'blue')
    }
    if (external.length) {
      const d = draft(leaderKey(name))
      d.add('V21', 'blue', 'confirmation', 'Existe una confirmación externa para estas menciones.',
        'Conserve la referencia externa y revise por separado su ubicación en el organigrama.', external)
      d.newRecord = 'excluded'
      for (const ev of external) {
        if (ev.field === 'directManager' && ev.originalIssue?.code === 'E002') {
          d.add('V17', 'yellow', 'confirmation', 'La jefatura externa no tiene un enlace directo verificable en el archivo.',
            'Confirme el límite de la rama con RR. HH. sin agregar al externo a la plantilla.', [ev])
          affect(d, ev.row!, 'yellow', true)
        } else affect(d, ev.row!, 'blue')
      }
      if (candidates.length) flagOverlap(ctx, name, external)
    }
    if (ambiguous.length) {
      const sameId = candidates[0].normalized.id && candidates.every(r => r.normalized.id === candidates[0].normalized.id)
      const d = draft(sameId ? rowKey(candidates[0], report) : leaderKey(name))
      const direct = ambiguous.some(ev => ev.field === 'directManager')
      const severity = direct ? 'red' : 'yellow'
      d.add('V10', severity, 'relationship', 'El nombre de la jefatura corresponde a varias fichas.',
        'Contraste las filas candidatas y aclare la referencia. No cree otra ficha.',
        [...ambiguous, ...candidateRows.map(row => evidence(row, 'fullName'))])
      d.newRecord = 'excluded'
      for (const ev of ambiguous) {
        const row = ev.row!
        if (ev.field === 'divisionManager') d.declarants.add(row)
        request(d, ev.field!, 'Aclarar a qué ficha se refiere.', row, true)
        affect(d, row, severity, ev.field === 'directManager')
      }
    }
    if (rejected.length && only) {
      ctx.incomplete.add(only.row)
      const d = draft(rowKey(only, report))
      d.add('V09', 'red', 'relationship', 'La jefatura sí está registrada, pero su ficha fue rechazada.',
        'Corrija la ficha de la fila ' + only.row + '. No cree otra fila.',
        [...rejected, evidence(only.row, 'fullName')])
      d.recommendation = 'Corrija los campos señalados de la ficha existente. No cree otra fila.'
      d.newRecord = 'excluded'
      for (const ev of rejected) {
        if (ev.field === 'divisionManager') {
          d.declarants.add(ev.row!)
          ctx.mark(ev.row!, 'yellow')
        }
        else affect(d, ev.row!, 'red', true)
      }
    }
    if (!missing.length) continue
    const d = draft(leaderKey(name))
    const direct = missing.filter(ev => ev.field === 'directManager')
    const administrative = missing.filter(ev => ev.field === 'divisionManager')
    const doubtful = variants.length > 0 || external.length > 0 || omitted ||
      missing.every(ev => ctx.rows.get(ev.row!)?.status === 'rejected')
    const action = doubtful ? 'Confirme la escritura y la identidad antes de considerar otra ficha.'
      : 'Verifique la escritura y la pertenencia a la plantilla. Solo si corresponde y falta la ficha, complete una única fila.'
    if (direct.length) d.add('V08', 'red', 'relationship',
      'El jefe directo indicado no aparece registrado con ese nombre.', action, direct)
    if (administrative.length) d.add('V12', 'yellow', 'confirmation',
      'El jefe de división declarado no tiene una ficha con ese nombre.', action, administrative)
    if (variants.length) d.add('V06', 'yellow', 'confirmation', 'Hay nombres parecidos que requieren revisión.',
      'Compare las menciones y fichas sugeridas sin asignar automáticamente la jefatura.',
      [...missing, ...near.map(row => evidence(row, 'fullName')), ...otherMentions])
    if (new Set(missing.map(ev => ev.cell?.original)).size > 1) {
      d.add('V06', 'yellow', 'confirmation', 'Las menciones coinciden después de normalizar la escritura.',
        'Confirme si todas se refieren a la misma persona antes de completar la ficha.', missing)
    }
    d.add('V21', 'yellow', 'confirmation', 'La pertenencia de la jefatura a la plantilla peruana es desconocida.',
      'Confirme su procedencia sin deducirla del cargo ni de la división.', missing)
    d.newRecord = doubtful ? 'excluded' : 'requires-confirmation'
    if (!doubtful) {
      ctx.missingNames.add(name)
      for (const field of fields) if (field !== 'fullName') {
        request(d, field, 'Solo si corresponde incorporar la ficha y no hay una excepción aprobada.')
      }
    }
    for (const ev of missing) {
      const row = ev.row!
      if (doubtful) request(d, ev.field!, 'Verificar la mención original.', row, true)
      if (ev.field === 'divisionManager') {
        d.declarants.add(row)
        ctx.mark(row, 'yellow')
      } else affect(d, row, 'red', true)
    }
  }
}

export function flagOverlap(ctx: Context, name: string, references: Evidence[]) {
  const candidates = ctx.report.indexes.byName.get(name)
  if (!candidates?.length) return
  const d = ctx.draft(keyFor('overlap', name))
  d.add('V23', 'yellow', 'confirmation', 'Una referencia externa coincide por nombre con una ficha del archivo.',
    'Verifique la identidad y la pertenencia antes de contarla. La coincidencia no demuestra duplicidad.',
    [...references, ...candidates.map(r => ctx.evidence(r.row, 'fullName'))])
  d.newRecord = 'excluded'
  for (const r of candidates) ctx.affect(d, r.row, 'yellow')
}
