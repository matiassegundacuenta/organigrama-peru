import { fieldNames, type buildTasks, type LeaderTask, type PersonTask } from '../../components/validator/tasks'
import { createReport } from './workbook'

export const reportFilename = 'Reporte_Pendientes_FTE.xlsx'

function leaderInfo(task: LeaderTask) {
  if (task.conditional) return 'Confirmar la identidad del jefe y su vínculo con la plantilla de Perú.'
  if (task.comparison) return 'Verificar si coincide con ' + task.comparison.replace(/ · [A-Z]+\d+$/, '') + '.'
  if (task.cases.some(c => c.types.includes('V10'))) {
    return ['Confirmar qué ficha corresponde al jefe.', fieldNames(task)].filter(Boolean).join(' ')
  }
  if (task.principal) {
    const extra = fieldNames({ ...task, requests: task.requests.filter(r => r.field !== 'directManager') })
    return 'Confirmar si tiene un superior o es el jefe principal.' + (extra ? ' También por revisar · ' + extra : '')
  }
  if (task.cases.some(c => c.types.includes('V08') || c.types.includes('V12'))) return 'Confirmar el nombre y la identidad.'
  return fieldNames(task) || 'Confirmar quién dirige la división.'
}

function personRow({ person, reason, review }: PersonTask) {
  const local = person.otherDivision && !person.placed && !person.cycle && !person.external
  const motive = person.level !== null ? reason + ' · Nivel ' + person.level :
    local ? 'Reporta a otra división y su equipo no llega al jefe principal de esta división.' : reason
  return [person.name, person.division, person.declared.original || 'Sin indicar',
    person.reportedDivision ?? '', motive, review]
}

// Los listados ya agrupan por jefatura y por fila propia, antes de cualquier filtro o paginación.
export function pendingReport({ leaders, people }: ReturnType<typeof buildTasks>) {
  return createReport([
    {
      name: 'Jefaturas por revisar',
      headers: ['Nombre del jefe', 'División relacionada', 'Problema detectado', 'Información faltante o por confirmar'],
      widths: [33, 32, 37, 55],
      rows: leaders.map(t => [t.name, t.divisions.join(', ') || 'Sin indicar', t.problem, leaderInfo(t)]),
    },
    {
      name: 'Colaboradores sin vincular',
      headers: ['Nombre del colaborador', 'División', 'Jefe directo registrado', 'División del jefe',
        'Motivo de la desconexión', 'Información o relación por revisar'],
      widths: [30, 23, 29, 23, 39, 45],
      rows: people.map(personRow),
    },
  ])
}
