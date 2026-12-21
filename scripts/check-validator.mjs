// Ejecutar con Node 24 y Chrome local después de npm.cmd run build.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'
import { preview } from 'vite'
import { CFB, read, utils, write } from 'xlsx'

const profile = mkdtempSync(join(resolve(tmpdir()), 'validator-test-'))
const server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } })
const url = 'http://127.0.0.1:' + server.httpServer.address().port + '/'
const browser = spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  ['--headless=new', '--no-first-run', '--no-default-browser-check', '--disable-background-networking',
    '--disable-extensions', '--disable-sync', '--disable-gpu', '--remote-debugging-port=0',
    '--user-data-dir=' + profile, 'about:blank'], { windowsHide: true, stdio: 'ignore' })
const exited = once(browser, 'exit')
let ws
try {
  let port
  for (let i = 0; i < 100 && !port; i++) {
    await pause(100)
    try { port = Number(readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]) }
    catch (error) { if (error.code !== 'ENOENT') throw error }
  }
  assert.ok(port, 'Chrome no inició el puerto de prueba')
  const targets = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json()
  ws = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl)
  await once(ws, 'open')
  let id = 0
  const pending = new Map()
  let unexpected = 0
  let errors = 0
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data)
    if (m.id && pending.has(m.id)) {
      pending.get(m.id)(m)
      pending.delete(m.id)
    }
    if (m.method === 'Network.requestWillBeSent') {
      const req = m.params.request
      if (req.method !== 'GET' || !req.url.startsWith(url) || req.url.includes('?') ||
        /Ficticio|FIC-|Simulado|\.xlsx/i.test(req.url)) unexpected++
    }
    if (m.method === 'Runtime.exceptionThrown' || m.method === 'Runtime.consoleAPICalled') errors++
  }
  function send(method, params = {}) {
    return new Promise((ok, fail) => {
      const n = ++id
      const timer = setTimeout(() => fail(new Error(method)), 15000)
      pending.set(n, message => {
        clearTimeout(timer)
        if (message.error) fail(new Error(message.error.message))
        else ok(message.result)
      })
      ws.send(JSON.stringify({ id: n, method, params }))
    })
  }
  async function run(expression) {
    const { result, exceptionDetails } = await send('Runtime.evaluate', {
      expression, awaitPromise: true, returnByValue: true,
    })
    if (exceptionDetails) throw new Error(exceptionDetails.exception.description.slice(0, 120))
    return result.value
  }
  async function wait(expression) {
    for (let i = 0; i < 160; i++) {
      if (await run('!!(' + expression + ')')) return
      await pause(50)
    }
    const state = await run("JSON.stringify([q('h1')?.textContent,document.activeElement.tagName,!!q('.vt'),!!q('.vt-detail')])")
    throw new Error('No se cumplió ' + expression + ' · ' + state)
  }
  const viewport = (width, height = 990) => send('Emulation.setDeviceMetricsOverride',
    { width, height, deviceScaleFactor: 1, mobile: false })
  async function capture(name) {
    await pause(180)
    const final = process.argv.includes('--final') && ['corregido', 'organigrama'].includes(name)
    if (final || (process.argv.includes('--captures') && ['resumen', 'filtrado', 'pendientes-movil'].includes(name))) {
      const { data } = await send('Page.captureScreenshot', { format: 'png' })
      const prefix = final ? 'docs/validador-final-' : 'docs/validador-exportacion-'
      writeFileSync(prefix + name + '.png', Buffer.from(data, 'base64'))
    }
  }
  const click = selector => run(`q('${selector}').click()`)
  const button = prefix => run(`[...document.querySelectorAll('button')].find(b =>
    b.getClientRects().length && b.textContent.startsWith('${prefix}')).click()`)
  const page = n => click('nav button:nth-child(' + n + ')')
  const select = (selector, value) => run(`(() => {
    const el = q('${selector}')
    el.value = '${value}'
    el.dispatchEvent(new Event('change', { bubbles: true }))
  })()`)
  const search = value => run(`(() => {
    const el = q('.vt-search input')
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '${value}')
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })()`)
  const key = async (key, windowsVirtualKeyCode) => {
    for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', {
      type, key, code: key, windowsVirtualKeyCode, nativeVirtualKeyCode: windowsVirtualKeyCode,
      text: key === 'Enter' && type === 'keyDown' ? '\r' : '',
    })
  }
  async function upload(sheets, titles = ['Dni', 'Apellidos y Nombres', 'Division', 'Jefe de Division', 'Area', 'Jefe de Area', 'Puesto']) {
    await page(1)
    let data = 'AA=='
    if (sheets) {
      const book = utils.book_new()
      for (const [name, rows] of Object.entries(sheets)) {
        utils.book_append_sheet(book, utils.aoa_to_sheet([titles, ...rows]), name)
      }
      data = write(book, { bookType: 'xlsx', type: 'base64' })
    }
    await run(`(() => {
      const dt = new DataTransfer()
      dt.items.add(new File([Uint8Array.from(atob('${data}'), c => c.charCodeAt(0))], 'Simulado.xlsx'))
      const input = q('input[type=file]')
      input.files = dt.files
      input.dispatchEvent(new Event('change', { bubbles: true }))
    })()`)
    await wait("!q('main [role=status]') && (q('.metrics') || q('[role=alert]') || document.body.innerText.includes('hoja compatible'))")
  }
  await viewport(1440)
  await send('Network.enable')
  await send('Runtime.enable')
  await send('Page.navigate', { url })
  await wait("document.querySelector('nav button')")
  await run("window.q = s => document.querySelector(s)")
  await run("q('nav button').focus()")
  await key('Tab', 9)
  assert.ok(await run("document.activeElement === q('nav button:nth-child(2)')"))
  await key('Enter', 13)
  await wait("q('.validator-empty')")
  await click('.validator-empty button')
  await wait("q('nav button:first-child[aria-current]')")
  await upload(null)
  await page(2)
  await wait("q('.vt-checks')?.innerText.includes('Sin evaluar')")
  await upload({ Incompleta: [['FIC-1']] }, ['Dni'])
  await wait("q('[role=alert]')?.innerText.includes('encabezados requeridos')")
  await page(2)
  await wait("q('.vt-checks')?.innerText.includes('Sin evaluar') && !q('.vt-download')")
  await upload({ Vacia: [] })
  await page(2)
  await wait("q('.vt [role=alert]') && !q('.vt-green')")
  const row = (name, boss, division = 'Operaciones', role = 'Analista', head = 'Líder Faro') =>
    ['FIC-' + name, name, division, head, 'Planificación', boss, role]
  const sample = [
    row('Líder Faro', '', 'Operaciones', 'Gerencia'),
    row('Equipo Alfa', 'Líder Delta'), row('Equipo Beta', 'Líder Delta'),
    row('Equipo Gamma', 'Equipo Alfa'), row('Equipo Épsilon', 'Equipo Gamma'),
    row('Equipo Zeta', 'Líder Faro', 'Operaciones', ''),
    row('Líder Norte', 'Líder Faro', 'Comercial', 'Jefatura', 'Líder Norte'),
    row('Equipo Nube', 'Líder Norte', 'Comercial', 'Asistente', 'Líder Norte'),
    row('Equipo Coral', '', 'Comercial', 'Analista', 'Líder Norte'),
    row('Equipo Brisa', 'Líder Norte', 'Comercial', 'Analista', 'Líder Norte'),
  ]
  await upload({ Mensual: sample, Segunda: [row('Otros datos', 'Otra jefatura')] })
  await button('Mensual')
  await page(2)
  const totals = () => run("[...document.querySelectorAll('.vt-switch b')].map(el => el.textContent)")
  const peopleTab = '.vt-switch button:nth-child(2)'
  const records = '.vt-checks > details:nth-of-type(2)'
  await wait("q('.vt-switch')")
  const stats = await totals()
  assert.ok(await run("!q('.vt-checks') && q('button.vt-download:enabled') && !q('.vt-export input')"))
  await run('scrollTo(0,0)')
  await run('document.activeElement.blur()')
  await capture('resumen')
  async function download(folder) {
    const downloadPath = join(profile, folder)
    await send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath })
    await click('.vt-download')
    assert.ok(await run("!q('dialog') && !q('.vt-export input')"))
    return waitForFile(join(downloadPath, 'Reporte_Pendientes_FTE.xlsx'))
  }
  async function waitForFile(file) {
    for (let i = 0; i < 100; i++) {
      await pause(75)
      if (await run("!!q('.vt-export [role=alert]')")) throw new Error(await run("q('.vt-export [role=alert]').innerText"))
      try { return readFileSync(file) } catch (e) { if (e.code !== 'ENOENT') throw e }
    }
    throw new Error('La descarga no terminó')
  }
  function rows(bytes) {
    const book = read(bytes)
    assert.deepEqual(book.SheetNames, ['Jefaturas por revisar', 'Colaboradores sin vincular'])
    return book.SheetNames.map(name => utils.sheet_to_json(book.Sheets[name], { header: 1 }).slice(1))
  }
  const initial = rows(await download('inicial'))
  assert.deepEqual(initial.map(group => String(group.length)), stats)
  assert.equal(initial[0][0][0], 'Líder Delta')
  assert.ok(!/FIC-|Otros datos|Equipo Zeta/.test(JSON.stringify(initial)))
  await wait("q('.vt-leaders tbody tr')?.innerText.includes('Delta')")
  await run("q('.vt-leaders button').focus()")
  await key('Enter', 13)
  await wait("q('.vt-detail:modal')")
  assert.ok(await run("document.activeElement === q('.vt-heading button')"))
  assert.ok(await run("!q('.vt-detail details[open]') && !q('.vt-chain') && !q('.vt-impact')"))
  assert.ok(await run("q('.vt-review-fields').innerText.includes('Si se confirma el alta') && document.querySelectorAll('.vt-review-fields li').length === 6"))
  assert.ok(await run("!/(V\\d{2}|E\\d{3}|FIC-)/.test(q('.vt').innerText)"))
  await capture('jefe')
  await key('Tab', 9)
  await key('Enter', 13)
  await wait("q('.vt-impact')")
  assert.ok(await run("q('.vt-body').innerText.includes('Indirectas (2)')"))
  await click('.vt-impact summary')
  assert.ok(await run("q('.vt-impact').open"))
  await key('Escape', 27)
  await wait("!q('.vt-detail')")
  assert.ok(await run("document.activeElement === q('.vt-leaders button')"))
  await key('Enter', 13)
  await wait("q('.vt-detail:modal') && !q('.vt-support').open")
  await click('.vt-support summary')
  await wait("q('.vt-impact')")
  await click('.vt-references > summary')
  assert.ok(await run("q('.vt-references').innerText.includes('Columna F · F3')"))
  await click('.vt-references > summary')
  await click('.vt-evidence > summary')
  assert.ok(await run("q('.vt-evidence').innerText.includes('jefe directo indicado')"))
  await click('.vt-evidence > summary')
  await viewport(390, 844)
  await click('.vt-people summary')
  await click('.vt-people + .vt-people summary')
  await click('.vt-people + .vt-people button')
  await wait("q('.vt-chain')?.innerText.includes('Equipo Alfa')")
  for (const width of [1366, 1100, 1024, 820, 390]) {
    await viewport(width, 800)
    assert.ok(await run('document.documentElement.scrollWidth <= innerWidth'), 'Ancho ' + width)
    assert.ok(await run("q('dialog').scrollWidth <= q('dialog').clientWidth"), 'Panel ' + width)
  }
  await viewport(1440)
  await click('.vt-heading button')
  await click(peopleTab)
  await search('sin coincidencias')
  await wait("q('.vt-empty')")
  assert.deepEqual(rows(await download('sin-resultados')), initial)
  assert.deepEqual(await totals(), stats)
  await page(1)
  await page(2)
  assert.ok(await run("q('.vt-empty') && q('.vt-search input').value.length > 0"))
  await button('Limpiar filtros')
  await select('.vt-search select', 'Comercial')
  await wait("q('.vt-tasks tbody')?.innerText.includes('Coral')")
  assert.ok(await run("!q('.vt-tasks tbody').innerText.includes('Alfa')"))
  await capture('filtrado')
  assert.deepEqual(rows(await download('filtrado')), initial)
  await button('Limpiar filtros')
  await search('epsilon')
  await wait("q('.vt-tasks tbody')?.innerText.includes('Épsilon')")
  await click('.vt-file')
  assert.ok(await run("q('.vt-checks').innerText.includes('rechazadas')"))
  await select('.vt-filters label:nth-child(2) select', 'red')
  assert.equal(await run("document.querySelectorAll('.vt-checks > ul > li').length"), 2)
  await select('.vt-filters label:nth-child(5) select', 'impact')
  assert.deepEqual(await totals(), stats)
  await select('.vt-filters label:nth-child(4) select', 'V08')
  await wait("q('.vt-checks > ul li')?.innerText.includes('Delta')")
  await click('.vt-checks > ul button')
  await wait("q('.vt-detail:modal') && q('.vt-impact')")
  await click('.vt-heading button')
  await click('.vt-checks > details > summary')
  await wait("q('.vt-divisions button')")
  await click('.vt-divisions button')
  await wait("q('.vt-detail:modal')")
  await click('.vt-related')
  assert.ok(await run("q('.vt-filters label:nth-child(3) select').value.length > 0"))
  await click(records + ' > summary')
  await wait("q('.vt-checks > details:nth-of-type(2) ul')")
  await select(records + ' select', 'correct')
  assert.ok(await run("q('.vt-checks > details:nth-of-type(2) ul').innerText.includes('Zeta') && document.querySelectorAll('.vt-checks > details:nth-of-type(2) li').length === 1"))
  await select(records + ' select', 'indirect')
  assert.ok(await run("q('.vt-checks > details:nth-of-type(2) ul').innerText.includes('Impacto indirecto') && !q('.vt-checks > details:nth-of-type(2) .vt-red')"))
  await page(1)
  await button('Segunda')
  await page(2)
  await wait("q('.vt-switch')")
  assert.ok(await run("!q('.vt-checks') && !document.body.textContent.includes('Delta')"))
  await click('.vt-file')
  assert.ok(await run("q('.vt-checks').innerText.includes('Segunda')"))
  await page(1)
  await button('Mensual')
  await page(2)
  await wait("q('.vt-switch')")
  assert.deepEqual(await totals(), stats)
  await click(peopleTab)
  assert.ok(await run("!q('.vt-search input').value"))
  const team = ['Uno', 'Dos', 'Tres', 'Cuatro', 'Cinco'].map((id, i) =>
    row('Equipo ' + id, i < 2 ? 'Líder Delta' : 'Equipo Uno', 'Operaciones', 'Analista', 'Líder Delta'))
  await upload({ Provisional: team })
  await page(2)
  await wait("q('.vt-switch')")
  assert.deepEqual(await totals(), ['1', '0'])
  await click('.vt-leaders button')
  await wait("q('.vt-support')")
  await click('.vt-support summary')
  await wait("q('.vt-impact')")
  await click('.vt-impact > summary')
  assert.ok(await run("q('.vt-impact').innerText.includes('Resuelto en esta vista')"))
  await click('.vt-impact > summary')
  await click('.vt-evidence > summary')
  await click('.vt-evidence > .vt-pages button:last-child')
  assert.ok(await run("q('.vt-evidence').innerText.includes('cadena se interrumpe')"))
  await click('.vt-heading button')
  const operations = Array.from({ length: 180 }, (_, i) => row('Equipo ' + (i + 1),
    i < 12 ? 'Líder Delta' : 'Equipo ' + (i % 12 + 1), 'Operaciones', 'Analista', 'Líder Delta'))
  operations.push(row('Equipo Sol', 'Líder Norte', 'Operaciones', 'Analista', 'Líder Delta'),
    row('Equipo Luna', 'Líder Sur', 'Operaciones', 'Analista', 'Líder Delta'),
    row('Líder Norte', '', 'Comercial', 'Gerencia', 'Líder Norte'),
    row('Líder Sur', '', 'Servicios', 'Gerencia', 'Líder Sur'))
  await upload({ Divisiones: operations })
  await page(2)
  await wait("q('.vt-switch')")
  assert.deepEqual(await totals(), ['3', '2'])
  await click('.vt-file')
  await click('.vt-checks > details > summary')
  await wait("q('.vt-divisions button')")
  assert.deepEqual(await run("[...document.querySelectorAll('.vt-divisions tbody tr:first-child td')].slice(0,4).map(t => t.textContent)"),
    ['Operaciones', '182', '2', 'Por revisar'])
  await run("q('.vt-divisions button').focus()")
  await key('Enter', 13)
  await wait("q('.vt-detail:modal') && q('.vt-unlinked')")
  assert.ok(await run("!q('.vt-detail details[open]') && !q('.vt-detail').innerText.includes('Equipo Luna')"))
  assert.deepEqual(await run("[...document.querySelectorAll('.vt-totals dd')].map(el => el.innerText)"),
    ['182', '180', '2', '1', '0', '3'])
  await key('Tab', 9)
  await key('Enter', 13)
  await wait("q('.vt-unlinked[open]')")
  const people = await run("[...document.querySelectorAll('.vt-unlinked > ul > li')].map(el => el.innerText)")
  assert.equal(people.length, 2)
  assert.ok(people.some(t => /Equipo Sol.*Líder Norte.*Comercial/s.test(t)))
  assert.ok(people.some(t => /Equipo Luna.*Líder Sur.*Servicios/s.test(t)))
  assert.ok(people.every(t => t.includes('Jefe de otra división')))
  await click('.vt-unlinked li summary')
  assert.ok(await run("q('.vt-unlinked li').innerText.includes('Ficha del jefe')"))
  await key('Escape', 27)
  await wait("!q('dialog') && document.activeElement === q('.vt-divisions button')")
  await page(3)
  await wait("q('.chart-filters select')")
  await select('.chart-filters label:nth-child(2) select', 'Operaciones')
  await wait("q('.chart').innerText.includes('Vinculados: 180')")
  await run("[...document.querySelectorAll('.chart summary')].find(el => el.innerText.includes('Pendientes de vinculación (2)')).click()")
  const chartRows = await run("[...document.querySelectorAll('.chart details.advanced[open] li')].map(el => el.innerText)")
  assert.equal(chartRows.length, 2)
  assert.ok(chartRows.some(t => /Equipo Sol.*Líder Norte/.test(t)))
  assert.ok(chartRows.some(t => /Equipo Luna.*Líder Sur/.test(t)))
  await select('.chart-filters select', 'corporate')
  await click('details.advanced summary')
  await wait("q('.options input')")
  for (const name of ['Líder Norte', 'Líder Sur']) {
    await run("[...document.querySelectorAll('.options label')].find(el => el.querySelector('strong').textContent === '" + name + "').querySelector('input').click()")
  }
  await button('Confirmar raíces')
  await page(2)
  await wait("q('.vt-switch')")
  assert.deepEqual(await totals(), ['1', '2'])
  assert.ok(await run("q('.vt-tasks tbody').innerText.includes('Líder Delta')"))
  await run('document.activeElement.blur()')
  await run('scrollTo(0,0)')
  await capture('provisional')
  await click(peopleTab)
  const pendingRows = await run("[...document.querySelectorAll('.vt-tasks tbody tr')].map(el => el.innerText)")
  assert.equal(pendingRows.length, 2)
  assert.ok(pendingRows.some(t => /Equipo Sol.*Líder Norte.*Comercial/s.test(t)))
  assert.ok(pendingRows.some(t => /Equipo Luna.*Líder Sur.*Servicios/s.test(t)))
  assert.ok(pendingRows.every(t => t.includes('Jefe de otra división')))
  await capture('pendientes')
  const [bosses, disconnected] = rows(await download('provisional'))
  assert.deepEqual(bosses.map(r => r[0]), ['Líder Delta'])
  assert.deepEqual(disconnected.map(r => r.slice(0, 4)), [
    ['Equipo Luna', 'Operaciones', 'Líder Sur', 'Servicios'],
    ['Equipo Sol', 'Operaciones', 'Líder Norte', 'Comercial'],
  ])
  await click('.vt-tasks button')
  await wait("q('.vt-detail:modal') && !q('.vt-detail details[open]')")
  await capture('colaborador')
  await click('.vt-origin summary')
  assert.ok(await run("q('.vt-origin').innerText.includes('Ficha del jefe')"))
  await click('.vt-origin button')
  await wait("q('.vt-origin .vt-chain')?.innerText.includes('Líder Sur')")
  await key('Escape', 27)
  await wait("!q('dialog')")
  await viewport(390, 844)
  assert.ok(await run('document.documentElement.scrollWidth <= innerWidth'))
  await capture('pendientes-movil')
  await viewport(1440)
  await click('.vt-file')
  await click(records + ' > summary')
  await wait("q('.vt-checks > details:nth-of-type(2) select')")
  await select(records + ' select', 'unlinked')
  assert.equal(await run("document.querySelectorAll('.vt-checks > details:nth-of-type(2) li').length"), 2)
  assert.ok(await run("q('.vt-checks > details:nth-of-type(2) ul').innerText.includes('Líder Sur · Servicios')"))
  const many = Array.from({ length: 2000 }, (_, i) => row('Ficticio ' + i, 'Responsable ausente'))
  await upload({ Volumen: many })
  const start = performance.now()
  await page(2)
  await wait("q('.vt-switch')")
  await click(peopleTab)
  await wait("q('.vt-search input')")
  const ready = performance.now()
  assert.ok(await run("!q('.vt-search input').value && !document.body.textContent.includes('Delta')"))
  assert.equal(await run("document.querySelectorAll('.vt-tasks tbody tr').length"), 8)
  await click('.vt-main .vt-pages button:last-child')
  assert.ok(await run("!q('.vt-main .vt-pages button').disabled"))
  const [, all] = rows(await download('segunda-pagina'))
  assert.equal(all.length, 2000)
  assert.equal(new Set(all.map(r => r[0])).size, 2000)
  const searchStart = performance.now()
  await search('Ficticio 1999')
  await wait("q('.vt-tasks tbody tr')?.innerText.includes('Responsable ausente')")
  await click('.vt-tasks button')
  await wait("q('.vt-detail')")
  assert.ok(await run("!q('.vt-detail .vt-people')"))
  const interaction = performance.now() - searchStart
  await click('.vt-heading button')
  await click('.vt-switch button:first-child')
  await run("[...document.querySelectorAll('.vt-tasks tr')].find(el=>el.innerText.includes('Responsable ausente')).querySelector('button').click()")
  await click('.vt-support summary')
  await wait("q('.vt-detail .vt-people')")
  assert.ok(await run("document.querySelectorAll('.vt-detail .vt-people li').length <= 32"))
  await click('.vt-people summary')
  await click('.vt-people .vt-pages button:last-child')
  assert.ok(await run("q('.vt-people li').textContent.includes('Ficticio 8')"))
  await click('.vt-heading button')
  // Volver a cargar el mismo nombre y hoja con la ficha que faltaba.
  await upload({ Mensual: [sample[0], sample[1]] })
  await page(2)
  await wait("q('.vt-switch')")
  assert.deepEqual(await totals(), ['2', '1'])
  await click(peopleTab)
  await search('Alfa')
  await wait("q('.vt-tasks tbody')?.innerText.includes('Equipo Alfa')")
  await upload({ Mensual: [sample[0], sample[1], row('Líder Delta', 'Líder Faro')] })
  await page(2)
  await wait("q('.vt-switch')")
  assert.deepEqual(await totals(), ['1', '0'])
  assert.ok(await run("!q('.vt-search') && q('.vt-leaders').innerText.includes('Faro') && !q('.vt-leaders').innerText.includes('Delta')"))
  await page(3)
  await wait("q('.chart-filters select')")
  await select('.chart-filters select', 'corporate')
  await click('details.advanced summary')
  await wait("q('.options input')")
  await click('.options input')
  await button('Confirmar raíces')
  await page(2)
  await wait("q('.vt-switch')")
  assert.deepEqual(await totals(), ['0', '0'])
  await click(peopleTab)
  assert.ok(await run("q('.vt-empty').innerText.includes('No hay colaboradores')"))
  await click('.vt-file')
  await click(records + ' > summary')
  await wait("q('.vt-green')")
  assert.deepEqual(rows(await download('completa')), [[], []])
  await click('.vt-file')
  await run('scrollTo(0,0)')
  await capture('corregido')
  await page(3)
  await wait("q('.chart .primary:enabled') && q('.chart').innerText.includes('Vinculados: 3')")
  const downloadPath = join(profile, 'pptx')
  await send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath })
  await button('Exportar PowerPoint')
  const bytes = await waitForFile(join(downloadPath, 'Organigrama.pptx'))
  const zip = CFB.read(bytes, { type: 'buffer' })
  const slide = new TextDecoder().decode(CFB.find(zip, '/ppt/slides/slide1.xml').content)
  for (const name of ['Líder Faro', 'Líder Delta', 'Equipo Alfa']) assert.ok(slide.includes(name), name)
  assert.doesNotMatch(slide, /FIC-|Ficticio|Equipo Luna|Responsable ausente/)
  await button('Presentación 16:9')
  await wait("q('.chart-stage.presentation')")
  await viewport(1440, 1220)
  await run('scrollTo(0,0)')
  await capture('organigrama')
  await send('Page.reload')
  await wait("performance.getEntriesByType('navigation')[0]?.type === 'reload' && document.querySelector('nav button')")
  await run("window.q = s => document.querySelector(s)")
  await page(2)
  await wait("q('.validator-empty') && !q('.vt-switch') && !document.body.innerText.includes('Simulado.xlsx')")
  await upload({ Rechazadas: [sample[5]] })
  await page(2)
  await wait("q('.vt [role=alert]')?.innerText.includes('Sin fichas aceptadas') && !q('.vt-green')")
  assert.ok(await run("!localStorage.length && !sessionStorage.length && location.href === '" + url + "'"))
  assert.equal(await run("document.cookie"), '')
  assert.deepEqual(await run("Promise.all([indexedDB.databases(), caches.keys()])"), [[], []])
  assert.equal(unexpected, 0, 'Red inesperada')
  assert.equal(errors, 0, 'Consola o excepciones')
  console.log('Chrome OK · 2000 filas · análisis y presentación', Math.round(ready - start),
    'ms · búsqueda y apertura del panel', Math.round(interaction), 'ms')
} finally {
  ws?.close()
  browser.kill()
  await exited
  await server.close()
  if (dirname(profile) === resolve(tmpdir()) && basename(profile).startsWith('validator-test-')) {
    rmSync(profile, { recursive: true, force: true, maxRetries: 5 })
  }
}
