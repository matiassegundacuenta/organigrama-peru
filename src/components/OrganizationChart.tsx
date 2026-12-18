import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import ElkConstructor, { type ELK } from 'elkjs/lib/elk-api'
import workerUrl from 'elkjs/lib/elk-worker.min.js?url'
import { chartDesign } from '../config/chartDesign'
import { buildOrganizationView, divisionSuperiors } from '../engine/organizationView'
import { normalizeText } from '../engine/validation'
import { powerPointLayout } from '../exporters/powerPointLayout'
import { layoutOrganization } from '../layout/layoutOrganization'
import type { MeasureText } from '../layout/visualModel'
import type { HierarchyResult } from '../types/hierarchy'
import type { OrganizationView, ViewOptions } from '../types/organizationView'
import type { VisualModel } from '../types/visualModel'
import { ChartCanvas } from './ChartCanvas'
import './OrganizationChart.css'

const { colors, font, line, slide, box } = chartDesign
const designStyle = {
  backgroundColor: colors.background,
  ...Object.fromEntries(Object.entries(colors).map(([key, value]) => ['--chart-' + key, value])),
  '--chart-font': font.family, '--chart-heading': font.title + 'px',
  '--chart-bold': font.bold + 'px', '--chart-regular': font.regular + 'px',
  '--chart-note': font.note + 'px', '--chart-line': font.line + 'px',
  '--chart-radius': box.radius + 'px', '--chart-solid': line.hierarchical + 'px',
  '--chart-dotted': line.functional + 'px', '--chart-dash': line.dash,
  '--chart-ratio': slide.width + ' / ' + slide.height,
  '--chart-margin': 100 * slide.margin / slide.width + '%', '--chart-frame': slide.frame + 'px',
}

function choices(values: string[]) {
  const unique = new Map(values.map(value => [normalizeText(value), value.trim()]))
  return [...unique.keys()].sort().map(key => unique.get(key)!)
}

type LayoutResult = { model: VisualModel; measure: MeasureText }

function useLayout(view: OrganizationView) {
  const [result, setResult] = useState<{ view: OrganizationView; layout: LayoutResult | 'error' }>()
  useEffect(() => {
    if (!view.nodes.length) return
    let current = true
    let elk: ELK | undefined
    function fail() {
      if (current) setResult({ view, layout: 'error' })
    }
    async function generate() {
      const canvas = document.createElement('canvas').getContext('2d')
      if (!canvas) throw new Error('No se pudo medir el texto.')
      const worker = new Worker(workerUrl)
      worker.onerror = fail
      elk = new ElkConstructor({ workerFactory: () => worker, algorithms: ['layered'] })
      const measure: MeasureText = (text, bold) => {
        canvas.font = `${bold ? 'bold ' + font.bold : font.regular}px ${font.family}`
        return canvas.measureText(text).width
      }
      const model = await layoutOrganization(view, elk, measure)
      if (current) setResult({ view, layout: { model, measure } })
    }
    void generate().catch(fail)
    return () => {
      current = false
      elk?.terminateWorker()
    }
  }, [view])

  // Al cambiar de filtros nunca se presenta ni se exporta la distribución anterior.
  return result?.view === view ? result.layout : undefined
}

export function PowerPointButton({ layout, title }: { layout?: LayoutResult; title: string }) {
  const [busy, setBusy] = useState(false)
  const fit = useMemo(() => layout && powerPointLayout(layout.model, title, layout.measure), [layout, title])
  const [warning, setWarning] = useState('')
  async function download() {
    if (!layout || busy) return
    setBusy(true)
    setWarning('')
    try {
      const { createPowerPoint } = await import('../exporters/powerPoint')
      const result = createPowerPoint(layout.model, title, layout.measure)
      if (result.presentation) await result.presentation.writeFile({ fileName: 'Organigrama.pptx' })
      else setWarning(result.warning)
    } catch {
      setWarning('No se pudo generar el PowerPoint. Vuelve a intentarlo.')
    } finally {
      setBusy(false)
    }
  }
  return <>
    <button className="primary" disabled={!fit || !!fit.error || busy} onClick={download}>
      {busy ? 'Generando PowerPoint…' : 'Exportar PowerPoint (.pptx)'}
    </button>
    {fit?.notice && <small role="status">{fit.notice}</small>}
    {(warning || (fit?.error && !layout?.model.incomplete)) &&
      <div className="chart-warning warning" role="alert">{warning || fit?.error}</div>}
  </>
}

function warnings(view: OrganizationView) {
  const messages: string[] = []
  if (view.missingCorporateLevels) messages.push('Faltan niveles corporativos. Prueba reiniciar los niveles de la vista.')
  if (!view.rootIds.length) messages.push('Sin raíz identificada')
  if (view.rootIds.length > 1) messages.push(`Raíces de la vista: ${view.rootIds.length}`)
  if (view.unresolvedLeaderNames.length) messages.push(`Confirma la jefatura en D. Referencias ambiguas o sin resolver: ${view.unresolvedLeaderNames.length}`)
  if (view.outsideBranchIds.length) messages.push(`Fuera de las ramas identificadas: ${view.outsideBranchIds.length}`)
  if (view.affectedIds.length) messages.push(`Pendientes o bloqueados: ${view.affectedIds.length}`)
  if (view.issues.some(issue => issue.code === 'E005')) messages.push('Se omiten los vínculos circulares')
  if (view.issues.some(issue => issue.status === 'rejected')) messages.push('Hay filas rechazadas')
  if (view.issues.some(issue => issue.code === 'E008')) messages.push('Revisar configuración funcional o ubicación local')
  return messages.join(' · ')
}

function SuperiorPicker({ graph, division, confirmed, change }: {
  graph: HierarchyResult; division: string; confirmed?: string; change: (id: string) => void
}) {
  const candidates = useMemo(() => divisionSuperiors(graph, division), [graph, division])
  const [index, setIndex] = useState(() => candidates.findIndex(e => e.id === confirmed))
  const draft = candidates[index]?.id
  return <div className="chart-filters">
    <label>Líder superior
      <select value={index} disabled={!candidates.length} onChange={event => setIndex(Number(event.target.value))}>
        <option value={-1}>{candidates.length ? 'Selecciona un superior' : 'Sin ancestros comunes válidos'}</option>
        {candidates.map(({ id, original }, i) =>
          <option key={id} value={i}>{original.fullName} · {original.position} · {original.division}</option>)}
      </select>
    </label>
    <button disabled={!draft || draft === confirmed} onClick={() => draft && change(draft)}>
      {confirmed ? 'Confirmar cambio' : 'Confirmar líder'}
    </button>
    <button disabled={!confirmed && !draft} onClick={() => { setIndex(-1); change('') }}>Restablecer líder</button>
    {draft && draft !== confirmed && <span role="status">Confirma para aplicar el cambio a la vista y al PowerPoint.</span>}
  </div>
}

export interface ChartFilters {
  kind: ViewOptions['kind']
  selectedDivision: string
  selectedArea: string
  direct: boolean
  relative: boolean
  presentation: boolean
}

export default function OrganizationChart({ graph, children, filters, setFilters, superiors, changeSuperior }: {
  graph: HierarchyResult; children: ReactNode
  filters: ChartFilters; setFilters: (filters: ChartFilters) => void
  superiors: ReadonlyMap<string, string>; changeSuperior: (division: string, id: string) => void
}) {
  const { kind, selectedDivision, selectedArea, direct, relative, presentation } = filters
  const advanced = useRef<HTMLDetailsElement>(null)
  const [showOptions, setShowOptions] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const panel = useRef<HTMLElement>(null)
  const divisions = useMemo(() => choices(graph.employees.map(e => e.original.division)), [graph])
  const division = selectedDivision || divisions[0]
  const areas = useMemo(() => choices(graph.employees.filter(e =>
    normalizeText(e.original.division) === normalizeText(division)).map(e => e.original.area)), [graph, division])
  const area = selectedArea || areas[0]
  const selectable = kind === 'area' || kind === 'division'
  const title = kind === 'national' ? 'Estructura directiva Perú' : kind === 'corporate' ? 'Organigrama corporativo' :
    kind === 'division' ? `Organigrama de gerencia · ${division}` : `Organigrama de área · ${area} · ${division}`
  const heading = title + (direct ? ' · Reportes directos' : '')
  const levels = relative && selectable ? 'relative' : 'corporate'
  const superiorId = kind === 'division' ? superiors.get(normalizeText(division)) : undefined
  const view = useMemo(() => buildOrganizationView(graph, {
    kind, division, area, levels, superiorId, reports: direct ? 'direct' : 'all',
  }), [graph, kind, division, area, levels, direct, superiorId])
  const provisional = view.issues.find(issue => issue.code === 'E010')
  const details = view.impacts.filter(item => item.effect !== 'general' && item.issue.code !== 'E010')
  const needsRoots = levels === 'corporate' && !graph.rootIds.length && (!provisional || kind === 'national')
  const errors = view.issues.filter(issue => issue.severity === 'error').length
  const names = useMemo(() => new Map(graph.employees.map(e => [e.id, e.original])), [graph])
  const contextCount = view.nodes.filter(node => node.quantity === 0).length + view.externalManagers.length
  const layout = useLayout(view)
  const selection = JSON.stringify([kind, division, area, direct, levels, superiorId])

  useEffect(() => {
    function update() { setExpanded(document.fullscreenElement === panel.current) }
    function escape(event: KeyboardEvent) { if (event.key === 'Escape') setExpanded(false) }
    document.addEventListener('fullscreenchange', update)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('fullscreenchange', update)
      document.removeEventListener('keydown', escape)
    }
  }, [])
  async function toggleScreen() {
    if (document.fullscreenElement) await document.exitFullscreen()
    else if (expanded) setExpanded(false)
    else {
      try { await panel.current?.requestFullscreen() }
      catch { setExpanded(true) }
    }
  }

  return <section ref={panel} style={designStyle} className={expanded ? 'chart expanded' : 'chart'} aria-label="Organigrama">
    <div className="chart-filters">
      <label>Vista
        <select value={kind} onChange={event => setFilters({ ...filters, kind: event.target.value as ViewOptions['kind'] })}>
          <option value="corporate">Corporativa</option>
          <option value="division">Por gerencia</option>
          <option value="area">Por área</option>
          <option value="national">Estructura directiva Perú</option>
        </select>
      </label>
      {selectable && <label>Gerencia
        <select value={division} onChange={event => setFilters({ ...filters, selectedDivision: event.target.value, selectedArea: '' })}>
          {divisions.map(value => <option key={value}>{value}</option>)}
        </select>
      </label>}
      {kind === 'area' && <label>Área
        <select value={area} onChange={event => setFilters({ ...filters, selectedArea: event.target.value })}>
          {areas.map(value => <option key={value}>{value}</option>)}
        </select>
      </label>}
      <label>Alcance
        <select value={direct ? 'direct' : 'all'} onChange={event => setFilters({ ...filters, direct: event.target.value === 'direct' })}>
          <option value="all">Todos los niveles</option>
          <option value="direct">Reportes directos</option>
        </select>
      </label>
    </div>
    {needsRoots && <div className="chart-warning warning" role="status">
      <span><strong>Estructura incompleta. Exportación deshabilitada.</strong> Confirma las raíces para usar los niveles corporativos.
        {selectable && ' También puedes reiniciar los niveles desde la raíz de esta vista.'}</span>
      {!showOptions && <button onClick={() => {
        if (advanced.current) {
          advanced.current.open = true
          advanced.current.querySelector('summary')?.focus()
        }
      }}>Configurar raíces corporativas</button>}
    </div>}
    <details ref={advanced} className="advanced" onToggle={event => setShowOptions(event.currentTarget.open)}>
      <summary>Opciones avanzadas</summary>
      {selectable && <div className="chart-filters">
        <label className="chart-relative">
          <input type="checkbox" checked={relative}
            onChange={event => setFilters({ ...filters, relative: event.target.checked })} />
          Reiniciar niveles desde la raíz de la vista
        </label>
      </div>}
      {kind === 'division' && <SuperiorPicker key={JSON.stringify([division, superiorId, graph.rootIds])}
        graph={graph} division={division} confirmed={superiorId} change={id => changeSuperior(division, id)} />}
      {showOptions && levels === 'corporate' && children}
    </details>
    {view.invalidSuperior && <div className="chart-warning warning" role="alert">
      El líder guardado ya no es un ancestro válido. Se muestra la gerencia original. Selecciona otro líder en Opciones avanzadas o restablécelo.
    </div>}
    {view.incomplete && !needsRoots && <div className="chart-warning warning" role="status">
      <span><strong>Estructura incompleta. Exportación deshabilitada.</strong> {warnings(view)}</span>
    </div>}
    {view.national && <div className="chart-bar">
      <strong>Directivos representados: {view.national.represented}</strong>
      <span>Plantilla nacional válida: {view.national.workforce}</span>
      {!!view.national.unconfirmed.length && <details>
        <summary>Jefaturas sin enlace confirmado ({view.national.unconfirmed.length})</summary>
        <ul className="scroll">{view.national.unconfirmed.map((name, i) => <li key={i}>{name}</li>)}</ul>
      </details>}
      {!!view.unresolvedLeaderNames.length && <span>Divisiones por revisar: {view.unresolvedLeaderNames.join(', ')}</span>}
    </div>}
    {!view.national && view.pending.length > 0 && <details key={selection + 'pending'} className="advanced">
      <summary>Pendientes de vinculación ({view.pending.length})</summary>
      <ul className="scroll">{view.pending.map(({ id, reason }, index) => {
        const person = names.get(id)
        return <li key={index}>{person?.fullName} · Jefatura declarada en F: {person?.directManager || 'Sin indicar'} · {reason}</li>
      })}</ul>
    </details>}
    {view.issues.length > 0 && <div className="chart-bar">
      <span className={errors ? 'error' : 'warning'}>Errores: {errors} · Advertencias: {view.issues.length - errors}</span>
      {provisional && <span role="status" className="warning">{provisional.code} · Líder provisional. {provisional.description}</span>}
      {details.length > 0 && <details key={selection}>
        <summary>Ver detalles</summary>
        <ul className="scroll">{details.map(({ issue, effect, reason, affectedIds }, index) => <li key={index}>
          <strong>{issue.severity === 'error' ? 'Error' : 'Advertencia'}</strong> · {issue.code} · {'row' in issue && `Fila ${issue.row} · `}{issue.description}
          {reason !== issue.description && <> · {reason}</>}
          {effect === 'blocking' && <> · Bloquea la exportación</>}
          {affectedIds.length > 0 && <> · Propios afectados: {affectedIds.length}</>}
          {names.has(issue.id) && <> · {names.get(issue.id)?.fullName}</>}
        </li>)}</ul>
      </details>}
    </div>}
    <div className="chart-bar">
      <strong>{view.employeeCount} {view.employeeCount === 1 ? 'colaborador' : 'colaboradores'}</strong>
      <span>Propios del ámbito: {view.scopeCount} · Vinculados: {view.linkedCount} · Directos: {view.directCount} · Indirectos: {view.indirectCount}</span>
      <span>Cajas: {view.nodes.length + view.externalManagers.length} · Filas rechazadas: {view.rejectedCount}</span>
      {contextCount > 0 && <span>Contexto sin contar: {contextCount}</span>}
      {view.otherDivisionIds.length > 0 && <span>De otras gerencias: {view.otherDivisionIds.length}</span>}
      <span className="chart-key">Jerárquica</span>
      <span className="chart-key dotted">Funcional</span>
      <span className="chart-key context">Contexto · 0 FTE</span>
      <span className="chart-key regional">Regional · marca del FTE</span>
      <button onClick={() => setFilters({ ...filters, presentation: !presentation })} aria-pressed={presentation}>
        {presentation ? 'Volver a vista interactiva' : 'Presentación 16:9'}
      </button>
      <button onClick={toggleScreen} aria-pressed={expanded}>
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
          <path d="M1 6V1H6M10 1H15V6M15 10V15H10M6 15H1V10" />
        </svg>{expanded ? 'Salir de pantalla completa' : 'Pantalla completa'}
      </button>
      <PowerPointButton key={JSON.stringify([selection, graph.rootIds])} layout={layout === 'error' ? undefined : layout} title={heading} />
    </div>
    {layout && layout !== 'error' && !view.incomplete && <small className="chart-bar">
      Las cajas y los textos son editables. Si mueves una caja en PowerPoint, ajusta sus líneas manualmente.
    </small>}
    <div className={presentation ? 'chart-stage presentation' : 'chart-stage'}>
      <div className="chart-page">
        <h2>{heading}</h2>
        <div className="chart-surface">
          {view.nodes.length === 0 ? <p role="status">No hay cajas para esta selección.</p> :
            !layout ? <p role="status">Distribuyendo las cajas…</p> :
            layout === 'error' ? <p role="alert">No se pudo distribuir el organigrama. Revisa la vista o vuelve a intentarlo.</p> :
            <ChartCanvas key={selection} model={layout.model} presentation={presentation} />}
        </div>
        {presentation && layout && layout !== 'error' && <div className="chart-legend">{layout.model.footer}</div>}
      </div>
    </div>
  </section>
}
