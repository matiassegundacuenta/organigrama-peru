import { fields, headers, type EmployeeField } from '../../types/employee'
import type { CellEvidence } from '../../types/fteValidation'
import { keyFor, leaderKey, rowKey, type Context } from './context'

const unreadable = (cell: CellEvidence) =>
  cell.state === 'error' || cell.state === 'formula-uncached' || cell.state === 'formula-unverified'

export function inspectRecords(ctx: Context) {
  const { sheet, report, draft, request, evidence, affect } = ctx
  const { byId, byName } = report.indexes
  for (const group of byId.values()) {
    if (group.length < 2) continue
    const d = draft(rowKey(group[0], report))
    const differing = (raw: boolean) => fields.filter(field =>
      field !== 'id' && new Set(group.map(r => (raw ? r.original : r.normalized)[field])).size > 1)
    const conflicts = differing(false)
    const differences = differing(true)
    const detail = conflicts.length ? 'Hay contradicciones en ' + conflicts.map(f => headers[f]).join(', ') + '.'
      : differences.length ? 'Hay diferencias de escritura.' : 'Los demás datos coinciden.'
    const cells = group.flatMap(({ row }) => {
      request(d, 'id', 'Contrastar la identidad repetida.', row, true)
      for (const field of differences) request(d, field, 'Comparar con las demás fichas.', row, true)
      return [evidence(row, 'id', 'E001'), ...differences.map(f => evidence(row, f))]
    })
    d.add('V04', 'red', 'data', 'El mismo DNI aparece en varias filas. ' + detail,
      'Confirme la identidad y la información vigente de cada fila antes de corregirlas.', cells)
    d.newRecord = 'excluded'
    for (const r of group) ctx.mark(r.row, 'red')
  }
  for (const [name, group] of byName) {
    if (!name || group.length < 2 || new Set(group.map(r => r.normalized.id)).size < 2) continue
    const d = draft(leaderKey(name))
    const cells = group.map(r => evidence(r.row, 'fullName'))
    d.add('V05', 'yellow', 'confirmation', 'El mismo nombre identifica varias fichas.',
      'Confirme si corresponden a personas distintas. Conserve cada identidad verificada.', cells)
    d.newRecord = 'excluded'
    for (const r of group) {
      affect(d, r.row, 'yellow')
      request(d, 'fullName', 'Confirmar el nombre de la ficha homónima.', r.row, true)
    }
    if (new Set(group.map(r => r.original.fullName)).size > 1) {
      d.add('V06', 'yellow', 'confirmation', 'Las variantes de escritura coinciden al normalizar el nombre.',
        'Contraste las fichas antes de corregir cualquier referencia.', cells)
    }
  }

  for (const { row, cells, regional } of sheet.trace.rows.values()) {
    const record = ctx.rows.get(row)
    const key = record ? rowKey(record, report) : keyFor('unreadable', row)
    const blanks = new Set<EmployeeField>()
    for (const issue of ctx.issues.get(row) ?? []) {
      if (issue.code === 'E007') blanks.add(issue.field)
    }
    const errors = fields.filter(field => unreadable(cells[field]))
    if (errors.length) {
      ctx.partial.add(row)
      const d = draft(key)
      const critical = !record || errors.some(field => field !== 'divisionManager' && field !== 'directManager')
      const severity = critical ? 'red' : 'yellow'
      d.add('V24', severity, 'data',
        'Hay errores o fórmulas sin resultado verificable en ' + errors.map(f => cells[f].address).join(', ') + '.',
        'Revise las celdas indicadas y guarde el libro con resultados disponibles.',
        errors.map(f => evidence(row, f, 'E007')))
      for (const field of errors) request(d, field, 'Confirmar el valor de la celda.', row, true)
      affect(d, row, severity)
    }
    if (!record) continue
    const required = [...blanks].filter(f => f !== 'divisionManager' && f !== 'directManager' && !errors.includes(f))
    if (required.length) {
      const d = draft(key)
      d.add('V03', 'red', 'data', 'Faltan datos obligatorios en la fila ' + row + '.',
        'Complete ' + required.map(f => headers[f]).join(', ') + ' en la ficha existente.',
        required.map(f => evidence(row, f, 'E007')))
      for (const field of required) request(d, field, 'Campo obligatorio vacío.', row)
      affect(d, row, 'red')
    }
    for (const field of ['directManager', 'divisionManager'] as const) {
      if (!blanks.has(field)) continue
      const direct = field === 'directManager'
      const d = draft(key)
      const label = direct ? 'jefe directo' : 'jefe de división'
      d.add(direct ? 'V07' : 'V11', 'yellow', 'confirmation', 'No se pudo identificar al ' + label + '.',
        direct ? 'Indique al jefe directo o confirme si la persona es una autoridad sin superior.'
          : 'Confirme quién dirige la división. Este dato no reemplaza al jefe directo.',
        [evidence(row, field, 'E007')])
      if (!errors.includes(field)) request(d, field, 'Indicar al ' + label + ' salvo excepción aprobada.', row)
      if (!direct) d.declarants.add(row)
      affect(d, row, 'yellow', direct)
    }
    if (regional) {
      const d = draft(keyFor('regional', row))
      d.add('V21', 'blue', 'data', 'La fila tiene la marca regional en sus siete campos.',
        'La marca por sí sola no determina el país ni el tipo de jefatura.', fields.map(f => evidence(row, f)))
      affect(d, row, 'blue')
    } else {
      const flagged = fields.filter(f => cells[f].fill.signal !== 'none')
      if (flagged.length || sheet.trace.styleRead === 'fallback') {
        const yellow = flagged.some(f => cells[f].fill.signal === 'yellow')
        const d = draft(yellow ? 'partial-yellow' : 'unknown-style')
        d.add('V22', 'yellow', 'confirmation', yellow ? 'La marca regional cubre solo parte de la fila.'
          : 'No se pudieron verificar todos los rellenos de la fila.',
        'Revise el formato original de los siete campos antes de confirmar la marca regional.',
        (flagged.length ? flagged : fields).map(f => evidence(row, f)))
        affect(d, row, 'yellow')
      }
    }
  }
}
