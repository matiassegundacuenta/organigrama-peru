import type { Employee } from '../src/types/employee'
import { employee, name } from './provisionalCases'

// Propios, N1, N2, N3, N4+, salidas estrictas.
export const matrix = [
  [1, 1, 0, 0, 0, 0], [32, 1, 11, 19, 0, 1], [12, 1, 3, 8, 0, 0],
  [24, 1, 7, 15, 1, 0], [94, 1, 8, 37, 36, 12], [36, 1, 6, 16, 1, 12],
  [51, 1, 6, 40, 0, 4], [213, 1, 4, 32, 176, 0], [182, 0, 3, 51, 126, 2],
  [142, 1, 7, 27, 107, 0], [13, 1, 5, 5, 2, 0], [27, 1, 3, 10, 13, 0],
  [26, 1, 13, 12, 0, 0], [4, 1, 3, 0, 0, 0],
]

export const sector = (g: number) => 'Sector sintético ' + g
export const key = (g: number, level = 1, i = 0) => [g, level, i].join('-')
export const id = (g: number, level = 1, i = 0) => employee(key(g, level, i)).id

const distributions = new Map([
  [3, [6, 2, 0]], [4, [9, 6]], [7, [27, 11, 2]], [8, [10, 15, 7, 0]],
  [9, [9, 6, 36]], [10, [5, 5, 5, 5, 3, 2, 2]], [12, [3, 7, 0]],
])

export function matrixRows() {
  const rows: Employee[] = []
  function add(g: number, level: number, i: number, boss: string) {
    const superior = g <= 8 ? name(key(1)) : 'Superior sin ficha'
    const declared = level === 1 ? superior : name(key(g))
    const row = employee(key(g, level, i), boss, {
      division: sector(g), divisionManager: declared, area: 'Unidad ' + (level < 3 ? 1 : 2),
      position: level < 4 ? 'Función ' + level : 'Especialidad ' + i % 3,
    })
    rows.push(row)
    return row
  }
  matrix.forEach(([, registered, second, third, lower], index) => {
    const g = index + 1
    if (registered) {
      const leader = add(g, 1, 0, g <= 8 ? name(key(1)) : 'Superior sin ficha')
      if (g === 13) leader.fullName += '\u00a0 '
    }
    for (let i = 0; i < second; i++) add(g, 2, i, name(key(g)))
    const parents = distributions.get(g)?.flatMap((count, j) => Array<number>(count).fill(j))
    for (let i = 0; i < third; i++) add(g, 3, i, name(key(g, 2, parents?.[i] ?? i % second)))
    const fourth = g === 9 ? 62 : lower
    for (let i = 0; i < fourth; i++) add(g, 4, i, name(key(g, 3, g === 4 ? 9 : i % third)))
    for (let i = fourth; i < lower; i++) add(g, 5, i - fourth, name(key(g, 4, i % fourth)))
  })
  // Cero identifica exclusivamente las ramas de control fuera de la cadena estricta.
  add(2, 0, 0, 'Supervisor sin ficha')
  for (let i = 0; i < 9; i++) add(5, 0, i, name(key(4, 2, 1)))
  for (let i = 9; i < 11; i++) add(5, 0, i, name(key(6, 0, 0)))
  add(5, 0, 11, 'Supervisor sin ficha')
  const managers = [key(5, 2), key(7, 2), key(7, 2), key(7, 2, 1), key(11, 2), key(5, 2), key(5, 2)]
  managers.forEach((boss, i) => add(6, 0, i, name(boss)))
  for (let i = 7; i < 12; i++) add(6, 0, i, name(key(6, 0)))
  add(7, 0, 0, name(key(6, 0)))
  add(7, 0, 1, name(key(6, 2)))
  for (let i = 2; i < 4; i++) add(7, 0, i, name(key(7, 0)))
  add(9, 0, 0, name(key(7, 2)))
  add(9, 0, 1, name(key(6, 2)))
  return rows
}
