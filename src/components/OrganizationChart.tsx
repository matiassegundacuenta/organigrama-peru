import { useEffect, useMemo, useRef, useState } from 'react'
import ElkConstructor, { type ELK } from 'elkjs/lib/elk-api'
import workerUrl from 'elkjs/lib/elk-worker.min.js?url'
import { chartDesign } from '../config/chartDesign'
import { buildOrganizationView } from '../engine/organizationView'
import { normalizeText } from '../engine/validation'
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

function PowerPointButton({ layout, title }: { layout?: LayoutResult; title: string }) {
  const [busy, setBusy] = useState(false)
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
    <button className="primary" disabled={!layout || layout.model.incomplete || busy} onClick={download}>
      {busy ? 'Generando PowerPoint…' : 'Exportar PowerPoint (.pptx)'}
    </button>
    {warning && <div className="chart-warning warning" role="alert">{warning}</div>}
  </>
}

function warnings(view: OrganizationView) {
  const messages: string[] = []
  if (!view.rootIds.length) messages.push('Sin raíz identificada')
  if (view.rootIds.length > 1) messages.push(`Raíces de la vista: ${view.rootIds.length}`)
  if (view.unresolvedLeaderNames.length) messages.push(`Jefaturas sin resolver: ${view.unresolvedLeaderNames.length}`)
  if (view.outsideBranchIds.length) messages.push(`Fuera de las ramas identificadas: ${view.outsideBranchIds.length}`)
  if (view.affectedIds.length) messages.push(`Pendientes o bloqueados: ${view.affectedIds.length}`)
  if (view.issues.some(issue => issue.code === 'E005')) messages.push('Se omiten los vínculos circulares')
  if (view.issues.some(issue => issue.status === 'rejected')) messages.push('Hay filas rechazadas')
  if (view.issues.some(issue => issue.code === 'E008')) messages.push('Revisar configuración funcional')
  return messages.join(' · ')
}

export default function OrganizationChart({ graph, review }: { graph: HierarchyResult; review: () => void }) {
  const [kind, setKind] = useState<ViewOptions['kind']>('corporate')
  const [selectedDivision, setDivision] = useState('')
  const [selectedArea, setArea] = useState('')
  const [direct, setDirect] = useState(false)
  const [relative, setRelative] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [presentation, setPresentation] = useState(false)
  const panel = useRef<HTMLElement>(null)
  const divisions = useMemo(() => choices(graph.employees.map(e => e.original.division)), [graph])
  const division = selectedDivision || divisions[0]
  const areas = useMemo(() => choices(graph.employees.filter(e =>
    normalizeText(e.original.division) === normalizeText(division)).map(e => e.original.area)), [graph, division])
  const area = selectedArea || areas[0]
  const title = kind === 'corporate' ? 'Organigrama corporativo' :
    kind === 'division' ? `Organigrama de gerencia · ${division}` : `Organigrama de área · ${area} · ${division}`
  const heading = title + (direct ? ' · Reportes directos' : '')
  const levels = relative && kind !== 'corporate' ? 'relative' : 'corporate'
  const view = useMemo(() => buildOrganizationView(graph, {
    kind, division, area, levels, reports: direct ? 'direct' : 'all',
  }), [graph, kind, division, area, levels, direct])
  const contextCount = view.nodes.filter(node => node.kind === 'context').length + view.externalManagers.length
  const layout = useLayout(view)
  const selection = JSON.stringify([kind, division, area, direct, levels])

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
        <select value={kind} onChange={event => setKind(event.target.value as ViewOptions['kind'])}>
          <option value="corporate">Corporativa</option>
          <option value="division">Por gerencia</option>
          <option value="area">Por área</option>
        </select>
      </label>
      {kind !== 'corporate' && <label>Gerencia
        <select value={division} onChange={event => { setDivision(event.target.value); setArea('') }}>
          {divisions.map(value => <option key={value}>{value}</option>)}
        </select>
      </label>}
      {kind === 'area' && <label>Área
        <select value={area} onChange={event => setArea(event.target.value)}>
          {areas.map(value => <option key={value}>{value}</option>)}
        </select>
      </label>}
      <label>Alcance
        <select value={direct ? 'direct' : 'all'} onChange={event => setDirect(event.target.value === 'direct')}>
          <option value="all">Todos los niveles</option>
          <option value="direct">Reportes directos</option>
        </select>
      </label>
      {kind !== 'corporate' && <label className="chart-relative">
        <input type="checkbox" checked={relative} onChange={event => setRelative(event.target.checked)} />
        Reiniciar niveles desde la raíz de la vista
      </label>}
    </div>
    {view.incomplete && <div className="chart-warning warning" role="status">
      <span><strong>Estructura incompleta. Exportación deshabilitada.</strong> {warnings(view)}</span>
      <button onClick={review}>Ir a Validación</button>
    </div>}
    <div className="chart-bar">
      <strong>{view.employeeCount} {view.employeeCount === 1 ? 'colaborador' : 'colaboradores'}</strong>
      {contextCount > 0 && <span>Contexto sin contar: {contextCount}</span>}
      {view.otherDivisionIds.length > 0 && <span>De otras gerencias: {view.otherDivisionIds.length}</span>}
      <span className="chart-key">Jerárquica</span>
      <span className="chart-key dotted">Funcional</span>
      <button onClick={() => setPresentation(!presentation)} aria-pressed={presentation}>
        {presentation ? 'Volver a vista interactiva' : 'Presentación 16:9'}
      </button>
      <button onClick={toggleScreen} aria-pressed={expanded}>
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
          <path d="M1 6V1H6M10 1H15V6M15 10V15H10M6 15H1V10" />
        </svg>{expanded ? 'Salir de pantalla completa' : 'Pantalla completa'}
      </button>
      <PowerPointButton key={selection} layout={layout === 'error' ? undefined : layout} title={heading} />
    </div>
    <div className={presentation ? 'chart-stage presentation' : 'chart-stage'}>
      <div className="chart-page">
        <h2>{heading}</h2>
        <div className="chart-surface">
          {view.nodes.length === 0 ? <p role="status">No hay cajas para esta selección.</p> :
            !layout ? <p role="status">Distribuyendo las cajas…</p> :
            layout === 'error' ? <p role="alert">No se pudo distribuir el organigrama. Revisa la vista o vuelve a intentarlo.</p> :
            <ChartCanvas key={selection} model={layout.model} presentation={presentation} />}
        </div>
      </div>
    </div>
  </section>
}
