import { useCallback, useEffect, useMemo } from 'react'
import {
  Background, BaseEdge, getViewportForBounds, Handle, Panel, Position, ReactFlow, useReactFlow, useStore,
  type Edge, type EdgeProps, type Node, type NodeProps,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import type { VisualEdge, VisualModel, VisualNode } from '../types/visualModel'

type BoxNode = Node<{ box: VisualNode }, 'box'>
type LinkEdge = Edge<{ link: VisualEdge }, 'link'>

function Box({ data: { box } }: NodeProps<BoxNode>) {
  const level = box.corporateLevel === null ? '' : 'Nivel corporativo ' + box.corporateLevel
  return <div className={`chart-box ${box.kind} ${box.status}`} title={level}>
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

function Navigation({ model }: { model: VisualModel }) {
  const { zoomIn, zoomOut, getViewport, setViewport, viewportInitialized } = useReactFlow()
  const width = useStore(state => state.width)
  const height = useStore(state => state.height)
  const fit = useCallback(() => {
    if (!viewportInitialized || !width || !height) return
    const bounds = { x: 0, y: 0, width: model.width, height: model.height }
    void setViewport(getViewportForBounds(bounds, width, height, 0.01, 1.25,
      { top: '16px', bottom: '62px', left: '16px', right: '16px' }))
  }, [setViewport, model, viewportInitialized, width, height])
  useEffect(fit, [fit])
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
      <button onClick={fit} title="Ajustar a pantalla">Ajustar</button>
    </div>
  </Panel>
}

export function ChartCanvas({ model }: { model: VisualModel }) {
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
    minZoom={0.01} maxZoom={2} nodesDraggable={false} nodesConnectable={false}
    elementsSelectable={false} nodesFocusable={false} edgesFocusable={false} deleteKeyCode={null}
    aria-label="Organigrama interactivo. Arrastra para desplazarte o usa las flechas desde los controles.">
    <Background gap={20} size={1} color="#cbd9ed" />
    <Navigation model={model} />
  </ReactFlow>
}
