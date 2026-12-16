import { useRef, useState } from 'react'
import { Icon, Spreadsheet } from './components/Icon'
import { Issues, Review } from './components/Review'
import { normalizeText } from './engine/validation'
import { headers, type ImportResult } from './types/employee'
import './App.css'

const pages = {
  upload: 'Cargar FTE', check: 'Validación', tree: 'Organigramas', download: 'Exportación',
}
type Page = keyof typeof pages
type Session =
  | { state: 'empty' }
  | { state: 'loading'; file: File }
  | { state: 'error'; message: string }
  | { state: 'loaded'; file: File; result: ImportResult; token: number }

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

  async function load(files: FileList | File[], sheet?: string) {
    const token = ++request.current
    const file = files[0]
    if (files.length !== 1 || !file.name.toLowerCase().endsWith('.xlsx')) {
      setSession({ state: 'error', message: 'Selecciona un solo archivo con extensión .xlsx.' })
      return
    }
    setSession({ state: 'loading', file })
    try {
      const [{ importXlsx }, buffer] = await Promise.all([
        import('./services/importXlsx'), file.arrayBuffer(),
      ])
      if (token !== request.current) return
      const result = importXlsx(buffer, { sheet })
      setSession({ state: 'loaded', file, result, token })
      if (result.status === 'processed') setPage('check')
    } catch {
      if (token === request.current) {
        setSession({ state: 'error', message: 'No se pudo leer el archivo. Vuelve a seleccionarlo.' })
      }
    }
  }

  const result = session.state === 'loaded' ? session.result : undefined
  const file = 'file' in session ? session.file : undefined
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
      <div className="content">
        <h1>{pages[page]}</h1>
        <div hidden={page !== 'upload'}>
          <p>Importa el Excel mensual para validar los datos y reconstruir la estructura organizacional.</p>
          {result?.status === 'processed' && <div className="panel bar">
            <strong>{file?.name} · {result.sheet}</strong>
            <button onClick={() => setPage('check')}>Ver validación</button>
          </div>}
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
              <button className="primary" onClick={() => input.current?.click()}>
                <Icon name="folder" />{result?.status === 'processed' ? 'Reemplazar archivo' : 'Seleccionar archivo'}
              </button>
              <small>Formato admitido · Excel (.xlsx)</small>
            </div>
            {result?.status === 'processed' && <p>Una nueva carga descartará los datos y las raíces anteriores.</p>}
          </section>
          {error && <p role="alert">{error}</p>}
          {result?.status === 'selection-required' && file && <section className="panel">
            <h2>Selecciona una hoja compatible</h2>
            {result.sheets.map(sheet => <button key={sheet} onClick={() => void load([file], sheet)}>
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
        {session.state === 'loading' && <p role="status">Procesando {file?.name}…</p>}
        {session.state === 'loaded' && session.result.status === 'processed' ?
          <Review key={session.token} sheet={session.result} filename={session.file.name}
            superiors={superiors} changeSuperior={changeSuperior}
            page={page} navigate={setPage} replace={() => setPage('upload')} /> :
          (page === 'check' || page === 'tree') && session.state !== 'loading' && <section className="panel">
            <p>Completa la carga del FTE para {page === 'tree' ? 'generar organigramas' : 'revisar los resultados'}.</p>
            <button onClick={() => setPage('upload')}>Cargar FTE</button>
          </section>}
        {page === 'download' &&
          <section className="panel">
            <p>En Organigramas, elige la vista y pulsa «Exportar PowerPoint (.pptx)».
              Las cajas y los textos son editables. Si mueves una caja, ajusta sus líneas manualmente.</p>
            <button onClick={() => setPage('tree')}>Ir a Organigramas</button>
          </section>}
      </div>
    </main>
  </>
}

export default App
