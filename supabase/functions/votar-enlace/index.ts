// Voto por enlace de la elección del Comité / Supervisor de SST (pedido del dueño, 17/12/2026). Se abre SIN cuenta.
//  · { token }                          → empresa, candidatos (con foto) y cuántos se pueden marcar.
//  · { token, documento }               → si ese documento puede votar (solo devuelve el primer nombre, para confirmar).
//  · { token, documento, opciones, votar: true } → registra el voto (opciones vacías = voto nulo).
// Toda la regla vive en la base de datos (public.csst_enlace): un voto por documento del padrón, voto secreto (no se guarda la papeleta),
// la alta dirección y el personal de confianza no votan, y un freno si se prueban muchos documentos que no están en el padrón.
import { clienteAdmin, leerJson, responder } from '../_compartido/http.ts'

const TOKEN = /^[0-9a-f]{64}$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const admin = clienteAdmin()

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return responder(req, 204, null)
  if (req.method !== 'POST') return responder(req, 405, { error: 'Método no permitido' })
  const d = await leerJson(req, 3000)
  const token = typeof d?.token === 'string' ? d.token : ''
  if (!TOKEN.test(token)) return responder(req, 200, { estado: 'cerrado' })

  const documento = typeof d?.documento === 'string' ? d.documento.slice(0, 20) : ''
  const votar = d?.votar === true
  const opciones = Array.isArray(d?.opciones) ? d.opciones.filter((x): x is string => typeof x === 'string' && UUID.test(x)).slice(0, 12) : []
  if (votar && Array.isArray(d?.opciones) && opciones.length !== d.opciones.length) return responder(req, 400, { error: 'Voto no válido.' })

  const { data, error } = await admin.rpc('csst_enlace', { p_token: token, p_documento: documento, p_opciones: opciones, p_votar: votar })
  if (error) {
    // Errores de la regla (ya votó, más marcas de las permitidas…) se muestran tal cual; lo demás, genérico.
    const regla = error.code === '22023' || error.code === '23505' || error.code === '42501'
    return responder(req, regla ? 400 : 500, { error: regla ? error.message : 'No se pudo registrar. Intenta de nuevo.' })
  }

  // Primera carga: fotos y logo con enlaces temporales (el almacén es privado).
  if (data?.estado === 'abierto') {
    const candidatos = data.candidatos as { foto: string | null }[]
    for (const c of candidatos) {
      if (!c.foto) continue
      const f = await admin.storage.from('csst').createSignedUrl(c.foto, 3600)
      c.foto = f.data?.signedUrl ?? null
    }
    const { data: emp } = await admin.from('empresas').select('logo_positivo').eq('id', data.empresa_id).maybeSingle()
    let logo: string | null = null
    if (emp?.logo_positivo) logo = (await admin.storage.from('logos').createSignedUrl(emp.logo_positivo, 3600)).data?.signedUrl ?? null
    delete data.empresa_id
    return responder(req, 200, { ...data, logo })
  }
  return responder(req, 200, data)
})
