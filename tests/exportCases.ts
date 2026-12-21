import { importXlsx } from '../src/services/importXlsx'
import { reviewSheet } from '../src/services/review'
import { diagnoseReview } from '../src/engine/fteValidation/diagnose'
import { buildTasks } from '../src/components/validator/tasks'
import { buildModel } from '../src/components/validator/model'
import { pendingReport } from '../src/exporters/fte/report'
import { employee } from './provisionalCases'
import { workbook } from './styledWorkbook'

export function sample() {
  const leader = 'Líder Faro'
  function person(key: string, manager: string, division = 'Operaciones', head = leader) {
    return employee(key, manager, { fullName: key, division, divisionManager: head })
  }
  const rows = [
    person(leader, ''),
    person('Equipo Alfa', 'Líder Delta'),
    person('Equipo Beta', 'Líder Delta'),
    person('Equipo Gamma', 'Equipo Alfa'),
    { ...person('Líder Mar', leader), position: '' },
    person('Equipo Lago', 'Líder Mar'),
    person('Equipo Coral', ''),
    person('Líder Sur', '', 'Servicios', 'Líder Sur'),
    person('Equipo Sol', 'Líder Sur'),
    person('Equipo Norte', 'Equipo Este'),
    person('Equipo Este', 'Equipo Norte'),
  ]
  return prepare(workbook(rows, /<c r="([B-H]4)"/g), [rows[7].id])
}

export function prepare(bytes: ArrayBuffer, approved: string[] = []) {
  const sheet = importXlsx(bytes)
  if (sheet.status !== 'processed') throw new Error(sheet.status)
  const report = reviewSheet(sheet, approved)
  const d = diagnoseReview(sheet, report)
  const tasks = buildTasks(d, buildModel(d, sheet), sheet)
  return { sheet, report, tasks, download: () => pendingReport(tasks) }
}
