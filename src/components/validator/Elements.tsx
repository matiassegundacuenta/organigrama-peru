import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { RecordState } from '../../types/fteValidation'
import { Icon } from '../Icon'
import { states } from './model'

export function Badge({ state }: { state: RecordState }) {
  return <span className={'vt-badge vt-' + state}><Icon name={states[state].icon} />{states[state].text}</span>
}

export function Pager({ page, count, size, change }: {
  page: number; count: number; size: number; change: (value: number) => void
}) {
  if (count <= size) return null
  return <div className="vt-pages">
    <button disabled={!page} onClick={() => change(page - 1)}>Anterior</button>
    <small aria-live="polite">{page * size + 1}–{Math.min(count, (page + 1) * size)} de {count}</small>
    <button disabled={(page + 1) * size >= count} onClick={() => change(page + 1)}>Siguiente</button>
  </div>
}

export function PagedList<T>({ items, render, size = 8 }: {
  items: readonly T[]; render: (item: T) => ReactNode; size?: number
}) {
  const [page, setPage] = useState(0)
  return <>
    <ul className="vt-list">{items.slice(page * size, (page + 1) * size)
      .map((item, index) => <li key={page * size + index}>{render(item)}</li>)}</ul>
    <Pager page={page} size={size} count={items.length} change={setPage} />
  </>
}

export function DetailPanel({ title, heading, dismiss, children }: {
  title: string; heading: string; dismiss?: () => void; children: ReactNode
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const panel = dialog.current!
    panel.showModal()
    return () => panel.close()
  }, [])
  function close() {
    dialog.current?.close()
    dismiss?.()
  }
  return <dialog className="vt-detail" ref={dialog} aria-labelledby="vt-title" aria-describedby="vt-problem"
    onCancel={event => { event.preventDefault(); close() }}
    onClick={event => { if (event.target === event.currentTarget) close() }}>
    <div className="vt-drawer">
      <div className="vt-line vt-heading">
        <span><Icon name="validator" />{heading}</span>
        <button onClick={close} aria-label="Cerrar detalle">Cerrar <span aria-hidden="true">×</span></button>
      </div>
      <div className="vt-body">
        <h2 id="vt-title">{title}</h2>
        {children}
      </div>
    </div>
  </dialog>
}
