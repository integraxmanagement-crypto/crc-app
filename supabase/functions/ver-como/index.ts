// «Ver como» (pedido del dueño, 20/12/2026). SOLO el dueño de la plataforma. Abre una sesión de SOLO LECTURA como otra persona
// para recorrer la app tal como ella la ve. { persona_id } → { access_token, refresh_token, apellidos_nombres }.
// Cómo es de solo lectura: antes de entregar la sesión se anota su identificador en ver_como_sesiones; desde ese momento la base de
// datos rechaza toda escritura de esa sesión (tablas y archivos) y las funciones del servidor la rechazan (quienLlama).
// No se pide ni se cambia la contraseña de la persona. Cada uso queda anotado (quién, como quién, cuándo).
import { MENSAJE_MANTENIMIENTO, candadoListo } from '../_compartido/candado.ts'
import { clienteAdmin, clienteIngreso, correoInterno, idDeSesion, leerJson, quienLlama, responder, topeDePedidos } from '../_compartido/http.ts'

const admin = clienteAdmin()
const NO = { error: 'No autorizado' }

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return responder(req, 204, null)
  if (req.method !== 'POST') return responder(req, 405, { error: 'Método no permitido' })
  if (!candadoListo) return responder(req, 503, { error: MENSAJE_MANTENIMIENTO })

  const llamada = await quienLlama(req)
  if (!llamada) return responder(req, 401, { error: 'Inicia sesión para continuar' })
  const { data: dueno } = await admin.from('duenos_plataforma').select('persona_id').eq('persona_id', llamada.usuario.id).maybeSingle()
  if (!dueno) return responder(req, 403, NO)
  const tope = await topeDePedidos(req, llamada.usuario.id, 'ver-como')
  if (tope) return tope

  const d = await leerJson(req)
  const personaId = typeof d?.persona_id === 'string' && /^[0-9a-f-]{36}$/i.test(d.persona_id) ? d.persona_id : null
  if (!personaId) return responder(req, 400, { error: 'Datos no válidos' })

  // Solo cuentas habilitadas de empresas activas, y nunca otro dueño de la plataforma.
  const { data: otroDueno } = await admin.from('duenos_plataforma').select('persona_id').eq('persona_id', personaId).maybeSingle()
  if (otroDueno) return responder(req, 403, NO)
  const { data: vinculos } = await admin.from('vinculos').select('empresa_id, empresas!inner(estado)')
    .eq('persona_id', personaId).eq('estado', 'activo').eq('empresas.estado', 'activa').limit(1)
  if (!vinculos?.length) return responder(req, 403, NO)
  const { data: persona } = await admin.from('personas').select('tipo_documento, numero_documento, apellidos_nombres').eq('id', personaId).maybeSingle()
  if (!persona) return responder(req, 403, NO)

  // Sesión sin tocar la contraseña: se genera un enlace de un solo uso para su cuenta interna y se canjea aquí mismo.
  const enlace = await admin.auth.admin.generateLink({ type: 'magiclink', email: correoInterno(persona.tipo_documento, persona.numero_documento) })
  const hash = enlace.data?.properties?.hashed_token
  if (enlace.error || !hash) return responder(req, 500, { error: 'No se pudo abrir la vista. Intenta de nuevo.' })
  const canje = await clienteIngreso(null).auth.verifyOtp({ token_hash: hash, type: 'magiclink' })
  const sesion = canje.data?.session
  const sesionId = sesion ? idDeSesion(sesion.access_token) : null
  if (canje.error || !sesion || !sesionId) return responder(req, 500, { error: 'No se pudo abrir la vista. Intenta de nuevo.' })

  // Se anota ANTES de entregar la sesión: si no se pudiera anotar, la sesión se cierra y no se entrega.
  const anotada = await admin.from('ver_como_sesiones').insert({ session_id: sesionId, dueno_id: llamada.usuario.id, persona_id: personaId })
  if (anotada.error) {
    await admin.auth.admin.signOut(sesion.access_token, 'local').catch(() => null)
    return responder(req, 500, { error: 'No se pudo abrir la vista. Intenta de nuevo.' })
  }
  return responder(req, 200, {
    access_token: sesion.access_token, refresh_token: sesion.refresh_token, apellidos_nombres: persona.apellidos_nombres,
  })
})
