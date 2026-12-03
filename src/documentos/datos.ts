// Documentos (pedido del dueño, 01/12/2026): datos de la app. La base de datos decide quién ve y quién edita
// (migración 20261201212825_documentos); aquí solo se llaman sus acciones y se leen sus tablas.
import { conLimite, db, mensaje, rpc } from '../empresas/datos'

export const MAXIMO_BYTES = 20 * 1024 * 1024

export type Clase = { id: string; nombre: string }
export type Documento = {
  id: string
  clase_id: string
  codigo: string
  nombre: string
  version: string
  aprobado_el: string
  vence_el: string | null
  publico: boolean
  compartido_con: string[] // grupos con los que se comparte (03/12/2026): roles adicionales y «cuenta:<tipo>»
  archivo_ruta: string
  archivo_bytes: number
  actualizado_en: string
}
export type Acceso = { veo: boolean; edito: boolean; general: boolean }
/** Tipos de cuenta con los que se puede compartir un documento (además de los roles adicionales). */
export const GRUPOS_CUENTA = [
  { codigo: 'cuenta:gestor', titulo: 'Gestores' },
  { codigo: 'cuenta:usuario_gestor', titulo: 'Usuarios gestores' },
  { codigo: 'cuenta:usuario', titulo: 'Usuarios' },
] as const
/** Lee el PDF para verlo en pantalla (quien solo puede ver, sin descargar). */
export async function bytesDelPdf(d: Documento): Promise<ArrayBuffer> {
  const { data, error } = await db().storage.from('documentos').download(d.archivo_ruta)
  if (error || !data) throw new Error(mensaje(error) || 'No se pudo abrir el documento.')
  return data.arrayBuffer()
}
export type Gestor = { persona_id: string; apellidos_nombres: string; puede_editar: boolean }
export type DatosDocumento = Omit<Documento, 'archivo_ruta' | 'archivo_bytes' | 'actualizado_en'>

export const miAcceso = () => rpc<Acceso>('doc_mi_acceso', {})

export async function leerClases(): Promise<Clase[]> {
  const { data, error } = await conLimite(db().from('doc_clases').select('id, nombre').order('nombre'))
  if (error) throw new Error(mensaje(error))
  return data as Clase[]
}

export async function leerDocumentos(): Promise<Documento[]> {
  const { data, error } = await conLimite(
    db().from('documentos').select('id, clase_id, codigo, nombre, version, aprobado_el, vence_el, publico, compartido_con, archivo_ruta, archivo_bytes, actualizado_en').order('codigo'),
  )
  if (error) throw new Error(mensaje(error))
  return data as Documento[]
}

export const guardarClase = (id: string | null, nombre: string) => rpc<string>('doc_guardar_clase', { p_id: id, p_nombre: nombre })
export const borrarClase = (id: string) => rpc<null>('doc_borrar_clase', { p_id: id })
export const leerGestores = () => rpc<Gestor[]>('doc_gestores', {})
export const darEdicion = (persona: string, puede: boolean) => rpc<null>('doc_dar_edicion', { p_persona: persona, p_puede: puede })
export const tokenQr = () => rpc<string>('doc_qr_token', {})

const azar8 = () => [...crypto.getRandomValues(new Uint8Array(4))].map((b) => b.toString(16).padStart(2, '0')).join('')

/** ¿Es de verdad un PDF? Se revisa la firma del archivo («%PDF-»), no solo la extensión. */
export async function esPdf(archivo: File): Promise<boolean> {
  const inicio = new Uint8Array(await archivo.slice(0, 5).arrayBuffer())
  return String.fromCharCode(...inicio) === '%PDF-'
}

/**
 * Guarda un documento. Con `archivo`, primero sube el PDF a la carpeta del documento y luego lo deja como vigente;
 * la versión anterior se borra del almacén (decisión del dueño: no se guarda historial).
 */
export async function guardarDocumento(empresaId: string, datos: DatosDocumento, archivo: File | null) {
  let ruta: string | null = null
  if (archivo) {
    if (archivo.size > MAXIMO_BYTES) throw new Error('El PDF pesa más de 20 MB.')
    if (!(await esPdf(archivo))) throw new Error('El archivo no es un PDF.')
    ruta = `${empresaId}/${datos.id}/${azar8()}.pdf`
    const { error } = await db().storage.from('documentos').upload(ruta, archivo, { contentType: 'application/pdf', upsert: false })
    if (error) throw new Error(mensaje(error) || 'No se pudo subir el PDF.')
  }
  try {
    const r = await rpc<{ anterior: string | null }>('doc_guardar', { p_datos: { ...datos, vence_el: datos.vence_el || null, archivo_ruta: ruta } })
    if (r.anterior) await db().storage.from('documentos').remove([r.anterior])
  } catch (e) {
    if (ruta) await db().storage.from('documentos').remove([ruta]) // no deja el PDF suelto si no se guardó
    throw e
  }
}

export async function eliminarDocumento(id: string) {
  const ruta = await rpc<string>('doc_eliminar', { p_id: id })
  await db().storage.from('documentos').remove([ruta])
}

/** Baja el PDF vigente con el nombre «CÓDIGO - Nombre - vVERSIÓN.pdf». */
export async function descargarPdf(d: Documento) {
  const { data, error } = await db().storage.from('documentos').download(d.archivo_ruta)
  if (error || !data) throw new Error(mensaje(error) || 'No se pudo bajar el PDF.')
  const url = URL.createObjectURL(new Blob([data], { type: 'application/pdf' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `${d.codigo} - ${d.nombre} - v${d.version}.pdf`.replace(/[\\/:*?"<>|]+/g, ' ')
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/**
 * Programa anual en Documentos (02/12/2026): sube el PDF de línea base a la carpeta del documento «Programa anual de SST» de su empresa
 * (o sede) y lo deja como vigente; el PDF anterior se borra. Lo puede hacer quien aprueba el programa.
 */
export async function publicarProgramaEnDocumentos(programaId: string, pdf: Blob) {
  const { documento_id, empresa_id } = await rpc<{ documento_id: string; empresa_id: string }>('doc_preparar_programa', { p_programa: programaId })
  if (pdf.size > MAXIMO_BYTES) throw new Error('El PDF del programa pesa más de 20 MB.')
  const ruta = `${empresa_id}/${documento_id}/${azar8()}.pdf`
  const { error } = await db().storage.from('documentos').upload(ruta, pdf, { contentType: 'application/pdf', upsert: false })
  if (error) throw new Error(mensaje(error) || 'No se pudo subir el PDF.')
  try {
    const r = await rpc<{ anterior: string | null }>('doc_publicar_programa', { p_programa: programaId, p_ruta: ruta })
    if (r.anterior) await db().storage.from('documentos').remove([r.anterior])
  } catch (e) {
    await db().storage.from('documentos').remove([ruta])
    throw e
  }
}

/** Dirección que abre el QR general: la lista pública de la empresa, sin cuenta. */
export const direccionQr = (token: string) => `${window.location.origin}${window.location.pathname}#/qr/${token}`

// ───── Página pública del QR (sin cuenta) ─────
export type DocPublico = { id: string; codigo: string; nombre: string; version: string; aprobado_el: string; vence_el: string | null; clase: string }

async function pedirPublico(cuerpo: Record<string, unknown>) {
  const { data, error } = await db().functions.invoke('documentos-publicos', { body: cuerpo })
  if (error) {
    const r = await (error as { context?: Response }).context?.json?.().catch(() => null)
    throw new Error(r?.error ?? 'No se pudo abrir. Revisa tu señal e intenta de nuevo.')
  }
  return data
}
export const listaPublica = (token: string) => pedirPublico({ token }) as Promise<{ empresa: string; documentos: DocPublico[] }>
export async function pdfPublico(token: string, id: string): Promise<ArrayBuffer> {
  const datos = await pedirPublico({ token, id })
  if (datos instanceof Blob) return datos.arrayBuffer()
  throw new Error('No se pudo abrir el documento.')
}

// ───── Fechas ─────
export const fechaPeru = (iso: string) => iso.split('-').reverse().join('/')
export function hoyLima(): string {
  return new Date(Date.now() - 5 * 3600_000).toISOString().slice(0, 10)
}
/** Estado del vencimiento: sin vencimiento, vigente, por vencer (30 días o menos) o vencido. */
export function estadoVencimiento(vence: string | null): 'no_aplica' | 'vigente' | 'por_vencer' | 'vencido' {
  if (!vence) return 'no_aplica'
  const hoy = hoyLima()
  if (vence < hoy) return 'vencido'
  const en30 = new Date(Date.parse(`${hoy}T00:00:00Z`) + 30 * 86400_000).toISOString().slice(0, 10)
  return vence <= en30 ? 'por_vencer' : 'vigente'
}
