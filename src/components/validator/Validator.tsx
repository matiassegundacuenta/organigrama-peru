import { useMemo, useState } from 'react'
import type { Page } from '../../App'
import type { Sheet } from '../../services/review'
import type { FteDiagnosis } from '../../types/fteValidation'
import { Icon } from '../Icon'
import { Pager } from './Elements'
import { Download } from './Download'
import { FileChecks } from './FileChecks'
import { TaskDetail, type Task } from './TaskDetail'
import { buildModel } from './model'
import { buildTasks, fieldNames, filterPeople, type LeaderTask, type PersonTask } from './tasks'
import './validator.css'

interface Props {
  diagnosis: FteDiagnosis
  sheet?: Sheet
  filename?: string
  navigate: (page: Page) => void
}

const sections = { leaders: 'Jefes faltantes o incompletos', people: 'Colaboradores sin vincular' } as const

function LeaderCells({ task }: { task: LeaderTask }) {
  return <>
    <td data-title="Jefe"><strong>{task.name}</strong></td>
    <td data-title="División">{task.divisions.slice(0, 2).join(' · ') || 'Sin indicar'}
      {task.divisions.length > 2 && ' y ' + (task.divisions.length - 2) + ' más'}</td>
    <td data-title="Información faltante">{task.problem}
      {!task.conditional && !task.principal && <small>{fieldNames(task)}</small>}</td>
    <td data-title="Qué hacer">{task.action}</td>
  </>
}

function PersonCells({ task }: { task: PersonTask }) {
  const { person } = task
  return <>
    <td data-title="Colaborador"><strong>{person.name}</strong></td>
    <td data-title="División">{person.division}</td>
    <td data-title="Jefe directo">{person.manager}{person.otherDivision && <small>{person.managerDivision}</small>}</td>
    <td data-title="Motivo">{task.reason}</td>
    <td data-title="Qué hacer">{task.action}</td>
  </>
}

function TaskTable({ section, items, open }: {
  section: keyof typeof sections; items: Task[]; open: (task: Task) => void
}) {
  const [page, setPage] = useState(0)
  const size = 8
  const headers = section === 'leaders' ? ['Nombre del jefe', 'División', 'Información faltante', 'Qué hacer', 'Detalle'] :
    ['Colaborador', 'División', 'Jefe directo', 'Motivo', 'Qué hacer', 'Detalle']
  return <>
    <table className={'vt-tasks vt-' + section} aria-label={sections[section]}>
      <thead><tr>{headers.map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
      <tbody>{items.slice(page * size, (page + 1) * size).map((task, i) => {
        const name = 'person' in task ? task.person.name : task.name
        return <tr key={page * size + i}>
          {'person' in task ? <PersonCells task={task} /> : <LeaderCells task={task} />}
          <td><button aria-haspopup="dialog" aria-label={'Ver detalle de ' + name} onClick={() => open(task)}>
            Ver detalle <Icon name="down" /></button></td>
        </tr>
      })}</tbody>
    </table>
    <Pager page={page} count={items.length} size={size} change={setPage} />
  </>
}

export function Validator({ diagnosis, sheet, filename, navigate }: Props) {
  const model = useMemo(() => buildModel(diagnosis, sheet), [diagnosis, sheet])
  const tasks = useMemo(() => sheet ? buildTasks(diagnosis, model, sheet) : { leaders: [], people: [] },
    [diagnosis, model, sheet])
  const [section, setSection] = useState<keyof typeof sections>(!tasks.leaders.length && tasks.people.length ? 'people' : 'leaders')
  const [query, setQuery] = useState('')
  const [division, setDivision] = useState('')
  const [task, setTask] = useState<Task>()
  const [checks, setChecks] = useState(false)
  const m = diagnosis.metrics
  if (!sheet || !m.accepted) return <div className="vt panel">
    <h2>{filename || 'Archivo mensual'}</h2>
    <p role="alert">{!sheet ? model.causes[0]?.problem + ' ' + model.causes[0]?.nextStep :
      !m.imported ? 'No hay registros legibles para analizar.' : 'Sin fichas aceptadas. Revise los datos del Excel.'}</p>
    <FileChecks sheet={sheet} diagnosis={diagnosis} model={model} navigate={navigate} />
  </div>

  const items = section === 'leaders' ? tasks.leaders : filterPeople(tasks.people, query, division)
  const filtered = !!(query || division)
  return <div className="vt">
    <div className="vt-overview">
      <div>
        <button className="vt-file" aria-expanded={checks} title="Ver detalles del archivo"
          onClick={() => setChecks(!checks)}>
          <Icon name="file" />{filename || 'Archivo mensual'}<Icon name="down" />
        </button>
        <div className="vt-meta">
          <span><b>{m.evaluated.toLocaleString('es-PE')}</b> {m.evaluated === 1 ? 'registro analizado' : 'registros analizados'}</span>
          <span><b>{m.declaredDivisions}</b> {m.declaredDivisions === 1 ? 'división revisada' : 'divisiones revisadas'}</span>
        </div>
      </div>
      <Download tasks={tasks} />
    </div>
    {checks && <FileChecks sheet={sheet} diagnosis={diagnosis} model={model} navigate={navigate} />}
    <section className="panel vt-main">
      <div role="group" className="vt-switch" aria-label="Qué revisar">
        {(Object.keys(sections) as (keyof typeof sections)[]).map(key =>
          <button key={key} aria-pressed={section === key} onClick={() => setSection(key)}>
            <Icon name={key === 'leaders' ? 'person' : 'people'} />
            <span>{sections[key]}</span><b>{tasks[key].length.toLocaleString('es-PE')}</b>
          </button>)}
      </div>
      {section === 'people' && !!tasks.people.length && <div className="vt-search">
        <label><Icon name="search" /><input type="search" autoComplete="off" aria-label="Buscar por nombre"
          placeholder="Buscar por nombre o jefe" value={query} onChange={e => setQuery(e.target.value)} /></label>
        <select aria-label="Filtrar por división" value={division} onChange={e => setDivision(e.target.value)}>
          <option value="">Todas las divisiones</option>
          {model.divisions.filter(g => g.pending.length || g.additional.length)
            .map(g => <option key={g.key} value={g.name}>{g.name}</option>)}
        </select>
        {filtered && <><button onClick={() => { setQuery(''); setDivision('') }}>Limpiar filtros</button>
          <small aria-live="polite">{items.length} de {tasks.people.length}</small></>}
      </div>}
      {items.length ? <TaskTable key={JSON.stringify([section, query, division])} section={section} items={items} open={setTask} /> :
        <p className="vt-empty">{section === 'leaders' ? 'No hay jefes pendientes de revisión.' :
          filtered ? 'No hay coincidencias. Pruebe con otro nombre o división.' : 'No hay colaboradores sin vincular en las divisiones revisadas.'}</p>}
    </section>
    {task && <TaskDetail task={task} sheet={sheet} diagnosis={diagnosis} navigate={navigate} dismiss={() => setTask(undefined)} />}
  </div>
}
