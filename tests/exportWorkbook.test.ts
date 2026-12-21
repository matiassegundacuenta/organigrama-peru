import { expect, it } from 'vitest'
import { CFB, read, utils } from 'xlsx'
import { filterPeople } from '../src/components/validator/tasks'
import { buildOrganizationView } from '../src/engine/organizationView'
import { reportFilename } from '../src/exporters/fte/report'
import { importXlsx } from '../src/services/importXlsx'
import { prepare, sample } from './exportCases'
import { id, matrixRows } from './matrixCases'
import { employee, name, leaderName, team } from './provisionalCases'
import { workbook } from './styledWorkbook'

const leadersTab = 'Jefaturas por revisar'
const peopleTab = 'Colaboradores sin vincular'
const root = employee('R', '', { divisionManager: name('R') })
const member = employee('A', name('R'), { divisionManager: name('R') })

function inspect(bytes: ArrayBuffer) {
  const book = read(bytes, { type: 'array', cellStyles: true })
  const rows = (tab: string) => utils.sheet_to_json<string[]>(book.Sheets[tab], { header: 1, defval: '' })
  const [leaderHeaders, ...leaders] = rows(leadersTab)
  const [peopleHeaders, ...people] = rows(peopleTab)
  return { book, leaderHeaders, peopleHeaders, leaders, people }
}

function part(bytes: ArrayBuffer, path: string) {
  const zip = CFB.read(new Uint8Array(bytes), { type: 'array' })
  return new TextDecoder().decode(CFB.find(zip, '/xl/' + path).content)
}

it('entrega únicamente las dos hojas del reporte con sus cuatro y seis columnas', () => {
  const bytes = sample().download()
  const { book, leaderHeaders, peopleHeaders } = inspect(bytes)
  expect(reportFilename).toBe('Reporte_Pendientes_FTE.xlsx')
  expect(book.SheetNames).toEqual([leadersTab, peopleTab])
  expect(leaderHeaders).toEqual(['Nombre del jefe', 'División relacionada', 'Problema detectado',
    'Información faltante o por confirmar'])
  expect(peopleHeaders).toEqual(['Nombre del colaborador', 'División', 'Jefe directo registrado',
    'División del jefe', 'Motivo de la desconexión', 'Información o relación por revisar'])
  expect(importXlsx(bytes).status).toBe('invalid-headers')
})

it('mantiene filtros, cabeceras inmovilizadas, anchos y ajuste de texto', () => {
  const bytes = sample().download()
  const { book } = inspect(bytes)
  for (const [i, tab] of book.SheetNames.entries()) {
    const sheet = book.Sheets[tab]
    expect(sheet['!autofilter']?.ref).toBe(sheet['!ref'])
    expect(sheet['!cols']?.length).toBe(i ? 6 : 4)
    expect(sheet.A1.s.fgColor.rgb).toBe('15365C')
    expect(sheet.A2.s.fgColor.rgb).not.toBe(sheet.A3.s.fgColor.rgb)
    expect(part(bytes, 'worksheets/sheet' + (i + 1) + '.xml')).toContain('state="frozen"')
  }
  expect(part(bytes, 'styles.xml')).toContain('wrapText="1"')
})

it('si no hay pendientes conserva únicamente los encabezados y filtros', () => {
  const { leaders, people, book } = inspect(prepare(workbook([root, member]), [root.id]).download())
  expect(leaders).toEqual([])
  expect(people).toEqual([])
  expect(book.Sheets[leadersTab]['!autofilter']?.ref).toBe('A1:D1')
  expect(book.Sheets[peopleTab]['!autofilter']?.ref).toBe('A1:F1')
})

it('separa la jefatura por confirmar, la ausencia de ficha y el puesto faltante', () => {
  const { leaders } = inspect(sample().download())
  expect(leaders).toHaveLength(3)
  expect(leaders[0]).toMatchObject(['Líder Delta', 'Operaciones', 'Jefe no registrado', expect.stringContaining('Confirmar')])
  expect(leaders[1][2]).toBe('Jefe principal por confirmar')
  expect(leaders[2][3]).toBe('Puesto')
  expect(leaders.flat().join(' ')).not.toMatch(/incorporar|agregar|crear|registrarlo|alta\b/i)
})

it('agrupa jefe de división y directo por nombre normalizado entre divisiones', () => {
  const rows = [employee('A'), employee('B', ' LIDER  SINTETICO ', { division: 'Otra' })]
  const { leaders } = inspect(prepare(workbook(rows)).download())
  expect(leaders).toHaveLength(1)
  expect(leaders[0][1]).toContain('Otra')
  expect(leaders[0][1]).toContain(rows[0].division)
})

it('diferencia la confirmación entre divisiones, el jefe sin ficha y el efecto indirecto', () => {
  const { people } = inspect(sample().download())
  const person = (key: string) => people.find(r => r[0] === 'Equipo ' + key)!
  expect(person('Sol').slice(2, 4)).toEqual(['Líder Sur', 'Servicios'])
  expect(person('Sol')[5]).toContain('La relación puede ser válida')
  expect(person('Alfa').slice(2, 5)).toEqual(['Líder Delta', '', 'Jefe no registrado'])
  expect(person('Gamma')[5]).toContain('Líder Delta')
  expect(person('Coral').slice(2, 4)).toEqual(['Sin indicar', ''])
  expect(person('Lago').slice(2, 5)).toEqual(['Líder Mar', 'Operaciones', 'Ficha del jefe incompleta'])
  expect(person('Este')[5]).toContain('cadena circular')
})

it('respeta los cruces que vuelven a la jefatura principal', () => {
  const other = employee('P', root.fullName, { division: 'Otra', divisionManager: name('P') })
  const rows = [root, other, { ...member, directManager: other.fullName }]
  expect(inspect(prepare(workbook(rows), [root.id]).download()).people).toEqual([])
})

it('mantiene dos homónimos con identidad distinta y omite la división de un jefe ambiguo', () => {
  const boss = employee('J', root.fullName, { divisionManager: root.fullName })
  const other = { ...boss, id: 'OTRO', division: 'Otra' }
  const rows = [root, boss, other, { ...member, directManager: boss.fullName },
    { ...member, id: 'DISTINTO', directManager: 'Jefatura ausente' }]
  const { leaders, people } = inspect(prepare(workbook(rows), [root.id]).download())
  expect(people.filter(r => r[0] === member.fullName)).toHaveLength(2)
  expect(people.find(r => r[2] === boss.fullName)?.[3]).toBe('')
  expect(leaders.filter(r => r[0] === boss.fullName)).toHaveLength(1)
})

it('incluye los casos con nivel asignado que V2 conserva como pendientes', () => {
  const { people } = inspect(prepare(workbook([{ ...root, directManager: root.fullName }, member])).download())
  expect(people).toHaveLength(1)
  expect(people[0][4]).toContain('su propio jefe')
  expect(people[0][5]).toContain('Confirmar')
})

it('el caso de 182 personas aporta un solo jefe provisional y dos ramas sin vincular', () => {
  const other = ['P', 'Q'].map(k => employee(k, '', { division: k, divisionManager: name(k) }))
  const rows = [...team(12, 168), employee('A', name('P')), employee('B', name('Q')), ...other]
  const { leaders, people } = inspect(prepare(workbook(rows), other.map(person => person.id)).download())
  expect(leaders.map(r => r[0])).toEqual([leaderName])
  expect(people.map(r => r.slice(0, 4))).toEqual([
    [name('A'), rows[0].division, name('P'), 'P'], [name('B'), rows[0].division, name('Q'), 'Q'],
  ])
})

it('incluye las 14 divisiones evaluadas aunque la búsqueda no produzca resultados', () => {
  const { download, tasks, report } = prepare(workbook(matrixRows()), [id(1)])
  expect(filterPeople(tasks.people, 'Sin coincidencias', '')).toHaveLength(0)
  const { leaders, people } = inspect(download())
  expect(leaders.map(r => r[0])).toEqual(tasks.leaders.map(t => t.name))
  expect(people.map(r => r[0])).toEqual(tasks.people.map(t => t.person.name))
  expect(new Set(people.map(r => r[0])).size).toBe(29)
  const expected = new Set<string>()
  for (const division of report.indexes.byDivision.keys()) {
    const view = buildOrganizationView(report.graph, { kind: 'division', division })
    for (const p of view.pending) expected.add(p.id)
  }
  const names = report.graph.employees.filter(e => expected.has(e.id)).map(e => e.original.fullName)
  expect(people.map(r => r[0]).sort()).toEqual(names.sort())
})

it('mantiene intactos los bytes del maestro, la marca regional y los resultados tras descargas repetidas', () => {
  const bytes = workbook(team(3, 5), /<c r="([B-H]4)"/g)
  const snapshot = bytes.slice(0)
  const { sheet, tasks, download } = prepare(bytes)
  const before = structuredClone(sheet.rows)
  const first = download()
  expect(inspect(download()).leaders).toEqual(inspect(first).leaders)
  expect(new Uint8Array(bytes)).toEqual(new Uint8Array(snapshot))
  expect(sheet.rows).toEqual(before)
  expect(sheet.rows[0].regional).toBe(true)
  expect(tasks.leaders).toHaveLength(1)
})

it('omite las columnas privadas, metadatos del libro, códigos y fichas sin pendientes', () => {
  const rows = [root, member, { ...employee('B', 'Jefatura ausente'), divisionManager: root.fullName }]
  const data = prepare(workbook(rows), [root.id]).download()
  const xml = part(data, 'worksheets/sheet1.xml') + part(data, 'worksheets/sheet2.xml')
  expect(xml).not.toMatch(/ID-TEST|Ficha A|Área ficticia|Puesto de prueba|Simulación|\b[VE]\d{2,3}\b|<f>/)
  const paths: string[] = CFB.read(new Uint8Array(data), { type: 'array' }).FullPaths
  expect(paths.some(p => /sharedStrings|externalLinks|drawings|charts|vbaProject|docProps|sheet3/.test(p))).toBe(false)
})

it('conserva nombres con símbolos XML y de fórmula como texto literal', () => {
  const literal = '=A1 & "Equipo" <X>'
  const { book } = inspect(prepare(workbook([root, { ...member, directManager: literal }]), [root.id]).download())
  for (const cell of [book.Sheets[leadersTab].A2, book.Sheets[peopleTab].C2]) {
    expect(cell).toMatchObject({ t: 's', v: literal })
    expect(cell.f).toBeUndefined()
  }
})

it('conserva los demás datos pendientes de una jefatura principal en una única fila', () => {
  const { leaders } = inspect(prepare(workbook([{ ...root, divisionManager: '' }, member])).download())
  expect(leaders).toHaveLength(1)
  expect(leaders[0][3]).toContain('jefe principal')
  expect(leaders[0][3]).toContain('Jefe de división')
})
