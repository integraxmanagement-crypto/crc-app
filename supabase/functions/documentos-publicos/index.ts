// Documentos públicos del QR general de una empresa (pedido del dueño, 01/12/2026). Se abre SIN cuenta.
//  · { token }       → nombre de la empresa y lista de sus documentos públicos (sin rutas de archivos).
//  · { token, id }   → el PDF de ese documento, solo si es público y de la empresa del QR, para verlo en pantalla.
// El almacén es privado: el archivo solo sale por aquí. La página pública lo dibuja página por página y no ofrece descargarlo.
import { clienteAdmin, leerJson, responder } from '../_compartido/http.ts'

const TOKEN = /^[0-9a-f]{64}$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const admin = clienteAdmin()
const NO_EXISTE = 'Este código QR no es válido o ya no tiene documentos.'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return responder(req, 204, null)
  if (req.method !== 'POST') return responder(req, 405, { error: 'Método no permitido' })
  const d = await leerJson(req, 500)
  const token = typeof d?.token === 'string' ? d.token : ''
  if (!TOKEN.test(token)) return responder(req, 404, { error: NO_EXISTE })

  const { data: lista, error } = await admin.rpc('doc_publicos', { p_token: token })
  if (error) return responder(req, 500, { error: 'No se pudo leer la lista. Intenta de nuevo.' })
  if (!lista) return responder(req, 404, { error: NO_EXISTE })

  if (d?.id === undefined) return responder(req, 200, lista)

  // Un documento: debe estar en la lista pública de ESTE QR.
  const id = typeof d.id === 'string' && UUID.test(d.id) ? d.id : ''
  if (!id || !(lista.documentos as { id: string }[]).some((x) => x.id === id)) {
    return responder(req, 404, { error: 'Este documento ya no está publicado.' })
  }
  const { data: doc } = await admin.from('documentos').select('archivo_ruta').eq('id', id).eq('publico', true).maybeSingle()
  if (!doc) return responder(req, 404, { error: 'Este documento ya no está publicado.' })
  const { data: archivo, error: errArchivo } = await admin.storage.from('documentos').download(doc.archivo_ruta)
  if (errArchivo || !archivo) return responder(req, 500, { error: 'No se pudo abrir el documento. Intenta de nuevo.' })

  const base = responder(req, 200, {})
  const cabeceras = new Headers(base.headers)
  cabeceras.set('Content-Type', 'application/pdf')
  cabeceras.set('Content-Disposition', 'inline')
  cabeceras.set('Cache-Control', 'no-store')
  cabeceras.set('X-Content-Type-Options', 'nosniff')
  return new Response(archivo, { status: 200, headers: cabeceras })
})
