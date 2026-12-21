import type { DiagnosticCause, FteIssue, RuleCode } from '../../types/fteValidation'

export const topics: Record<RuleCode, string> = {
  V01: 'Encabezados incorrectos', V02: 'Revisar el archivo', V03: 'Datos faltantes',
  V04: 'DNI repetido', V05: 'Nombres repetidos', V06: 'Diferencias de escritura',
  V07: 'Falta el jefe directo', V08: 'Jefe no registrado', V09: 'Ficha del jefe rechazada',
  V10: 'Varios jefes con el mismo nombre', V11: 'Falta el jefe de división', V12: 'Jefe de división no registrado',
  V13: 'Distintos jefes de división', V14: 'La persona figura como su propio jefe', V15: 'Jefes que reportan entre sí',
  V16: 'Equipo pendiente de vincular', V17: 'Jefe principal', V18: 'Jefe de otra división',
  V19: 'Asignación de jefe por revisar', V20: 'Jefe provisional', V21: 'Equipo de origen o marca regional',
  V22: 'Color de la fila por revisar', V23: 'Posible doble conteo', V24: 'Valor de Excel por verificar',
  V25: 'Jefe principal con superior registrado', V26: 'Organigrama por revisar',
}

// Textos de presentación. Las observaciones y recomendaciones originales siguen en el detalle avanzado.
export function caseText(c: DiagnosticCause, main: FteIssue, types: RuleCode[], missing: string) {
  const info = c.severity === 'blue'
  const code = types.includes('V09') ? 'V09' : main.code
  let problem = topics[code]
  let nextStep = c.action.recommendation
  switch (code) {
    case 'V01':
      nextStep = 'Revise los nombres de las columnas en la primera fila con datos.'
      break
    case 'V02':
      problem = main.description
      break
    case 'V03':
      nextStep = 'Complete los campos que faltan en la ficha actual.'
      break
    case 'V04':
      nextStep = 'Compare las filas con el mismo DNI y confirme los datos correctos.'
      break
    case 'V05':
      nextStep = 'Confirme si son personas distintas antes de cambiar sus fichas.'
      break
    case 'V06':
      nextStep = info ? 'El nombre coincide. Puede unificar la escritura.' : 'Compare los nombres y confirme si son la misma persona.'
      break
    case 'V07':
      nextStep = 'Indique el jefe directo o confirme si esta persona es el jefe principal.'
      break
    case 'V08':
    case 'V12':
      if (c.action.newRecord === 'requires-confirmation') {
        nextStep = 'Confirme el nombre y si pertenece al equipo de Perú. Complete una sola ficha si corresponde.'
      } else if (!types.includes('V23')) {
        problem = 'Nombre del jefe por confirmar'
        nextStep = 'Verifique el nombre y la identidad del jefe. No cree otra ficha.'
      }
      break
    case 'V09':
      nextStep = 'Corrija la ficha del jefe. No cree otra fila.'
      break
    case 'V10':
      nextStep = 'Compare las fichas y confirme a quién reporta el colaborador.'
      break
    case 'V11':
    case 'V13':
      nextStep = 'Confirme quién dirige la división y revise el campo Jefe de División.'
      break
    case 'V14':
      nextStep = info ? 'Ya se confirmó como jefe principal.' : 'Confirme si es el jefe principal o corrija el jefe directo.'
      break
    case 'V15':
      nextStep = 'Revise quién reporta a quién y confirme qué jefe debe corregirse.'
      break
    case 'V16':
      nextStep = 'Revise al jefe del equipo. Conserve las relaciones correctas.'
      break
    case 'V17':
      problem = info ? 'Jefe principal confirmado' : 'Confirmar jefe principal'
      nextStep = info ? 'Mantenga el equipo a cargo del jefe confirmado.' :
        types.includes('V21') ? 'Confirme dónde termina el equipo sin registrar al jefe externo en la plantilla.' :
          'Verifique a quién reporta el equipo antes de asignarle un jefe.'
      break
    case 'V18':
      if (!info) {
        problem = 'Colaborador pendiente de vincular'
        nextStep = 'Confirme dónde mostrar al colaborador en su división. Conserve el jefe registrado si es correcto.'
      } else {
        nextStep = c.impacts.some(i => i.options.kind === 'division' && i.effect === 'blocking')
          ? 'Conserve la relación si es correcta. Revise dónde mostrar al equipo en su división.'
          : 'La relación entre divisiones es válida. No requiere corrección por este motivo.'
      }
      break
    case 'V19':
      nextStep = 'Pida a soporte que verifique la asignación del jefe.'
      break
    case 'V20':
      nextStep = 'Confirme los datos del jefe provisional. El organigrama no lo suma a la plantilla.'
      break
    case 'V21':
      if (main.category === 'data') {
        problem = 'Fila con marca regional'
        nextStep = 'El color de la fila por sí solo no confirma el país ni el tipo de jefe.'
      } else if (info) {
        problem = 'Jefe externo confirmado'
        nextStep = 'Mantenga al jefe externo fuera del conteo de colaboradores.'
      } else {
        problem = 'Pertenencia al equipo por confirmar'
        nextStep = 'Confirme si el jefe pertenece al equipo de Perú.'
      }
      break
    case 'V22':
      nextStep = 'Revise el color de los siete campos antes de confirmar la marca regional.'
      break
    case 'V23':
      nextStep = c.action.owner === 'support' ? 'Pida a soporte que verifique el conteo.' :
        'Confirme la identidad antes de contar a esta persona.'
      break
    case 'V24':
      nextStep = 'Revise las celdas indicadas y guarde el Excel con los resultados de las fórmulas.'
      break
    case 'V25':
      nextStep = 'Ya se confirmó al jefe principal. Revise el superior registrado si cambia esa decisión.'
      break
    case 'V26':
      nextStep = 'Revise los pendientes de este organigrama. Conserve las relaciones correctas.'
      break
  }
  if (code === 'V03' && missing) problem += ' · ' + missing
  return { problem, nextStep }
}
