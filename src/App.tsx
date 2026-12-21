import { useRef, useState } from 'react'
import { Icon, Spreadsheet } from './components/Icon'
import { Issues, Review } from './components/Review'
import { ValidatorSession } from './components/validator/ValidatorSession'
import type { SheetSelection } from './services/importXlsx'
import { normalizeText } from './engine/validation'
import { headers, type ImportResult } from './types/employee'
import './App.css'

const pages = {
  upload: 'Cargar FTE', validator: 'Validador FTE', tree: 'Organigramas',
}
export type Page = keyof typeof pages
type Session =
  | { state: 'empty' }
  | { state: 'loading'; filename: string }
  | { state: 'error'; message: string }
  | { state: 'loaded'; filename: string; result: ImportResult; token: number; selection?: SheetSelection }

function App() {
  const [page, setPage] = useState<Page>('upload')
  const [session, setSession] = useState<Session>({ state: 'empty' })
  const [dragging, setDragging] = useState(false)
  const [superiors, setSuperiors] = useState(new Map<string, string>())
  function changeSuperior(division: string, id: string) {
    const next = new Map(superiors)
    const key = normalizeText(division)
    if (id) next.set(key, id)
    else next.delete(key)
    setSuperiors(next)
  }
  const request = useRef(0)
  const input = useRef<HTMLInputElement>(null)

  async function load(files: FileList | File[]) {
    const token = ++request.current
    setSuperiors(new Map())
    const file = files[0]
    if (files.length !== 1 || !file.name.toLowerCase().endsWith('.xlsx')) {
      setSession({ state: 'error', message: 'Selecciona un solo archivo con extensión .xlsx.' })
      return
    }
    setSession({ state: 'loading', filename: file.name })
    try {
      const [{ openXlsx }, buffer] = await Promise.all([
        import('./services/importXlsx'), file.arrayBuffer(),
      ])
      if (token !== request.current) return
      const result = openXlsx(buffer)
      const selection = result.status === 'selection-required' ? result : undefined
      setSession({ state: 'loaded', filename: file.name, result, token, selection })
    } catch {
      if (token === request.current) {
        setSession({ state: 'error', message: 'No se pudo leer el archivo. Vuelve a seleccionarlo.' })
      }
    }
  }

  function selectSheet(name: string) {
    if (session.state !== 'loaded' || !session.selection) return
    const token = ++request.current
    setSuperiors(new Map())
    try {
      setSession({ ...session, token, result: session.selection.select(name) })
    } catch {
      setSession({ state: 'error', message: 'No se pudo leer la hoja. Revisa el archivo.' })
    }
  }

  const result = session.state === 'loaded' ? session.result : undefined
  const error = session.state === 'error' ? session.message :
    result?.status === 'invalid-file' || result?.status === 'unknown-sheet'
      ? 'No se pudo abrir la hoja. Verifica que sea un XLSX válido y sin contraseña.' : null

  return <>
    <aside>
      <div className="brand"><span><Icon name="tree" /></span>Organigrama Perú</div>
      <nav aria-label="Principal">
        {(Object.keys(pages) as Page[]).map(key =>
          <button key={key} aria-current={page === key ? 'page' : undefined}
            onClick={() => setPage(key)}>
            <Icon name={key} />{pages[key]}
          </button>)}
      </nav>
      <footer><Icon name="lock" />Los archivos se procesan en este navegador y se eliminan al recargar la página.</footer>
    </aside>
    <main>
      <header><span>People &amp; Culture <b>›</b> {pages[page]}</span>
        <span className="local"><Icon name="shield" />Procesamiento local</span>
      </header>
      <div className={page === 'validator' ? 'content validation-page' : 'content'}>
        <h1>{pages[page]}</h1>
        {session.state === 'loading' && <p role="status">Procesando {session.filename}…</p>}
        {session.state === 'loaded' && session.result.status === 'processed' ?
          <Review key={session.token} loadKey={session.token} sheet={session.result} filename={session.filename}
            superiors={superiors} changeSuperior={changeSuperior} page={page} navigate={setPage} /> :
          session.state !== 'loading' && <ValidatorSession active={page === 'validator'} filename={session.state === 'loaded' ? session.filename : undefined}
            result={result} error={error} navigate={setPage} />}
        {page === 'tree' && session.state !== 'loading' && result?.status !== 'processed' && <section className="panel">
            <p>Carga el Excel mensual para generar organigramas.</p>
            <button className="primary" onClick={() => setPage('upload')}>Cargar FTE</button>
          </section>}
        <div hidden={page !== 'upload'}>
          {result?.status !== 'processed' &&
            <p>Importa el Excel mensual para validar los datos y reconstruir la estructura organizacional.</p>}
          <section className="panel">
            <h2><Icon name="file" />Archivo mensual</h2>
            <div className={dragging ? 'drop active' : 'drop'}
              onDragOver={event => { event.preventDefault(); setDragging(true) }}
              onDragLeave={event => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false)
              }}
              onDrop={event => {
                event.preventDefault()
                setDragging(false)
                void load(event.dataTransfer.files)
              }}>
              <Spreadsheet />
              <strong>Arrastra y suelta tu archivo aquí</strong>
              <p>o selecciónalo desde tu equipo</p>
              <input hidden type="file" accept=".xlsx" ref={input} onChange={event => {
                if (event.target.files?.length) void load(event.target.files)
                event.target.value = ''
              }} />
              <button className={result?.status === 'processed' ? undefined : 'primary'} onClick={() => input.current?.click()}>
                <Icon name="folder" />{result?.status === 'processed' ? 'Reemplazar archivo' : 'Seleccionar archivo'}
              </button>
              <small>Formato admitido · Excel (.xlsx)</small>
            </div>
            {result?.status === 'processed' && <p>Una nueva carga descartará los datos y las raíces anteriores.</p>}
          </section>
          {error && <p role="alert">{error}</p>}
          {session.state === 'loaded' && session.selection && <section className="panel">
            <h2>{result?.status === 'processed' ? 'Cambiar de hoja' : 'Selecciona una hoja compatible'}</h2>
            {result?.status === 'processed' && <p>El cambio reinicia los filtros y las confirmaciones.</p>}
            {session.selection.sheets.map(sheet => <button key={sheet} onClick={() => selectSheet(sheet)}
              disabled={result?.status === 'processed' && result.sheet === sheet}>
              <Icon name="table" />{sheet}</button>)}
          </section>}
          {result?.status === 'invalid-headers' && <>
            <p role="alert">Ninguna hoja tiene los encabezados requeridos.</p>
            <Issues findings={result.sheets.flatMap(({ sheet, issues }) =>
              issues.map(issue => ({ sheet, row: issue.row, issue })))} />
          </>}
          <section className="panel">
            <h2><Icon name="table" />Columnas requeridas</h2>
            <p>La primera fila con datos debe contener estos encabezados en cualquier orden.</p>
            <div className="chips">{Object.values(headers).map(label => <span key={label}>{label}</span>)}</div>
          </section>
        </div>
      </div>
    </main>
  </>
}

export default App
