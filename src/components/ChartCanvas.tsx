import { useCallback, useEffect, useMemo } from 'react'
import {
  BaseEdge, getViewportForBounds, Handle, Panel, Position, ReactFlow, useReactFlow, useStore,
  type Edge, type EdgeProps, type Node, type NodeProps,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { chartDesign } from '../config/chartDesign'
import type { VisualEdge, VisualModel, VisualNode } from '../types/visualModel'

type BoxNode = Node<{ box: VisualNode }, 'box'>
type LinkEdge = Edge<{ link: VisualEdge }, 'link'>

function Box({ data: { box } }: NodeProps<BoxNode>) {
  const level = [
    box.level !== null && 'Nivel de vista ' + box.level,
    box.corporateLevel !== null && 'Nivel corporativo ' + box.corporateLevel,
  ].filter(Boolean).join(' · ')
  return <div className={`chart-box ${box.isLeader ? 'leader' : box.kind} ${box.status}`} title={level}>
    <Handle type="target" position={Position.Top} />
    <strong>{box.title.join('\n')}</strong>
    <span>{box.subtitle.join('\n')}</span>
    {box.note && <small>{box.note}</small>}
    <Handle type="source" position={Position.Bottom} />
  </div>
}

function Link({ data }: EdgeProps<LinkEdge>) {
  if (!data) return null
  const { points, type } = data.link
  const path = points.map(({ x, y }, i) => `${i ? 'L' : 'M'}${x} ${y}`).join(' ')
  return <BaseEdge className={type} path={path} interactionWidth={0} />
}

const nodeTypes = { box: Box }
const edgeTypes = { link: Link }

type CanvasProps = { model: VisualModel; presentation?: boolean }

function Navigation({ model, presentation }: CanvasProps) {
  const { zoomIn, zoomOut, getViewport, setViewport, viewportInitialized } = useReactFlow()
  const width = useStore(state => state.width)
  const height = useStore(state => state.height)
  const padding = presentation ? 0 : 16
  const bottom = presentation ? 0 : 62
  const overflow = model.width * chartDesign.minReadableZoom > width - 2 * padding ||
    model.height * chartDesign.minReadableZoom > height - bottom - padding
  const fit = useCallback((overview = false) => {
    if (!viewportInitialized || !width || !height) return
    const bounds = { x: 0, y: 0, width: model.width, height: model.height }
    if (overflow && !overview) {
      const zoom = chartDesign.minReadableZoom
      const root = model.nodes.find(node => node.isLeader) ?? model.nodes[0]
      const x = width / 2 - (root.x + root.width / 2) * zoom
      void setViewport({ zoom, x: model.width * zoom < width ? (width - model.width * zoom) / 2 :
        Math.max(width - model.width * zoom, Math.min(0, x)), y: padding })
      return
    }
    void setViewport(getViewportForBounds(bounds, width, height, 0.01, 1.25,
      { top: `${padding}px`, bottom: `${bottom}px`, x: `${padding}px` }))
  }, [setViewport, model, viewportInitialized, width, height, padding, bottom, overflow])
  useEffect(() => fit(), [fit])
  if (presentation) return overflow ? <Panel position="bottom-center" className="chart-hint">
    Vista parcial · Arrastra para recorrer el organigrama
  </Panel> : null
  return <Panel position="bottom-left" className="chart-controls">
    <div role="group" aria-label="Navegación del organigrama"
      onKeyDown={event => {
        const horizontal = Number(event.key === 'ArrowLeft') - Number(event.key === 'ArrowRight')
        const vertical = Number(event.key === 'ArrowUp') - Number(event.key === 'ArrowDown')
        if (!horizontal && !vertical) return
        event.preventDefault()
        const { x, y, zoom } = getViewport()
        void setViewport({ x: x + horizontal * 60, y: y + vertical * 60, zoom })
      }}>
      <button onClick={() => zoomOut()} title="Alejar" aria-label="Alejar">−</button>
      <button onClick={() => zoomIn()} title="Acercar" aria-label="Acercar">+</button>
      <button onClick={() => fit(true)} title="Ajustar a pantalla">Ajustar</button>
    </div>
  </Panel>
}

export function ChartCanvas({ model, presentation = false }: CanvasProps) {
  const { nodes, edges } = useMemo(() => {
    // React Flow refleja los identificadores en el DOM. Usar claves locales opacas.
    const ids = new Map(model.nodes.map((box, index) => [box.id, 'n' + index]))
    const nodes: BoxNode[] = model.nodes.map(box => ({
      id: ids.get(box.id)!, type: 'box', position: { x: box.x, y: box.y },
      width: box.width, height: box.height, data: { box },
      handles: [
        { type: 'source', position: Position.Bottom, x: box.width / 2, y: box.height },
        { type: 'target', position: Position.Top, x: box.width / 2, y: 0 },
      ],
      ariaLabel: [...box.title, ...box.subtitle, box.note].join(' '),
    }))
    const edges: LinkEdge[] = model.edges.map((link, index) => ({
      id: 'e' + index, type: 'link', data: { link },
      source: ids.get(link.source)!, target: ids.get(link.target)!,
      ariaLabel: link.type === 'functional' ? 'Reporte funcional' : 'Reporte jerárquico',
    }))
    return { nodes, edges }
  }, [model])

  return <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes}
    zoomOnScroll={!presentation} zoomOnPinch={!presentation} zoomOnDoubleClick={!presentation}
    minZoom={0.01} maxZoom={2} nodesDraggable={false} nodesConnectable={false}
    elementsSelectable={false} nodesFocusable={false} edgesFocusable={false} deleteKeyCode={null}
    aria-label="Organigrama interactivo. Arrastra para desplazarte o usa las flechas desde los controles.">
    <Navigation model={model} presentation={presentation} />
  </ReactFlow>
}
