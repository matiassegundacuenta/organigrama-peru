import { useEffect, useState } from 'react'
import type { Page } from '../../App'
import type { ImportResult } from '../../types/employee'
import type { FteDiagnosis } from '../../types/fteValidation'
import type { reviewSheet } from '../../services/review'
import { Icon } from '../Icon'
import { Validator } from './Validator'

type Report = ReturnType<typeof reviewSheet>
interface Props {
  active: boolean
  result?: ImportResult
  report?: Report
  filename?: string
  error?: string | null
  loadKey?: number
  navigate: (page: Page) => void
}

export function ValidatorSession({ active, result, report, error, filename, loadKey, navigate }: Props) {
  const [analysis, setAnalysis] = useState<{ source: Report | ImportResult; data?: FteDiagnosis }>()
  const source = report ?? result
  const current = analysis?.source === source ? analysis : undefined
  useEffect(() => {
    if (!active || !source || !result || current) return
    let cancelled = false
    // Dejar que se pinte el estado de procesamiento antes de evaluar la hoja.
    const timer = window.setTimeout(async () => {
      try {
        const { diagnoseReview, diagnoseFte } = await import('../../engine/fteValidation/diagnose')
        if (cancelled) return
        const data = report && result.status === 'processed'
          ? diagnoseReview(result, report, { loadKey }) : diagnoseFte(result, { loadKey })
        setAnalysis({ source, data })
      } catch {
        if (!cancelled) setAnalysis({ source })
      }
    }, 20)
    return () => { cancelled = true; window.clearTimeout(timer) }
  }, [active, source, result, report, loadKey, current])

  if (current?.data) return <div hidden={!active}>
    <Validator diagnosis={current.data} sheet={result?.status === 'processed' ? result : undefined}
      filename={filename} navigate={navigate} />
  </div>
  if (!active) return null
  if (source && !current) return <p role="status">Revisando las fichas y los jefes…</p>
  return <section className="panel validator-empty">
    <h2><Icon name={error || current ? 'alert' : 'validator'} />{error || current ? 'Sin evaluar' : 'Revise su archivo mensual'}</h2>
    <p>{error || (current ? 'No se pudo completar el análisis de esta hoja.' :
      'Carga un Excel FTE para revisar las fichas y comprobar quién reporta a cada jefe.')}</p>
    <button className="primary" onClick={() => navigate('upload')}><Icon name="upload" />Cargar FTE</button>
  </section>
}
