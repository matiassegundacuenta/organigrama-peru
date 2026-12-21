import { useState } from 'react'
import type { Page } from '../../App'
import type { Sheet } from '../../services/review'
import type { FteDiagnosis } from '../../types/fteValidation'
import { CaseSupport, PersonPath } from './CauseDetail'
import { DetailPanel, PagedList } from './Elements'
import { labels, type CauseRow } from './model'
import type { LeaderTask, PersonTask } from './tasks'

export type Task = LeaderTask | PersonTask
interface Props {
  task: Task
  sheet: Sheet
  diagnosis: FteDiagnosis
  dismiss: () => void
  navigate: (page: Page) => void
}

function EvidenceList({ items, sheet, diagnosis }: Pick<Props, 'sheet' | 'diagnosis'> & { items: CauseRow[] }) {
  const [open, setOpen] = useState(false)
  if (!items.length) return null
  return <details className="vt-support" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>Referencias, personas afectadas y otros detalles</summary>
    {open && (items.length === 1 ? <CaseSupport item={items[0]} sheet={sheet} diagnosis={diagnosis} /> :
      <PagedList size={4} items={items} render={item => <details>
        <summary>{item.title} · {item.problem}</summary>
        <CaseSupport item={item} sheet={sheet} diagnosis={diagnosis} />
      </details>} />)}
  </details>
}

function LeaderFields({ leader }: { leader: LeaderTask }) {
  if (!leader.requests.length) return null
  return <section className="vt-review-fields">
    <h3>{leader.conditional ? 'Si se confirma el alta' : 'Dónde corregir'}</h3>
    <PagedList items={leader.requests} render={r => <div className="vt-line">
      <strong>{labels[r.field]}</strong>
      <span>{r.row ? 'Fila ' + r.row : ''}{r.address ? ' · ' + r.address : r.column ? 'Columna ' + r.column : ''}</span>
    </div>} />
  </section>
}

export function TaskDetail({ task, sheet, diagnosis, dismiss, navigate }: Props) {
  const employee = 'person' in task ? task : undefined
  const title = 'person' in task ? task.person.name : task.name
  const divisions = 'person' in task ? [task.person.division] : task.divisions
  return <DetailPanel title={title} heading={employee ? 'Colaborador sin vincular' : 'Revisar jefe'} dismiss={dismiss}>
    {!!divisions.length && <p>{divisions.slice(0, 2).join(' · ')}{divisions.length > 2 && ' y ' + (divisions.length - 2) + ' más'}</p>}
    {employee && <p>Jefe directo · <strong>{employee.person.manager}</strong>
      {employee.person.managerDivision && ' · ' + employee.person.managerDivision}</p>}
    <h3 id="vt-problem">{'person' in task ? task.reason : task.problem}</h3>
    {employee && (employee.person.level !== null
      ? <p>El organigrama le asigna el nivel {employee.person.level}, pero mantiene el caso pendiente.</p>
      : !employee.principal && !employee.person.cycle &&
        <p>{employee.person.explanation.replace(employee.reason + '. ', '')}</p>)}
    {!('person' in task) && task.comparison && <p>Nombre parecido · <strong>{task.comparison}</strong></p>}
    <section className="vt-next">
      <h3>Qué hacer</h3>
      <p>{task.action}</p>
      {employee?.leader && !employee.principal && <p>Revisión compartida · <strong>{employee.leader.name}</strong></p>}
      {task.principal && diagnosis.metrics.accepted > 0 && <>
        <p>Para confirmar al jefe principal, abra la vista Corporativa y entre en Opciones avanzadas.</p>
        <button onClick={() => { dismiss(); navigate('tree') }}>Ir a Organigramas</button>
      </>}
    </section>
    {!('person' in task) && <LeaderFields leader={task} />}
    {divisions.length > 2 && <details><summary>Divisiones relacionadas ({divisions.length})</summary>
      <PagedList items={divisions} render={division => division} /></details>}
    {employee && <details className="vt-origin">
      <summary>Fila {employee.person.row} · Ver en el Excel</summary>
      <p>{sheet.sheet} · {employee.person.declared.header.original} · {employee.person.declared.address}</p>
      <p>Valor registrado · {employee.person.declared.original || 'Vacío'}</p>
      {employee.person.declaredRow && <p>Ficha del jefe · Fila {employee.person.declaredRow}</p>}
      {employee.person.placed && <p>Ubicación en la división · {employee.person.placed}</p>}
      <p>Motivo original · {employee.person.reason}</p>
      <PersonPath compact row={employee.person.row} sheet={sheet} diagnosis={diagnosis} />
    </details>}
    <EvidenceList sheet={sheet} diagnosis={diagnosis} items={task.cases} />
  </DetailPanel>
}
