// Calculadora de papel (17/11/2026). La base de datos solo cuenta (resumen_papel); aquí se convierte en hojas y equivalencias.
// Las hojas por documento son un promedio razonable de lo que ocuparía cada registro en papel; se pueden ajustar aquí en un solo lugar.
import { db, mensaje } from '../empresas/datos'

export type ConteoPapel = {
  inspecciones: number
  hallazgos: number
  fotos: number
  programas: number
  entregas_epp: number
  condiciones: number
  solicitudes: number
}

/** Lo contado en un mes (mes = «2026-11»). */
export type ConteoMes = Partial<ConteoPapel> & { mes: string }

export type ClaveDocumento = keyof ConteoPapel

/** Hojas A4 que gastaría cada documento si se hiciera en papel. */
export const HOJAS_POR: Record<ClaveDocumento, { nombre: string; hojas: number }> = {
  inspecciones: { nombre: 'Inspecciones cerradas (formato impreso)', hojas: 2 },
  hallazgos: { nombre: 'Hallazgos y planes de acción (ficha de seguimiento)', hojas: 0.5 },
  fotos: { nombre: 'Fotos de evidencia (4 por hoja impresa)', hojas: 0.25 },
  programas: { nombre: 'Programas anuales de SST aprobados', hojas: 8 },
  entregas_epp: { nombre: 'Entregas de EPP (registro con conformidad)', hojas: 0.5 },
  condiciones: { nombre: 'Condiciones de la matriz (filas de la matriz impresa)', hojas: 0.25 },
  solicitudes: { nombre: 'Solicitudes de cambio (carta o memo)', hojas: 1 },
}

/** Cifras de referencia de uso común; son estimaciones y se dicen así en pantalla. */
export const EQUIVALENCIAS = { gramosPorHoja: 5, hojasPorArbol: 8333, litrosAguaPorHoja: 10, gramosCo2PorHoja: 5 }

export type ResultadoPapel = {
  filas: { clave: ClaveDocumento; nombre: string; cantidad: number; hojas: number }[]
  hojas: number
  resmas: number
  kilos: number
  arboles: number
  agua: number
  co2: number
}

export function calcularPapel(c: ConteoPapel): ResultadoPapel {
  const filas = (Object.keys(HOJAS_POR) as ClaveDocumento[]).map((clave) => ({
    clave,
    nombre: HOJAS_POR[clave].nombre,
    cantidad: Number(c[clave]) || 0,
    hojas: (Number(c[clave]) || 0) * HOJAS_POR[clave].hojas,
  }))
  const hojas = Math.round(filas.reduce((s, f) => s + f.hojas, 0))
  const e = EQUIVALENCIAS
  return {
    filas,
    hojas,
    resmas: hojas / 500,
    kilos: (hojas * e.gramosPorHoja) / 1000,
    arboles: hojas / e.hojasPorArbol,
    agua: hojas * e.litrosAguaPorHoja,
    co2: (hojas * e.gramosCo2PorHoja) / 1000,
  }
}

/** Lo digitalizado mes a mes (el más antiguo primero). */
export async function leerConteoPapel(): Promise<ConteoMes[]> {
  const { data, error } = await db().rpc('resumen_papel_mensual')
  if (error) throw new Error(mensaje(error))
  return (data ?? []) as ConteoMes[]
}

/** Suma de los meses elegidos (todos si no se indica ninguno). */
export function sumarMeses(meses: ConteoMes[], mes?: string): ConteoPapel {
  const t: ConteoPapel = { inspecciones: 0, hallazgos: 0, fotos: 0, programas: 0, entregas_epp: 0, condiciones: 0, solicitudes: 0 }
  for (const m of meses) {
    if (mes && m.mes !== mes) continue
    for (const k of Object.keys(t) as ClaveDocumento[]) t[k] += Number(m[k]) || 0
  }
  return t
}
