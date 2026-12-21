// Reclamos y consultas (21/12/2026): cualquier persona con cuenta escribe al dueño de la plataforma; ve solo lo suyo y su respuesta.
// El dueño ve todos y responde. Se lee con las reglas de la base de datos; se escribe solo con sus funciones. No es el libro de reclamaciones oficial.
import { db, mensaje, rpc } from '../empresas/datos'

export type TipoReclamo = 'reclamo' | 'consulta' | 'datos'
export type EstadoReclamo = 'recibido' | 'en_atencion' | 'respondido'
export const TIPOS: Record<TipoReclamo, string> = { reclamo: 'Reclamo o queja', consulta: 'Consulta', datos: 'Mis datos personales (ver, corregir o eliminar)' }
export const ESTADOS: Record<EstadoReclamo, string> = { recibido: 'Recibido', en_atencion: 'En atención', respondido: 'Respondido' }

export type Reclamo = {
  id: string
  numero: string
  persona_id: string
  empresa_id: string | null
  nombre: string
  documento_tipo: string | null
  documento_numero: string | null
  tipo: TipoReclamo
  detalle: string
  pedido: string | null
  estado: EstadoReclamo
  creada_en: string
  limite_en: string
  respondida_en: string | null
}
export type RespuestaReclamo = { id: string; reclamo_id: string; texto: string; creada_en: string }

export const enviarReclamo = (tipo: TipoReclamo, nombre: string, detalle: string, pedido: string) =>
  rpc<string>('enviar_reclamo', { p_tipo: tipo, p_nombre: nombre, p_detalle: detalle, p_pedido: pedido })
export const responderReclamo = (id: string, texto: string, estado: 'en_atencion' | 'respondido') =>
  rpc<void>('responder_reclamo', { p_reclamo: id, p_texto: texto, p_estado: estado })

export async function listarReclamos(): Promise<{ reclamos: Reclamo[]; respuestas: RespuestaReclamo[]; empresas: Map<string, string> }> {
  const [a, b] = await Promise.all([
    db().from('reclamos').select('*').order('creada_en', { ascending: false }).limit(300),
    db().from('reclamos_respuestas').select('id, reclamo_id, texto, creada_en').order('creada_en', { ascending: true }).limit(2000),
  ])
  if (a.error) throw new Error(mensaje(a.error))
  if (b.error) throw new Error(mensaje(b.error))
  const reclamos = (a.data ?? []) as Reclamo[]
  const ids = [...new Set(reclamos.map((x) => x.empresa_id).filter((x): x is string => !!x))]
  const empresas = new Map<string, string>()
  if (ids.length) {
    const { data } = await db().from('empresas').select('id, razon_social').in('id', ids)
    for (const e of data ?? []) empresas.set(e.id as string, e.razon_social as string)
  }
  return { reclamos, respuestas: (b.data ?? []) as RespuestaReclamo[], empresas }
}
