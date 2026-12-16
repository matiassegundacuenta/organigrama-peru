import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { utils, write } from 'xlsx'

const directory = new URL('../tests/fixtures/', import.meta.url)
const scenarios = JSON.parse(readFileSync(new URL('FTE_Casos_Prueba.json', directory), 'utf8'))
const { headers, rows } = scenarios.cases.find(item => item.id === 'valid')
const workbook = utils.book_new()
utils.book_append_sheet(workbook, utils.aoa_to_sheet([headers, ...rows]), 'FTE ficticio')
const output = fileURLToPath(new URL('FTE_valid.xlsx', directory))
writeFileSync(output, write(workbook, { type: 'buffer', bookType: 'xlsx' }))
console.log(output)
