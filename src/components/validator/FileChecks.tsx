import { useState } from 'react'
import type { Page } from '../../App'
import type { Sheet } from '../../services/review'
import type { FteDiagnosis } from '../../types/fteValidation'
import { Badge, PagedList } from './Elements'
import { DivisionTable } from './DivisionTable'
import { CauseDetail } from './CauseDetail'
import { filterCauses, initialFilters, states, type CauseRow, type Model } from './model'
import { topics } from './language'

function Records({ model, sheet }: { model: Model; sheet: Sheet }) {
  const [state, setState] = useState('')
  const { corrections, confirmations, direct, indirect } = model.actions
  const filtered = model.records.filter(r => {
    if (state === 'correct') return corrections.has(r.row)
    if (state === 'confirm') return confirmations.has(r.row)
    if (state === 'indirect') return indirect.has(r.row)
    if (state === 'unlinked') return model.unlinked.has(r.row)
    return !state || state === r.state
  })
  return <>
    <div className="vt-line">
      <h2>Registros por estado</h2>
      <select aria-label="Estado del registro" value={state} onChange={e => setState(e.target.value)}>
        <option value="">Todos los estados</option>
        <option value="correct">Fichas por corregir</option>
        <option value="confirm">Campos por revisar</option>
        <option value="indirect">Impacto indirecto</option>
        <option value="unlinked">Pendientes de vincular</option>
        {Object.entries(states).map(([value, item]) =>
          model.records.some(r => r.state === value) && <option key={value} value={value}>{item.text}</option>)}
      </select>
    </div>
    <p>El estado indica cómo afecta el caso al colaborador. Solo cambie los datos que necesiten corrección.</p>
    {!filtered.length && <p className="vt-empty">No hay registros en este grupo.</p>}
    <PagedList key={state} items={filtered} size={12} render={record => {
      const cells = sheet.trace.rows.get(record.row)!.cells
      const unlinked = model.unlinked.get(record.row)
      return <div className="vt-line">
        <div>Fila {record.row} · <strong>{cells.fullName.original || 'Sin nombre legible'}</strong>
          <small>{[cells.division.original, cells.area.original, cells.position.original].filter(Boolean).join(' · ')}</small>
          {unlinked && <small>Pendiente de vincular · Jefe directo · {unlinked.manager}
            {unlinked.managerDivision && ' · ' + unlinked.managerDivision}</small>}
        </div>
        <div className="vt-line">
          {corrections.has(record.row) ? 'Ficha por corregir' : confirmations.has(record.row) ? 'Campos por revisar' :
            direct.has(record.row) ? 'Impacto directo' : null}
          {indirect.has(record.row) && <span className="vt-badge vt-blue">Impacto indirecto</span>}
          {(!indirect.has(record.row) || corrections.has(record.row) || confirmations.has(record.row)) &&
            <Badge state={record.state} />}
        </div>
      </div>
    }} />
  </>
}

export function FileChecks({ diagnosis, sheet, model, navigate }: {
  diagnosis: FteDiagnosis; sheet?: Sheet; model: Model; navigate: (page: Page) => void
}) {
  const [item, setItem] = useState<CauseRow>()
  const [filters, setFilters] = useState(initialFilters)
  const [divisions, setDivisions] = useState(false)
  const [records, setRecords] = useState(false)
  const m = diagnosis.metrics
  const results = filterCauses(model.causes, filters)
  return <section className="vt-checks">
    <div className="vt-line">
      {sheet ? <strong>Hoja · {sheet.sheet}</strong> : <strong>Sin evaluar</strong>}
      <button onClick={() => navigate('upload')}>{sheet ? 'Cambiar archivo u hoja' : 'Ir a Cargar FTE'}</button>
    </div>
    {sheet && <p>Fichas aceptadas · {m.accepted} · Fichas rechazadas · {m.rejected} · Filas sin evaluar · {m.unevaluated}</p>}
    {sheet?.styleWarning && <p>{sheet.styleWarning}</p>}
    {!!model.divisions.length && <details onToggle={e => setDivisions(e.currentTarget.open)}>
      <summary>Consultar el estado de cada división</summary>
      {divisions && <DivisionTable model={model} filter={key => {
        setFilters({ ...initialFilters, division: key ? '+' + key : '-' })
      }} />}
    </details>}
    {sheet && !!model.records.length && <details onToggle={e => setRecords(e.currentTarget.open)}>
      <summary>Consultar filas</summary>
      {records && <Records sheet={sheet} model={model} />}
    </details>}
    {!!model.causes.length && <>
      <h3>Observaciones de la hoja</h3>
      <div className="vt-filters">
        <label>Buscar<input type="search" autoComplete="off" value={filters.query}
          onChange={e => setFilters({ ...filters, query: e.target.value })} /></label>
        <label>Estado<select value={filters.severity} onChange={e => setFilters({ ...filters, severity: e.target.value })}>
          <option value="">Todos</option>
          {(['red', 'yellow', 'blue'] as const).map(s => <option key={s} value={s}>{states[s].text}</option>)}
        </select></label>
        <label>División<select value={filters.division} onChange={e => setFilters({ ...filters, division: e.target.value })}>
          <option value="">Todas</option>
          {model.divisions.map(g => <option key={g.key} value={g.key ? '+' + g.key : '-'}>{g.name}</option>)}
        </select></label>
        <label>Tipo de caso<select value={filters.type} onChange={e => setFilters({ ...filters, type: e.target.value })}>
          <option value="">Todos</option>
          {model.types.map(t => <option key={t} value={t}>{topics[t]}</option>)}
        </select></label>
        <label>Ordenar por<select value={filters.order} onChange={e => setFilters({ ...filters, order: e.target.value })}>
          <option value="priority">Prioridad</option><option value="impact">Más personas afectadas</option>
        </select></label>
        <button onClick={() => setFilters(initialFilters)}>Limpiar filtros</button>
      </div>
      {!results.length && <p>No hay coincidencias.</p>}
      <PagedList key={JSON.stringify(filters)} items={results} render={entry => <div className="vt-line">
        <div><strong>{entry.title}</strong> · {entry.problem}</div>
        <button onClick={() => setItem(entry)} aria-haspopup="dialog">Ver detalle</button>
      </div>} />
    </>}
    {item && <CauseDetail sheet={sheet} diagnosis={diagnosis} navigate={navigate} item={item} dismiss={() => setItem(undefined)} />}
  </section>
}
