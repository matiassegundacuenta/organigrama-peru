import { useEffect, useRef, useState } from 'react'
import { Icon } from '../Icon'
import type { buildTasks } from './tasks'

export function Download({ tasks }: { tasks: ReturnType<typeof buildTasks> }) {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const active = useRef(false)
  useEffect(() => {
    active.current = true
    return () => { active.current = false }
  }, [])

  async function download() {
    setBusy(true)
    setFailed(false)
    try {
      const { pendingReport, reportFilename } = await import('../../exporters/fte/report')
      if (!active.current) return
      const url = URL.createObjectURL(new Blob([pendingReport(tasks)], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }))
      const link = document.createElement('a')
      link.download = reportFilename
      link.href = url
      window.setTimeout(() => URL.revokeObjectURL(url), 30000)
      link.click()
    } catch {
      if (active.current) setFailed(true)
    } finally {
      if (active.current) setBusy(false)
    }
  }

  return <div className="vt-export">
    <button className="primary vt-download" disabled={busy} onClick={download}>
      <Icon name="download" />Descargar reporte de pendientes
    </button>
    {busy && <small role="status">Preparando el reporte…</small>}
    {failed && <p role="alert">No se pudo generar el reporte. Vuelva a intentarlo.</p>}
  </div>
}
