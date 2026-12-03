// Estadísticas (pedido del dueño, 03/12/2026): datos de la app. La base de datos decide quién ve, llena y configura
// (migración 20261203124929_estadisticas); aquí solo se leen sus tablas y se llaman sus acciones.
import { db, mensaje, rpc } from '../empresas/datos'
import { CAMPOS, CONFIG_INICIAL, type Config, type DatosMes, type Ocultable } from './calculo'

export type Acceso = { ve: boolean; general: boolean; llenar: string[]; administrar: string[] }
/** Lo llenado en las columnas propias de un mes: { id de la columna: número o texto }. */
export type Extra = Record<string, number | string>
export type FilaMes = DatosMes & { sede_id: string; anio: number; mes: number; extra: Extra }
/** Columna propia de la empresa (03/12/2026): texto o número; el número suma mes a mes (acumula) o es solo de referencia. */
export type ColumnaPropia = { id: string; nombre: string; tipo: 'texto' | 'numero'; acumula: boolean; activa: boolean; orden: number }
export type Trimestre = {
  sede_id: string
  anio: number
  trimestre: number
  resultados: string
  causas: string
  conclusiones: string
  responsable: string
  cargo: string
  fecha: string | null
}
export type Objetivo = {
  sede_id: string | null
  anio: number
  modo: 'manual' | 'porcentaje'
  if_obj: number | null
  ig_obj: number | null
  ia_obj: number | null
  porcentaje: number | null
}
/** Código, versión y fecha de aprobación de cada hoja del registro (03/12/2026); los llena el administrador general en el engranaje. */
export type Formato = {
  mensual_codigo: string
  mensual_version: string
  mensual_aprobado: string | null
  trimestral_codigo: string
  trimestral_version: string
  trimestral_aprobado: string | null
}
export const FORMATO_VACIO: Formato = { mensual_codigo: '', mensual_version: '', mensual_aprobado: null, trimestral_codigo: '', trimestral_version: '', trimestral_aprobado: null }
/** ¿Falta algo del formato de esa hoja? */
export const faltaFormato = (f: Formato, hoja: 'mensual' | 'trimestral') => !f[`${hoja}_codigo`] || !f[`${hoja}_version`] || !f[`${hoja}_aprobado`]
export type Gestor = { persona_id: string; nombre: string; puede: boolean }

async function leer<T>(q: PromiseLike<{ data: unknown; error: { message?: string; code?: string } | null }>): Promise<T> {
  const { data, error } = await q
  if (error) throw new Error(mensaje(error))
  return data as T
}

const num = (x: unknown) => (x === null || x === undefined ? null : Number(x))

export const leerAcceso = () => rpc<Acceso>('est_mi_acceso', {})

export async function leerConfig(empresaId: string): Promise<{ config: Config; formato: Formato; ocultas: Ocultable[] }> {
  const filas = await leer<(Config & Formato & { ocultas: Ocultable[] })[]>(db().from('est_config')
    .select('estandar, columnas, ocultas, mensual_codigo, mensual_version, mensual_aprobado, trimestral_codigo, trimestral_version, trimestral_aprobado').eq('empresa_id', empresaId))
  const f = filas[0]
  if (!f) return { config: CONFIG_INICIAL, formato: FORMATO_VACIO, ocultas: [] }
  const { estandar, columnas, ocultas, ...formato } = f
  return { config: { estandar, columnas }, formato, ocultas: ocultas ?? [] }
}

export const leerColumnas = (empresaId: string) =>
  leer<ColumnaPropia[]>(db().from('est_columnas').select('id, nombre, tipo, acumula, activa, orden').eq('empresa_id', empresaId).order('orden'))
export const guardarOcultas = (ocultas: Ocultable[]) => rpc<null>('est_guardar_ocultas', { p_ocultas: ocultas })
export const guardarColumna = (c: { id: string | null; nombre: string; tipo: 'texto' | 'numero'; acumula: boolean; activa: boolean }) =>
  rpc<string>('est_guardar_columna', { p_id: c.id, p_nombre: c.nombre, p_tipo: c.tipo, p_acumula: c.acumula, p_activa: c.activa })

/** Meses de los años pedidos (el año y el anterior, para los objetivos por %). */
export async function leerMeses(empresaId: string, anios: number[]): Promise<FilaMes[]> {
  const filas = await leer<Record<string, unknown>[]>(
    db().from('est_meses').select(`sede_id, anio, mes, extra, ${CAMPOS.join(', ')}`).eq('empresa_id', empresaId).in('anio', anios))
  return filas.map((f) => ({ ...(f as FilaMes), extra: (f.extra as Extra) ?? {}, ...Object.fromEntries(CAMPOS.map((c) => [c, Number(f[c]) || 0])) }))
}

export const leerTrimestres = (empresaId: string, anio: number) =>
  leer<Trimestre[]>(db().from('est_trimestres').select('sede_id, anio, trimestre, resultados, causas, conclusiones, responsable, cargo, fecha')
    .eq('empresa_id', empresaId).eq('anio', anio))

export async function leerObjetivos(empresaId: string, anio: number): Promise<Objetivo[]> {
  const filas = await leer<Objetivo[]>(db().from('est_objetivos').select('sede_id, anio, modo, if_obj, ig_obj, ia_obj, porcentaje')
    .eq('empresa_id', empresaId).eq('anio', anio))
  return filas.map((o) => ({ ...o, if_obj: num(o.if_obj), ig_obj: num(o.ig_obj), ia_obj: num(o.ia_obj), porcentaje: num(o.porcentaje) }))
}

export const guardarMes = (sede: string, anio: number, mes: number, datos: DatosMes, extra: Extra) =>
  rpc<null>('est_guardar_mes', { p_sede: sede, p_anio: anio, p_mes: mes, p_datos: { ...datos, extra } })
export const borrarMes = (sede: string, anio: number, mes: number) => rpc<null>('est_borrar_mes', { p_sede: sede, p_anio: anio, p_mes: mes })
export const guardarTrimestre = (sede: string, anio: number, trimestre: number, datos: Omit<Trimestre, 'sede_id' | 'anio' | 'trimestre'>) =>
  rpc<null>('est_guardar_trimestre', { p_sede: sede, p_anio: anio, p_trimestre: trimestre, p_datos: datos })
export const guardarConfig = (cfg: Config) => rpc<null>('est_guardar_config', { p_estandar: cfg.estandar, p_columnas: cfg.columnas })
export const guardarFormato = (f: Formato) => rpc<null>('est_guardar_formato', { p_datos: f })
export const guardarObjetivo = (sede: string | null, anio: number, datos: { modo: 'manual' | 'porcentaje' | 'ninguno'; if?: string; ig?: string; ia?: string; porcentaje?: string }) =>
  rpc<null>('est_guardar_objetivo', { p_sede: sede, p_anio: anio, p_datos: datos })
export const leerGestores = (sede: string) => rpc<Gestor[]>('est_gestores', { p_sede: sede })
export const darEdicion = (sede: string, persona: string, puede: boolean) => rpc<null>('est_dar_edicion', { p_sede: sede, p_persona: persona, p_puede: puede })
