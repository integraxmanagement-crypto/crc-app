// Programa anual de SST (tarea 3.4-E). Se lee con las reglas RLS (lo ven el administrador y el gestor) y se escribe
// solo con las acciones de la base de datos, que revisan los permisos por dentro.
import { conMemoria } from '../cache'
import { conLimite, db, mensaje, rpc } from '../empresas/datos'
import { sedeActiva } from '../sedeActiva'
import type { NodoBase } from './numeracion'

export type Programa = {
  id: string
  empresa_id: string
  sede_id: string | null
  anio: number
  nombre: string
  codigo_formato: string | null
  version_formato: string | null
  fecha_aprobacion: string | null
  meta_cumplimiento: number
  estado: 'borrador' | 'aprobado'
  seguimiento: 'semana' | 'mes' // una casilla por semana o por mes (se elige al crear el programa)
  aprobado_por: string | null
  aprobado_en: string | null
  vigente: boolean
  actualizado_en: string
  sedes: { nombre: string } | null
}
export type Nodo = NodoBase & {
  programa_id: string
  texto: string
  recursos: string | null
  responsable_id: string | null
  meta_pct: number | null
  observaciones: string | null
  plantilla_id: string | null
  unidad_id: string | null // área de la actividad (revisión LOTO, 29/10/2026)
  frecuencia: FrecuenciaActividad | null // vacía = manual (semanas o meses elegidos a mano)
  mes_inicio?: number | null // mes desde el que corre la frecuencia (vacío = enero), 03/12/2026
  // Responsable (02/12/2026): una persona (responsable_id), un rol (los de siempre o «r-<id>» de la empresa) o un texto escrito.
  responsable_rol: string | null
  responsable_texto: string | null
}
export type Responsabilidad = Pick<Nodo, 'responsable_id' | 'responsable_rol' | 'responsable_texto'>
/** Frecuencia de una actividad (pedido del dueño, 29/10/2026): periódica, o vacía = manual. */
export type FrecuenciaActividad = 'semanal' | 'mensual' | 'bimestral' | 'trimestral' | 'semestral' | 'anual'
export const NOMBRE_FRECUENCIA_ACTIVIDAD: Record<FrecuenciaActividad, string> = {
  semanal: 'Semanal', mensual: 'Mensual', bimestral: 'Bimestral', trimestral: 'Trimestral', semestral: 'Semestral', anual: 'Anual',
}
export type Meta = { id: string; nodo_id: string; orden: number; texto: string; indicador: string | null }
export type Semana = {
  id: string
  actividad_id: string
  semana: number
  programada: boolean
  manual: boolean
  manual_comentario: string | null
  manual_foto_ruta: string | null
  manual_pdf_ruta: string | null
  manual_por: string | null
  manual_en: string | null
}
export type Ejecucion = { actividad_id: string; semana: number; inspecciones: number; ultima: string }
export type Responsable = { persona_id: string; apellidos_nombres: string; rol: string }
export type Cambio = { id: number; nodo_id: string | null; cambio: string; detalle: Record<string, unknown> | null; motivo: string | null; hecho_por: string | null; hecho_en: string }

async function leer<T>(q: PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>): Promise<T> {
  const { data, error } = await q
  if (error) throw new Error(mensaje(error))
  return data as T
}

// Con una sede activa se ven los programas de esa sede y el general (de todas las sedes).
export const listarProgramas = (empresaId: string) => {
  const q = db().from('passt_programas').select('*, sedes(nombre)').eq('empresa_id', empresaId)
  const sede = sedeActiva()
  return leer<Programa[]>(conLimite((sede ? q.or(`sede_id.eq.${sede},sede_id.is.null`) : q).order('anio', { ascending: false }).order('nombre')))
}

/** Todo lo de un programa de una vez: encabezado, árbol, metas, semanas, ejecución por inspecciones e historial. */
export async function leerPrograma(id: string) {
  const [programa, nodos, metas, semanas, ejecucion, historial] = await Promise.all([
    leer<Programa>(db().from('passt_programas').select('*, sedes(nombre)').eq('id', id).single()),
    leer<Nodo[]>(db().from('passt_nodos').select('*').eq('programa_id', id)),
    leer<Meta[]>(db().from('passt_metas').select('id, nodo_id, orden, texto, indicador, passt_nodos!inner(programa_id)').eq('passt_nodos.programa_id', id).order('orden')),
    leer<Semana[]>(db().from('passt_semanas').select('*, passt_nodos!inner(programa_id)').eq('passt_nodos.programa_id', id)),
    rpc<Ejecucion[]>('passt_ejecucion', { p_programa: id }),
    leer<Cambio[]>(db().from('passt_historial').select('id, nodo_id, cambio, detalle, motivo, hecho_por, hecho_en').eq('programa_id', id).order('id', { ascending: false }).limit(200)),
  ])
  return { programa, nodos, metas, semanas, ejecucion, historial }
}
export type DatosPrograma = Awaited<ReturnType<typeof leerPrograma>>

/** Áreas vigentes de la empresa, en árbol, para elegir el área de una actividad. */
export const areasDeEmpresa = (empresaId: string) =>
  conMemoria(`areas:${empresaId}`, () =>
    leer<{ id: string; nombre: string; nivel: string; padre_id: string | null; vigente: boolean }[]>(
      db().from('unidades').select('id, nombre, nivel, padre_id, vigente').eq('empresa_id', empresaId).eq('vigente', true).order('nombre'),
    ),
  )
export const responsables = (empresaId: string) => rpc<Responsable[]>('passt_responsables', { p_empresa: empresaId })
/** Actividades del año que tengo a cargo, como persona o por mi rol (02/12/2026); también para quien no ve el programa. */
export type MiActividad = {
  actividad_id: string; empresa_id: string; programa_id: string; programa_nombre: string; seguimiento: 'semana' | 'mes'; seccion: string | null; texto: string
  plantilla_id: string | null; plantilla_nombre: string | null; unidad_id: string | null; unidad_nombre: string | null; por_rol: string | null
  programadas: number[]; manuales: number[]; por_inspeccion: Record<string, number>; puedo_ver_programa: boolean
}
export const misActividadesPasst = (anio: number) => rpc<MiActividad[]>('mis_actividades_passt', { p_anio: anio })
export const trabajadores = (empresaId: string) => rpc<number | null>('passt_trabajadores', { p_empresa: empresaId })
export const formatosDeEmpresa = (empresaId: string) =>
  conMemoria(`formatos:${empresaId}`, () =>
    leer<{ id: string; nombre: string; vigente: boolean }[]>(db().from('plantillas').select('id, nombre, vigente').eq('empresa_id', empresaId).order('nombre')),
  )

export const crearPrograma = (empresaId: string, datos: { anio: number; sede_id: string | null; nombre: string; seguimiento: 'semana' | 'mes' }) =>
  rpc<string>('crear_programa', { p_empresa: empresaId, p_datos: datos })
export const duplicarPrograma = (id: string, datos: { anio: number; sede_id: string | null; nombre: string }) =>
  rpc<string>('duplicar_programa', { p_id: id, p_datos: datos })
export const guardarPrograma = (id: string, datos: Record<string, unknown>) => rpc<void>('guardar_programa', { p_id: id, p_datos: datos })
export const aprobarPrograma = (id: string) => rpc<void>('aprobar_programa', { p_id: id })
export const cambiarVigenciaPrograma = (id: string, vigente: boolean) => rpc<void>('cambiar_vigencia_programa', { p_id: id, p_vigente: vigente })
// Un gestor sin la facultad de cambiar el programa aprobado no lo cambia: lo PIDE (etapa 2, 03/11/2026) y un administrador de su sede lo aprueba o lo
// deniega. Mientras la pantalla lo indique con `pedirEnVezDeHacer(programa)`, estas acciones envían la solicitud en lugar de hacer el cambio.
let pidiendoCambioDe: string | null = null
export const pedirEnVezDeHacer = (programa: string | null) => {
  pidiendoCambioDe = programa
}
const pedir = (operacion: string, args: Record<string, unknown>, motivo: string | null) =>
  rpc<string>('solicitar_cambio', { p_tipo: 'cambio_programa', p_objetivo: pidiendoCambioDe, p_datos: { operacion, ...args }, p_motivo: motivo ?? '' })

export const guardarNodo = async (programa: string, id: string | null, datos: Record<string, unknown>) => {
  if (pidiendoCambioDe) {
    await pedir('guardar_nodo', { p_id: id, p_datos: datos }, typeof datos.motivo === 'string' ? datos.motivo : null)
    return id ?? ''
  }
  return rpc<string>('guardar_nodo', { p_programa: programa, p_id: id, p_datos: datos })
}
export const moverNodo = async (id: string, datos: { direccion?: 'subir' | 'bajar'; padre_id?: string; motivo?: string }) => {
  if (pidiendoCambioDe) await pedir('mover_nodo', { p_id: id, p_datos: datos }, datos.motivo ?? null)
  else await rpc<void>('mover_nodo', { p_id: id, p_datos: datos })
}
export const bajaNodo = async (id: string, motivo: string | null) => {
  if (pidiendoCambioDe) await pedir('baja_nodo', { p_id: id }, motivo)
  else await rpc<void>('baja_nodo', { p_id: id, p_motivo: motivo })
}
export const guardarMetas = async (nodo: string, metas: { texto: string; indicador: string }[], motivo: string | null) => {
  if (pidiendoCambioDe) await pedir('guardar_metas', { p_nodo: nodo, p_metas: metas }, motivo)
  else await rpc<void>('guardar_metas', { p_nodo: nodo, p_metas: metas, p_motivo: motivo })
}
export const programarSemana = async (actividad: string, semana: number, programada: boolean, motivo: string | null) => {
  if (pidiendoCambioDe) await pedir('programar_semana', { p_actividad: actividad, p_semana: semana, p_programada: programada }, motivo)
  else await rpc<void>('programar_semana', { p_actividad: actividad, p_semana: semana, p_programada: programada, p_motivo: motivo })
}

/** Tamaño máximo del PDF de una marca manual (el almacén «passt-pdf» tiene el mismo tope). */
export const PDF_MAX_BYTES = 10485760

/** Un PDF de verdad empieza con «%PDF»: así no se sube cualquier archivo renombrado. */
export async function esPdf(archivo: Blob) {
  return (await archivo.slice(0, 5).text()).startsWith('%PDF')
}

/**
 * Marca a mano una semana como ejecutada (con foto y PDF opcionales, que se suben antes a su almacén privado) o quita la marca.
 * El PDF es el registro firmado o el sustento de lo que se hizo (pedido del dueño, 03/11/2026).
 */
export async function marcarSemana(n: Pick<Nodo, 'id'> & { empresa_id: string }, semana: number, ejecutada: boolean, comentario: string | null, foto: Blob | null, pdf: Blob | null = null) {
  let ruta: string | null = null
  let rutaPdf: string | null = null
  if (ejecutada && foto) {
    ruta = `${n.empresa_id}/${n.id}/passt-${semana}-${crypto.randomUUID().slice(0, 8)}.jpg`
    const { error } = await db().storage.from('evidencias').upload(ruta, foto, { contentType: 'image/jpeg', upsert: false })
    if (error) throw new Error(mensaje(error))
  }
  if (ejecutada && pdf) {
    if (pdf.size > PDF_MAX_BYTES) throw new Error('El PDF pesa más de 10 MB.')
    if (!(await esPdf(pdf))) throw new Error('El archivo no es un PDF.')
    rutaPdf = `${n.empresa_id}/${n.id}/passt-${semana}-${crypto.randomUUID().slice(0, 8)}.pdf`
    const { error } = await db().storage.from('passt-pdf').upload(rutaPdf, pdf, { contentType: 'application/pdf', upsert: false })
    if (error) throw new Error(mensaje(error))
  }
  await rpc<void>('marcar_semana', {
    p_actividad: n.id, p_semana: semana, p_ejecutada: ejecutada, p_comentario: comentario, p_foto_ruta: ruta, p_foto_bytes: foto?.size ?? null,
    p_pdf_ruta: rutaPdf, p_pdf_bytes: pdf?.size ?? null,
  })
}

/** Enlace temporal (10 minutos) para ver la foto o el PDF de una marca manual. */
export async function enlaceMarca(ruta: string, tipo: 'foto' | 'pdf') {
  const { data, error } = await db().storage.from(tipo === 'pdf' ? 'passt-pdf' : 'evidencias').createSignedUrl(ruta, 600)
  if (error) throw new Error(mensaje(error))
  return data.signedUrl
}

export const NOMBRE_TIPO: Record<Nodo['tipo'], string> = {
  objetivo_general: 'Objetivo general',
  objetivo_especifico: 'Objetivo específico',
  seccion: 'Sección',
  actividad: 'Actividad',
}
export const HIJO_DE: Partial<Record<Nodo['tipo'], Nodo['tipo']>> = { objetivo_general: 'objetivo_especifico', objetivo_especifico: 'seccion', seccion: 'actividad' }
