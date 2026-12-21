import { lazy, Suspense, useMemo, useState } from 'react'
import type { Page } from '../App'
import { normalizeText } from '../engine/validation'
import { divisionSuperiors } from '../engine/organizationView'
import { reviewSheet, type Finding, type Sheet } from '../services/review'
import type { ChartFilters } from './OrganizationChart'
import { Icon } from './Icon'
import { ValidatorSession } from './validator/ValidatorSession'

const OrganizationChart = lazy(() => import('./OrganizationChart'))

const statuses = {
  pending: 'Pendiente', rejected: 'Rechazada', blocked: 'Bloqueada', notice: 'Aviso',
}

export function Issues({ findings }: { findings: Finding[] }) {
  const [open, setOpen] = useState(false)
  return <details onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>Ver incidencias del archivo</summary>
    {open && <>
      {findings.length === 0 ? <p>No se detectaron incidencias.</p> :
        <div className="scroll">
          <table>
            <thead><tr>{['Severidad', 'Código', 'Hoja', 'Fila', 'Descripción', 'Estado']
              .map(label => <th key={label}>{label}</th>)}</tr></thead>
            <tbody>{findings.map(({ issue, sheet, row }, index) =>
              <tr key={index}>
                <td><span className={issue.severity}>{issue.severity === 'error' ? 'Error' : 'Advertencia'}</span></td>
                <td>{issue.code}</td><td>{sheet}</td><td>{row ?? '—'}</td>
                <td>{issue.description}</td><td>{statuses[issue.status]}</td>
              </tr>)}</tbody>
          </table>
        </div>}
    </>}
  </details>
}

export function Review({ sheet, filename, page, navigate, superiors, changeSuperior, loadKey }: {
  loadKey?: number
  superiors: ReadonlyMap<string, string>
  changeSuperior: (division: string, id: string) => void
  sheet: Sheet; filename: string
  page: Page; navigate: (page: Page) => void
}) {
  const [filters, setFilters] = useState<ChartFilters>({
    kind: 'division', selectedDivision: '', selectedArea: '', relative: true, direct: false, presentation: false,
  })
  const [selected, setSelected] = useState<string[]>([])
  const [approved, setApproved] = useState<string[]>([])
  const [search, setSearch] = useState('')
  const report = useMemo(() => reviewSheet(sheet, approved), [sheet, approved])
  const invalid = useMemo(() => [...superiors].filter(([division, id]) =>
    !divisionSuperiors(report.graph, division).some(e => e.id === id)), [report, superiors])
  const validator = <ValidatorSession active={page === 'validator'} report={report} result={sheet}
    filename={filename} loadKey={loadKey} navigate={navigate} />
  if (page === 'validator') return <>{validator}</>
  if (page === 'tree') {
    if (!report.employees) return <>{validator}<section className="panel">
      <h2><Icon name="alert" />Estructura incompleta</h2>
      <p>No hay colaboradores aceptados. Revisa el archivo y las incidencias.</p>
      <button onClick={() => navigate('upload')}>Cargar FTE</button>
    </section></>
    return <>{validator}<Suspense fallback={<p role="status">Cargando organigramas…</p>}>
      <OrganizationChart graph={report.graph} filters={filters} setFilters={setFilters}
        superiors={superiors} changeSuperior={changeSuperior}>
        <CorporateRoots accepted={report.accepted} approved={approved} setApproved={setApproved}
          selected={selected} setSelected={setSelected} search={search} setSearch={setSearch} />
      </OrganizationChart>
    </Suspense></>
  }

  const errors = report.findings.filter(({ issue }) => issue.severity === 'error').length
  return <>{validator}<section className="panel">
    <div className="bar">
      <strong>{filename} · Hoja {sheet.sheet}</strong>
      <button onClick={() => navigate('validator')}><Icon name="validator" />Ver diagnóstico</button>
      {report.employees > 0 && <button className="primary" onClick={() => navigate('tree')}>
        <Icon name="tree" />Ver organigramas
      </button>}
    </div>
    {!report.employees && <div role="alert">{!sheet.rows.length ? 'La hoja está vacía. Carga un archivo con colaboradores.' :
      'Estructura incompleta. Todas las filas fueron rechazadas.'}</div>}
    {invalid.map(([division]) => <div key={division} className="warning" role="alert">
      El líder superior de «{division}» ya no es válido para la jerarquía actual. Se usa la vista original.
      <button onClick={() => changeSuperior(division, '')}>Restablecer líder de {division}</button>
    </div>)}
    <div className="metrics">
      {Object.entries({
        Colaboradores: report.employees, Divisiones: report.divisions,
        Áreas: report.areas, Incidencias: report.findings.length,
      }).map(([label, count]) => <div key={label}>{label}<strong>{count}</strong></div>)}
    </div>
    <p>Se incluyen colaboradores pendientes y se cuentan las áreas por división. Filas rechazadas: {report.rejected}.</p>
    {report.findings.length > 0 && <p>Errores: {errors} · Advertencias: {report.findings.length - errors}</p>}
    {approved.length > 0 && <p>{report.complete ? 'Estructura corporativa completa.' :
      'Estructura corporativa incompleta. Puedes revisar cada gerencia o área por separado.'}</p>}
    {sheet.styleWarning && <p role="status" className="warning">{sheet.styleWarning}</p>}
    <Issues findings={report.findings} />
  </section></>
}

function CorporateRoots({ accepted, approved, setApproved, selected, setSelected, search, setSearch }: {
  accepted: ReturnType<typeof reviewSheet>['accepted']
  approved: string[]; setApproved: (ids: string[]) => void
  selected: string[]; setSelected: (ids: string[]) => void
  search: string; setSearch: (value: string) => void
}) {
  const editing = !approved.length
  const query = normalizeText(search)
  const options = accepted.filter(({ normalized: person, row }) =>
    editing ? normalizeText([person.fullName, person.position, row].join(' ')).includes(query)
      : approved.includes(person.id))

  return <section className="panel">
    <h2><Icon name="tree" />Raíces corporativas</h2>
    {editing && <>
      <p>Selecciona solo a quienes deban ocupar el nivel 1. Al confirmar se omitirá su jefe directo para esta carga, salvo si hay ambigüedad o un ciclo entre personas.</p>
      <input type="search" placeholder="Buscar por nombre, puesto o fila" aria-label="Buscar raíces"
        value={search} onChange={event => setSearch(event.target.value)} />
    </>}
    <div className="options">
      {options.map(({ normalized: { id }, original: person, row }) =>
        <label key={id}>
          {editing && <input type="checkbox" checked={selected.includes(id)}
            onChange={event => setSelected(event.target.checked ?
              [...selected, id] : selected.filter(item => item !== id))} />}
          <span><strong>{person.fullName}</strong> · {person.position} · Fila {row}
            <small>Jefe directo en Excel: {person.directManager.trim() || 'Sin indicar'}</small>
          </span>
        </label>)}
      {!options.length && <p>Sin coincidencias.</p>}
    </div>
    {editing ? <button disabled={!selected.length} className="primary"
      onClick={() => { setSearch(''); setApproved(selected) }}>Confirmar raíces ({selected.length})</button> :
      <button onClick={() => setApproved([])}>Cambiar raíces</button>}
  </section>
}
