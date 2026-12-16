import { lazy, Suspense, useMemo, useState } from 'react'
import { normalizeText } from '../engine/validation'
import { divisionSuperiors } from '../engine/organizationView'
import { reviewSheet, type Finding, type Sheet } from '../services/review'
import { Icon } from './Icon'

const OrganizationChart = lazy(() => import('./OrganizationChart'))

const statuses = {
  pending: 'Pendiente', rejected: 'Rechazada', blocked: 'Bloqueada', notice: 'Aviso',
}

export function Issues({ findings }: { findings: Finding[] }) {
  return <section className="panel">
    <h2><Icon name="alert" />Incidencias ({findings.length})</h2>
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
  </section>
}

export function Review({ sheet, filename, replace, page, navigate, superiors, changeSuperior }: {
  superiors: ReadonlyMap<string, string>
  changeSuperior: (division: string, id: string) => void
  sheet: Sheet; filename: string; replace: () => void
  page: string; navigate: (page: 'check' | 'tree') => void
}) {
  const [selected, setSelected] = useState<string[]>([])
  const [approved, setApproved] = useState<string[]>([])
  const [search, setSearch] = useState('')
  const report = useMemo(() => reviewSheet(sheet, approved), [sheet, approved])
  const invalid = useMemo(() => [...superiors].filter(([division, id]) =>
    !divisionSuperiors(report.graph, division).some(e => e.id === id)), [report, superiors])
  const editing = !approved.length
  if (page === 'tree') {
    if (!report.employees) return <section className="panel">
      <h2><Icon name="alert" />Estructura incompleta</h2>
      <p>No hay colaboradores aceptados. Revisa el archivo y las incidencias.</p>
      <button onClick={() => navigate('check')}>Ir a Validación</button>
    </section>
    return <Suspense fallback={<p role="status">Cargando organigramas…</p>}>
      <OrganizationChart graph={report.graph} review={() => navigate('check')}
        superiors={superiors} changeSuperior={changeSuperior} />
    </Suspense>
  }
  if (page !== 'check') return null
  const query = normalizeText(search)
  const options = report.accepted.filter(({ normalized: person, row }) =>
    editing ? normalizeText([person.fullName, person.position, row].join(' ')).includes(query)
      : approved.includes(person.id))

  return <>
    <div className="bar"><span>{filename} · Hoja {sheet.sheet}</span>
      <button onClick={replace}><Icon name="upload" />Reemplazar Excel</button>
    </div>
    <div role="status" className={report.complete ? 'success' : 'warning'}>
      {!sheet.rows.length ? 'La hoja está vacía. Carga un archivo con colaboradores.' :
        !report.employees ? 'Estructura incompleta. Todas las filas fueron rechazadas.' :
        editing ? 'Jerarquía corporativa sin confirmar. Puedes revisar gerencias y áreas de forma independiente.' :
        report.complete ? 'Estructura completa. Se procesó la jerarquía.' :
        'Estructura incompleta. Revisa las incidencias pendientes, bloqueadas o rechazadas.'}
    </div>
    {invalid.map(([division]) => <div key={division} className="warning" role="alert">
      El líder superior de «{division}» ya no es válido para la jerarquía actual. Se usa la vista original.
      <button onClick={() => changeSuperior(division, '')}>Restablecer líder de {division}</button>
    </div>)}
    {editing && report.employees > 0 && <button onClick={() => navigate('tree')}>Ver gerencias y áreas</button>}
    <div className="metrics">
      {Object.entries({
        Colaboradores: report.employees, Divisiones: report.divisions,
        Áreas: report.areas, Incidencias: report.findings.length,
      }).map(([label, count]) => <div key={label}>{label}<strong>{count}</strong></div>)}
    </div>
    <p>Se incluyen colaboradores pendientes y se cuentan las áreas por división. Filas rechazadas: {report.rejected}.</p>
    {report.employees > 0 && <section className="panel">
      <h2><Icon name="tree" />Raíces corporativas</h2>
      {editing && <>
        <p>Selecciona solo a quienes deban ocupar el nivel 1. Al confirmar se omitirá su jefe directo para esta carga.</p>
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
        <><button className="primary" onClick={() => navigate('tree')}><Icon name="tree" />Ver organigramas</button>
          <button onClick={() => setApproved([])}>Cambiar raíces</button></>}
    </section>}
    <Issues findings={report.findings} />
  </>
}
