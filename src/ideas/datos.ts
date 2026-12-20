// Ideas y comentarios (17/11/2026): cualquier persona con sesión envía una idea; solo el dueño de la plataforma las ve y las responde.
// Se lee con las reglas de la base de datos (solo el dueño ve filas); se escribe solo con sus funciones.
import { db, mensaje, rpc } from '../empresas/datos'

export type Idea = { id: string; persona_id: string; empresa_id: string | null; nombre: string; descripcion: string; creada_en: string }
export type RespuestaIdea = { id: string; idea_id: string; persona_id: string; texto: string; creada_en: string }

export const enviarIdea = (nombre: string, descripcion: string) => rpc<string>('enviar_idea', { p_nombre: nombre, p_descripcion: descripcion })
export const responderIdea = (idea: string, texto: string) => rpc<string>('responder_idea', { p_idea: idea, p_texto: texto })

export async function listarIdeas(): Promise<{ ideas: Idea[]; respuestas: RespuestaIdea[]; empresas: Map<string, string> }> {
  const [i, r] = await Promise.all([
    db().from('ideas').select('*').order('creada_en', { ascending: false }).limit(300),
    db().from('ideas_respuestas').select('*').order('creada_en', { ascending: true }).limit(2000),
  ])
  if (i.error) throw new Error(mensaje(i.error))
  if (r.error) throw new Error(mensaje(r.error))
  const ideas = (i.data ?? []) as Idea[]
  const ids = [...new Set(ideas.map((x) => x.empresa_id).filter((x): x is string => !!x))]
  const empresas = new Map<string, string>()
  if (ids.length) {
    const { data } = await db().from('empresas').select('id, razon_social').in('id', ids)
    for (const e of data ?? []) empresas.set(e.id as string, e.razon_social as string)
  }
  return { ideas, respuestas: (r.data ?? []) as RespuestaIdea[], empresas }
}
