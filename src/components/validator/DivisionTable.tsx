import { useState } from 'react'
import { Icon } from '../Icon'
import { DetailPanel, PagedList, Pager } from './Elements'
import { divisionState, type Division } from './divisions'
import type { Model } from './model'

const appearance = {
  'Completa': ['green', 'check'],
  'Completa con observaciones': ['blue', 'info'],
  'Por revisar': ['yellow', 'clock'],
  'Incompleta': ['red', 'alert'],
  'Sin evaluar': ['gray', 'minus'],
} as const

function Status({ group }: { group: Division }) {
  const label = divisionState(group)
  const [color, icon] = appearance[label]
  return <span className={'vt-badge vt-' + color}><Icon name={icon} />{label}</span>
}

function nextStep(group: Division) {
  if (group.corrections) return 'Corrija los datos de las fichas indicadas y vuelva a cargar el Excel.'
  if (!group.counts?.own) return 'Revise las fichas rechazadas antes de evaluar esta división.'
  if (group.review?.needsLeader) return 'Confirme quién es el jefe principal de la división y revise el campo Jefe de División.'
  if (group.pending.length) {
    if (group.pending.every(person => person.otherDivision && !person.cycle)) {
      return 'Confirme dónde mostrar a quienes reportan a otra división. Conserve los jefes registrados si son correctos.'
    }
    return 'Revise el jefe de cada colaborador pendiente y confirme dónde debe aparecer en esta división.'
  }
  if (group.actions.length) return group.actions[0].nextStep
  if (group.counts.references && group.review?.provisionalLeader) return 'Confirme los datos del jefe provisional.'
  if (group.status === 'incomplete' || group.status === 'pending') return 'Revise los casos de esta división en Organigramas.'
  return 'Los colaboradores están vinculados. Conserve las relaciones correctas.'
}

function PendingPerson({ person }: { person: Division['pending'][number] }) {
  return <>
    <strong>{person.name}</strong>
    <div>Jefe directo · {person.manager}{person.managerDivision && ' · ' + person.managerDivision}</div>
    <p>{person.explanation}</p>
    <details><summary>Ver referencia de Excel y motivo original</summary>
      <p>{person.declared.sheet} · Fila {person.row} · {person.declared.header.original} · {person.declared.address}</p>
      <p>Valor registrado · {person.declared.original || 'Vacío'}</p>
      {person.declaredRow && <p>Ficha del jefe · Fila {person.declaredRow}</p>}
      {person.placed && <p>Ubicación en esta división · {person.placed} · Fila {person.managerRow}</p>}
      <p>{person.reason}</p>
    </details>
  </>
}

function DivisionPanel({ group, dismiss, filter }: {
  group: Division; dismiss: () => void; filter: (key: string) => void
}) {
  const { counts, review, pending, actions } = group
  return <DetailPanel title={group.name} heading="Detalle de división" dismiss={dismiss}>
    <div className="vt-problem" id="vt-problem">
      <Status group={group} />
      {review?.provisionalLeader && <span>Jefe provisional · <strong>{review.provisionalLeader}</strong></span>}
    </div>
    <section className="vt-next">
      <h3>Qué hacer</h3>
      <p>{nextStep(group)}</p>
    </section>
    <dl className="vt-totals">
      <div><dt>Total de colaboradores</dt><dd>{counts?.own ?? '—'}</dd></div>
      <div><dt>Colaboradores vinculados</dt><dd>{counts?.linked ?? '—'}</dd></div>
      <div><dt>Pendientes de vincular</dt><dd>{counts?.pending ?? '—'}</dd></div>
      <div><dt>Jefes no registrados por confirmar</dt><dd>{group.missing.size}</dd></div>
      <div><dt>Fichas por corregir</dt><dd>{group.corrections}</dd></div>
      <div><dt>Acciones pendientes</dt><dd>{actions.length}</dd></div>
    </dl>
    {group.evaluated !== counts?.own && <small>El total de colaboradores solo incluye las fichas aceptadas.</small>}
    {!!group.additional.length && <details>
      <summary>Otros pendientes del organigrama ({group.additional.length})</summary>
      <PagedList items={group.additional} render={person => <>
        <strong>{person.name} · Fila {person.row}</strong>
        <p>{person.level === null ? 'Sin nivel' : 'Nivel ' + person.level} · {person.reason}</p>
      </>} />
    </details>}
    {!!pending.length && <details className="vt-unlinked">
      <summary>Colaboradores pendientes de vincular ({pending.length})</summary>
      <PagedList items={pending} render={person => <PendingPerson person={person} />} />
    </details>}
    {!!actions.length && <details className="vt-actions">
      <summary>Qué revisar en esta división ({actions.length})</summary>
      <PagedList items={actions} render={item => <>
        <strong>{item.title} · {item.problem}</strong><p>{item.nextStep}</p>
      </>} />
    </details>}
    {!!group.general.length && <details className="vt-general">
      <summary>Avisos generales y de otras divisiones ({group.general.length})</summary>
      <p>Estos avisos no se suman a las acciones de esta división.</p>
      <PagedList items={group.general} render={item => <>
        <strong>{item.title} · {item.problem}</strong><p>{item.impact}</p>
      </>} />
    </details>}
    <button className="vt-related" onClick={() => { dismiss(); filter(group.key) }}>Ver casos relacionados <Icon name="search" /></button>
  </DetailPanel>
}

export function DivisionTable({ model, filter }: { model: Model; filter: (key: string) => void }) {
  const [page, setPage] = useState(0)
  const [selected, setSelected] = useState<Division>()
  const size = 12
  return <>
    <h2>Estado de las divisiones</h2>
    <p>«Pendientes» indica cuántos colaboradores faltan por vincular al organigrama de su división.</p>
    <table className="vt-divisions" aria-label="Estado por división">
      <thead><tr>{['División', 'Registros', 'Pendientes', 'Estado', 'Ver detalle']
        .map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
      <tbody>{model.divisions.slice(page * size, (page + 1) * size).map(group =>
        <tr key={group.key}>
          <td data-title="División"><strong>{group.name}</strong></td>
          <td data-title="Registros">{group.evaluated}</td>
          <td data-title="Pendientes">{group.counts?.pending ?? '—'}</td>
          <td data-title="Estado"><Status group={group} /></td>
          <td><button aria-haspopup="dialog" aria-label={'Ver detalle de ' + group.name}
            onClick={() => setSelected(group)}>Ver detalle <Icon name="down" /></button></td>
        </tr>)}</tbody>
    </table>
    <Pager page={page} size={size} count={model.divisions.length} change={setPage} />
    {selected && <DivisionPanel group={selected} filter={filter} dismiss={() => setSelected(undefined)} />}
  </>
}
