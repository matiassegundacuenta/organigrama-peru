import { useMemo, useState } from 'react'
import type { Page } from '../../App'
import type { Sheet } from '../../services/review'
import type { DiagnosticCause, Evidence, FieldRequest, FteDiagnosis, ViewImpact } from '../../types/fteValidation'
import { Badge, DetailPanel, PagedList } from './Elements'
import { labels, valueOf, type CauseRow } from './model'
import { Icon } from '../Icon'

interface DetailProps {
  dismiss?: () => void
  item: CauseRow
  sheet?: Sheet
  diagnosis: FteDiagnosis
  navigate: (page: Page) => void
}

const effects = {
  general: 'Solo en la revisión general', notice: 'Aviso', blocking: 'Impide completar la vista',
  'not-evaluated': 'Sin evaluar', 'resolved-locally': 'Resuelto en esta vista', outside: 'No aplica a esta vista',
}

function scope({ options }: ViewImpact, item: CauseRow) {
  if (options.kind === 'area') return options.division + ' · ' + options.area
  if (options.kind === 'division') return item.divisions[item.divisionKeys.indexOf(options.division)] ?? options.division
  return options.kind === 'corporate' ? 'Corporativa' : 'Estructura directiva Perú'
}

function location(ev: Evidence) {
  const cell = ev.cell
  if (!cell) return ev.detail ?? (ev.row ? 'Fila ' + ev.row : ev.sheet ?? 'Archivo')
  const field = 'header' in cell ? cell.header.original : 'Encabezado'
  return <><strong>{cell.sheet} · Fila {cell.row} · Columna {cell.column} · {cell.address}</strong>
    <div>{field} · <span className="vt-literal">{valueOf(ev)}</span></div>
    {ev.subject && <small>{[ev.subject.original.fullName, ev.subject.original.division,
      ev.subject.original.area, ev.subject.original.position].filter(Boolean).join(' · ')}</small>}
    {!!ev.manager?.candidateRows.length && <details><summary>Fichas candidatas ({ev.manager.candidateRows.length})</summary>
      <PagedList items={ev.manager.candidateRows} render={row => 'Fila ' + row} /></details>}
    {!!ev.manager?.suggestions?.length && <details><summary>Nombres parecidos por revisar</summary>
      <PagedList items={ev.manager.suggestions} render={row => 'Fila ' + row} /></details>}
  </>
}

function requests(title: string, items?: readonly FieldRequest[]) {
  if (!items?.length) return null
  const sharedReason = items.length > 1 && items.every(item => item.reason === items[0].reason)
  return <div className={sharedReason ? 'vt-fields' : undefined}><h4>{title}</h4>
    {sharedReason && <p>{items[0].reason}</p>}
    <PagedList items={items} render={r => <>
      <strong>{labels[r.field]}</strong>
      {r.address ? ' · ' + r.address : r.column ? ' · Columna ' + r.column : r.row ? ' · Fila ' + r.row : ''}
      {!sharedReason && <div>{r.reason}</div>}
    </>} />
  </div>
}

function person(sheet: Sheet, row: number) {
  const cells = sheet.trace.rows.get(row)?.cells
  return <><strong>{cells?.fullName.original || 'Nombre sin indicar'}</strong>
    {' · Fila '}{row} · {cells?.division.original || 'Sin división'}
    <small>{[cells?.area.original, cells?.position.original].filter(Boolean).join(' · ')}</small></>
}

export function PersonPath({ row, sheet, diagnosis, compact }: {
  row: number; sheet: Sheet; diagnosis: FteDiagnosis; compact?: boolean
}) {
  const [path, setPath] = useState<ReturnType<FteDiagnosis['pathFor']>>()
  return <>
    <div className="vt-line">{!compact && <div>{person(sheet, row)}</div>}
      <button aria-expanded={!!path} onClick={() => setPath(path ? undefined : diagnosis.pathFor(row))}>
        {path ? 'Ocultar cadena' : compact ? 'Ver jefes en la estructura corporativa' : 'Ver cadena'}
      </button>
    </div>
    {path && <div className="vt-chain">
      <b>A quién reporta</b>
      <PagedList items={path.rows} render={n => <><span aria-hidden="true">↑ </span>{person(sheet, n)}</>} />
      {path.lastLink && <p>Última relación confirmada · Fila {path.lastLink[0]} → fila {path.lastLink[1]}</p>}
      {path.breakCell && <p>La cadena se interrumpe en {path.breakCell.address} · {path.breakCell.original || 'Sin jefe indicado'}</p>}
      {path.end === 'root' && <p>Llega al jefe principal confirmado.</p>}
      {path.end === 'cycle' && <p>La cadena regresa a una persona que ya aparece en el recorrido.</p>}
    </div>}
  </>
}

function Affected({ cause, sheet, diagnosis }: { cause: DiagnosticCause; sheet: Sheet; diagnosis: FteDiagnosis }) {
  const { direct, indirect, declarants, unidentified } = cause.affected
  return <>
    <h3>Personas afectadas</h3>
    {([['Directas', direct], ['Indirectas', indirect]] as const).map(([title, rows]) =>
      <details className="vt-people" key={title}>
        <summary>{title} ({rows.length})</summary>
        {title === 'Indirectas' && !!rows.length && <p>Revise primero al jefe del equipo. Conserve las relaciones correctas.</p>}
        {rows.length ? <PagedList items={rows} render={row => <PersonPath row={row} sheet={sheet} diagnosis={diagnosis} />} />
          : <p>Sin personas identificadas en este grupo.</p>}
      </details>)}
    {!!declarants.length && <details className="vt-people"><summary>Declaraciones de jefe de división ({declarants.length})</summary>
      <PagedList items={declarants} render={row => person(sheet, row)} /></details>}
    {!!unidentified.length && <details className="vt-people"><summary>Filas sin identidad verificable ({unidentified.length})</summary>
      <PagedList items={unidentified} render={row => person(sheet, row)} /></details>}
  </>
}

function fields(items: readonly FieldRequest[]) {
  return [...new Set(items.map(item => labels[item.field]))].join(', ')
}

export function CauseDetail({ item, sheet, diagnosis, navigate, dismiss }: DetailProps) {
  const { cause } = item
  const { action } = cause
  const canReviewRoot = item.types.some(code => code === 'V14' || code === 'V07' || code === 'V25')
  const moreDivisions = item.divisions.length > 2
  return <DetailPanel heading="Detalle del caso" title={item.title} dismiss={dismiss}>
    {!!item.divisions.length && <p>{item.divisions.length === 1 ? 'División afectada' : 'Divisiones afectadas'} · {item.divisions.slice(0, 2).join(' · ')}
      {moreDivisions && ' y ' + (item.divisions.length - 2) + ' más'}</p>}
    <div className="vt-problem" id="vt-problem"><Badge state={cause.severity} /><strong>{item.problem}</strong></div>
    {item.manager && <p className="vt-manager">Jefe directo · <strong>{item.manager}</strong></p>}
    <section className="vt-next">
      <h3>{action.owner === 'support' ? 'Qué pedir a soporte' : cause.severity === 'blue' ? 'Recomendación' : 'Qué hacer'}</h3>
      <p>{item.nextStep}</p>
      {!!action.missing.length && <p><strong>{action.newRecord === 'requires-confirmation' ?
        'Si se confirma el alta' : 'Datos faltantes'}</strong> · {fields(action.missing)}</p>}
      {!!action.corrections?.length && <p><strong>Por corregir o confirmar</strong> · {fields(action.corrections)}</p>}
      {canReviewRoot && diagnosis.metrics.accepted > 0 && <>
        <p>En la vista Corporativa, abra Opciones avanzadas para revisar el jefe principal.</p>
        <button onClick={() => { dismiss?.(); navigate('tree') }}><Icon name="tree" />Ir a Organigramas</button>
      </>}
    </section>
    <CaseSupport item={item} sheet={sheet} diagnosis={diagnosis} />
  </DetailPanel>
}

export function CaseSupport({ item, sheet, diagnosis }: Pick<DetailProps, 'item' | 'sheet' | 'diagnosis'>) {
  const { cause } = item
  const { action } = cause
  const { cells, codes } = useMemo(() => {
    const positions = new Map<string, Evidence>()
    const codes = new Set<string>()
    for (const issue of cause.issues) {
      codes.add(issue.code)
      for (const ev of issue.evidence) {
        if (ev.originalIssue) codes.add(ev.originalIssue.code)
        if (ev.cell) {
          const key = ev.cell.sheet + '/' + ev.cell.address
          if (ev.manager || !positions.has(key)) positions.set(key, ev)
        }
      }
    }
    return { cells: [...positions.values()], codes: [...codes] }
  }, [cause])
  const moreDivisions = item.divisions.length > 2
  return <>
    <details className="vt-impact">
      <summary><strong>Impacto en el organigrama</strong><small>{item.impact}</small></summary>
      {item.recovered && <p>El jefe provisional permite mostrar al equipo sin sumarlo a la plantilla.</p>}
      <PagedList items={cause.impacts} render={impact => <>
        <strong>{scope(impact, item)} · {effects[impact.effect]}</strong><details><summary>Ver motivo original</summary><p>{impact.reason}</p></details>
        {!!impact.affectedRows.length && <details><summary>Filas relacionadas ({impact.affectedRows.length})</summary>
          <PagedList items={impact.affectedRows} render={row => 'Fila ' + row} /></details>}
      </>} />
    </details>
    {sheet && <Affected cause={cause} sheet={sheet} diagnosis={diagnosis} />}
    <h3>Detalles avanzados</h3>
    {(!!cells.length || !!item.pending) && <details className="vt-references">
      <summary>Dónde corregir · Referencias y celdas del Excel</summary>
      {requests('Datos faltantes', action.missing)}
      {requests('Valores por corregir o confirmar', action.corrections)}
      {!!cells.length && <PagedList items={cells} render={location} size={5} />}
    </details>}
    <details className="vt-evidence"><summary>Evidencias adicionales ({cause.issues.length})</summary>
      {!cause.issues.some(issue => issue.recommendation === action.recommendation) &&
        <p>Recomendación original · {action.recommendation}</p>}
      {moreDivisions && <><h4>Divisiones</h4><PagedList items={item.divisions} render={name => name} /></>}
      <PagedList items={cause.issues} size={5} render={issue => <>
        <strong>{issue.description}</strong>
        {issue.recommendation && <p>{issue.recommendation}</p>}
        {!!issue.evidence.length && <details><summary>Ver evidencia ({issue.evidence.length})</summary>
          <PagedList items={issue.evidence} size={5} render={ev => <>
            {location(ev)}
            {!ev.cell && ev.subject && sheet && <div>{person(sheet, ev.subject.row)}</div>}
            {ev.cell && ev.detail && <div>{ev.detail}</div>}
          </>} />
        </details>}
      </>} />
    </details>
    <details><summary>Información técnica</summary><p>Códigos de diagnóstico y del generador · {codes.join(', ')}</p></details>
  </>
}
