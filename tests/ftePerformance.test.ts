import { expect, it } from 'vitest'
import { diagnoseReview } from '../src/engine/fteValidation/diagnose'
import { importXlsx } from '../src/services/importXlsx'
import { reviewSheet } from '../src/services/review'
import type { Employee } from '../src/types/employee'
import { matrixRows, id } from './matrixCases'
import { employee, leaderName, name } from './provisionalCases'
import { workbook } from './styledWorkbook'

function prepare(rows: Employee[], roots: string[]) {
  const sheet = importXlsx(workbook(rows))
  if (sheet.status !== 'processed') throw new Error(sheet.status)
  const review = reviewSheet(sheet, roots)
  return () => diagnoseReview(sheet, review)
}

function measure(scenario: string, run: ReturnType<typeof prepare>) {
  const result = run()
  if (process.env.FTE_TIMINGS === '1') {
    const samples = []
    for (let i = 0; i < 5; ++i) {
      const start = performance.now()
      run()
      samples.push(performance.now() - start)
    }
    // Solo el identificador del escenario sintético y tiempos agregados.
    console.info(scenario, samples.sort((a, b) => a - b)[2].toFixed(2), 'ms')
  }
  return result
}

it('J · llega a 12 000 niveles de forma iterativa y reconstruye solo el recorrido solicitado', () => {
  const rows = Array.from({ length: 12000 }, (_, i) => employee(String(i), i ? name(String(i - 1)) : leaderName))
  const d = measure('Cadena', prepare(rows, []))
  expect(d.metrics).toMatchObject({ direct: 1, indirect: 11999, uniqueAffected: 12000, missingLeaderNames: 1 })
  expect(d.components).toHaveLength(1)
  expect(d.causes.every(c => c.affected.paths.length === 0)).toBe(true)
  const path = d.pathFor(12003)
  expect(path.rows).toHaveLength(12000)
  expect(path.lastLink).toEqual([5, 4])
  expect(path.breakCell?.address).toBe('C4')
}, 30000)

it('concilia la matriz de V2 con 857 registros y 14 gerencias', () => {
  const d = measure('Matriz', prepare(matrixRows(), [id(1)]))
  expect(d.metrics).toMatchObject({ imported: 857, evaluated: 857, accepted: 857, declaredDivisions: 14 })
  expect(d.views).toHaveLength(16)
  const rows = d.components.flatMap(component => component.rows)
  expect(new Set(rows).size).toBe(857)
  expect(rows.length).toBe(857)
  expect(d.metrics.uniqueAffected).toBeLessThanOrEqual(d.metrics.accepted)
}, 30000)

it('consolida 857 menciones y varias incidencias por fila sin multiplicar personas', () => {
  const rows = Array.from({ length: 857 }, (_, i) => employee(String(i), 'Ausente ' + i % 40, {
    division: 'Sector ' + i % 8, divisionManager: '', position: i % 11 ? 'Rol sintético' : '',
  }))
  const d = measure('Múltiples', prepare(rows, []))
  expect(d.metrics).toMatchObject({ imported: 857, rejected: 78, accepted: 779,
    missingLeaderNames: 40, direct: 779, indirect: 0, uniqueAffected: 779 })
  expect(d.causes.filter(c => c.issues.some(i => i.code === 'V08'))).toHaveLength(40)
  expect(d.metrics.observations).toBeGreaterThan(d.causes.length)
}, 30000)
