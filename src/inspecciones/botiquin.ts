// Botiquines (pedido del dueño, 03/12/2026): la lista de medicamentos de cada botiquín, su historial y las inspecciones que se
// usan en las tarjetas y el registro. La base de datos decide quién ve y quién cambia (migración 20261203211151_botiquines).
import { db, mensaje, rpc } from '../empresas/datos'
import type { Frecuencia } from '../formatos/base'
import { BQ, type Fila, estadoVence } from '../formatos/motor'
import { periodoDe, type Periodo } from './periodos'

export type Insumo = { id: string; activo_id: string; nombre: string; cantidad: number; vence: string; orden: number }
export type Movimiento = {
  id: number
  activo_id: string
  insumo_id: string
  accion: 'agregar' | 'cambiar' | 'reponer' | 'quitar' | 'copiar'
  antes: { nombre?: string; cantidad?: number; vence?: string } | null
  despues: { nombre?: string; cantidad?: number; vence?: string; desde?: string } | null
  inspeccion_id: string | null
  por: string | null
  en: string
}
/** Una inspección de botiquín (cerrada), con la lista de ese día. */
export type InspeccionBq = { id: string; activo_id: string; numero: number; fecha: string; resultado: string | null; filas: Record<string, Fila[]> }

async function leer<T>(q: PromiseLike<{ data: unknown; error: { message?: string; code?: string } | null }>): Promise<T> {
  const { data, error } = await q
  if (error) throw new Error(mensaje(error))
  return data as T
}

export const leerInsumos = (empresaId: string) =>
  leer<Insumo[]>(db().from('bot_insumos').select('id, activo_id, nombre, cantidad, vence, orden').eq('empresa_id', empresaId).eq('vigente', true).order('orden'))
export const leerHistorial = (activoId: string) =>
  leer<Movimiento[]>(db().from('bot_historial').select('id, activo_id, insumo_id, accion, antes, despues, inspeccion_id, por, en').eq('activo_id', activoId).order('en', { ascending: false }).limit(100))
export const guardarInsumo = (activo: string, id: string | null, datos: { nombre: string; cantidad: number | string; vence: string }) =>
  rpc<string>('bot_guardar_insumo', { p_activo: activo, p_id: id, p_datos: datos })
export const quitarInsumo = (id: string) => rpc<null>('bot_quitar_insumo', { p_id: id })
export const copiarLista = (destino: string, origen: string) => rpc<number>('bot_copiar_lista', { p_destino: destino, p_origen: origen })

/** Inspecciones cerradas de botiquín de este formato (las más nuevas primero). */
export const inspeccionesBq = (plantillaId: string, desde?: string, hasta?: string) => {
  let q = db().from('inspecciones').select('id, activo_id, numero, fecha, resultado, filas').eq('plantilla_id', plantillaId).eq('estado', 'cerrada')
  if (desde) q = q.gte('fecha', desde)
  if (hasta) q = q.lte('fecha', hasta)
  return leer<InspeccionBq[]>(q.order('fecha', { ascending: false }).order('numero', { ascending: false }).limit(3000))
}

/** La última inspección de cada botiquín. */
export function ultimasPorBotiquin(lista: InspeccionBq[]): Map<string, InspeccionBq> {
  const m = new Map<string, InspeccionBq>()
  for (const i of lista) if (i.activo_id && !m.has(i.activo_id)) m.set(i.activo_id, i)
  return m
}

/** Medicamentos vencidos y por vencer (2 meses) a la fecha dada, según la lista de la última inspección de cada botiquín. */
export function vencimientos(ultimas: Map<string, InspeccionBq>, hoy: string) {
  const vencidos: { activo_id: string; nombre: string; vence: string }[] = []
  const porVencer: { activo_id: string; nombre: string; vence: string }[] = []
  for (const i of ultimas.values()) {
    for (const f of i.filas.insumos ?? []) {
      const vence = String(f[BQ.vence]?.valor ?? '')
      const e = estadoVence(vence, hoy)
      const x = { activo_id: i.activo_id, nombre: String(f[BQ.nombre]?.valor ?? ''), vence }
      if (e === 'vencido') vencidos.push(x)
      else if (e === 'por_vencer') porVencer.push(x)
    }
  }
  return { vencidos, porVencer }
}

/** Los períodos de un año según la frecuencia del formato (meses, trimestres, semanas…). */
export function periodosDelAnio(anio: number, frecuencia: Frecuencia): Periodo[] {
  const salida: Periodo[] = []
  const vistos = new Set<string>()
  for (let t = Date.UTC(anio, 0, 1); t <= Date.UTC(anio, 11, 31); t += 86_400_000) {
    const p = periodoDe(new Date(t).toISOString().slice(0, 10), frecuencia === 'sin_frecuencia' ? 'mensual' : frecuencia)
    if (p && !vistos.has(p.clave)) {
      vistos.add(p.clave)
      salida.push(p)
    }
  }
  return salida
}

/** Nombre de un movimiento del historial, en palabras simples. */
export function textoMovimiento(m: Movimiento): string {
  const n = m.despues?.nombre ?? m.antes?.nombre ?? 'Medicamento'
  const d = m.despues
  if (m.accion === 'agregar') return `Se agregó «${n}» (${d?.cantidad ?? '—'} · vence ${d?.vence ?? '—'})${m.inspeccion_id ? ' en una inspección' : ''}`
  if (m.accion === 'copiar') return `Se copió «${n}» desde el botiquín ${d?.desde ?? ''}`
  if (m.accion === 'quitar') return `Se quitó «${n}»`
  if (m.accion === 'reponer') return `Repuesto en la inspección: cantidad ${m.antes?.cantidad} → ${d?.cantidad} · vence ${m.antes?.vence} → ${d?.vence}`
  return `Se cambió «${m.antes?.nombre ?? n}»: ${m.antes?.cantidad} → ${d?.cantidad} · vence ${m.antes?.vence} → ${d?.vence}${m.antes?.nombre && m.antes.nombre !== d?.nombre ? ` · ahora «${d?.nombre}»` : ''}`
}

/** La fila con que empieza la inspección para un medicamento de la lista del botiquín. */
export const filaDeInsumo = (x: { id: string; nombre: string; cantidad: number; vence: string }): Fila => ({
  [BQ.id]: { valor: x.id },
  [BQ.nombre]: { valor: x.nombre },
  [BQ.necesaria]: { valor: x.cantidad },
  [BQ.existente]: { valor: null },
  [BQ.vence]: { valor: x.vence },
  [BQ.estado]: { valor: 'si' },
})
