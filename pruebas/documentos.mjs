// Prueba de Documentos (01/12/2026). Solo cuentas y datos FICTICIOS de crc-dev.
// Comprueba: quién ve (administradores y gestores; no usuarios ni usuarios gestores; nunca otra empresa), quién edita
// (administrador general y los gestores con el permiso del engranaje), que el almacén solo acepta y entrega lo que corresponde,
// que una versión nueva borra la anterior, y la página pública del QR: solo documentos públicos, sin cuenta, y nada privado.
// Cada corrida crea documentos ficticios con un sufijo y los elimina al final. No cambia contraseñas.
// Uso: node pruebas/documentos.mjs
import { randomInt, randomUUID } from 'node:crypto'
import { jsPDF } from 'jspdf'
import { cliente, comprobar, ingresarComo, resumen } from './comun.mjs'

const SUF = String(randomInt(10000, 99999))
const NO_AUTORIZADO = (r) => r.error?.code === '42501' || /No autorizado|permission denied|row-level security|Unauthorized/i.test(r.error?.message ?? '')

const s = {}
for (const n of ['ADMIN_A', 'GESTOR_A', 'USUARIO_A2', 'ADMIN_B', 'ADMSEDE_C1', 'USUGES_C1']) {
  const { c, error } = await ingresarComo(n)
  if (error) throw new Error(`${n} no pudo ingresar: ${error.message}`)
  s[n] = c
}
const ID = {}
for (const n of Object.keys(s)) ID[n] = (await s[n].auth.getUser()).data.user.id
const A = (await s.ADMIN_A.rpc('mi_perfil')).data.vinculo.empresa_id
const anonimo = cliente()

const pdf = (texto) => {
  const d = new jsPDF()
  d.text(texto, 20, 20)
  return new Blob([d.output('arraybuffer')], { type: 'application/pdf' })
}
const azar8 = () => randomUUID().replace(/-/g, '').slice(0, 8)
async function subir(c, docId, archivo = pdf('Documento ficticio')) {
  const ruta = `${A}/${docId}/${azar8()}.pdf`
  const { error } = await c.storage.from('documentos').upload(ruta, archivo, { contentType: 'application/pdf' })
  return { ruta, error }
}
const datos = (id, clase, extra = {}) => ({ id, clase_id: clase, codigo: `PRB-${SUF}-${id.slice(0, 4)}`, nombre: `Procedimiento ficticio ${SUF}`, version: '1', aprobado_el: '2026-11-01', vence_el: null, publico: false, ...extra })
// ¿Está el archivo en el almacén? Se mira la carpeta (una descarga recién borrada puede salir de la caché un rato).
const existe = async (ruta) => ((await s.ADMIN_A.storage.from('documentos').list(ruta.split('/').slice(0, 2).join('/'))).data ?? []).some((o) => ruta.endsWith(`/${o.name}`))
async function publica(cuerpo) {
  const { data, error } = await anonimo.functions.invoke('documentos-publicos', { body: cuerpo })
  if (!error) return { estado: 200, datos: data }
  return { estado: error.context?.status ?? 0, datos: await error.context?.json?.().catch(() => null) }
}

console.log('\n── 1. Quién ve y quién edita')
const acc = async (n) => (await s[n].rpc('doc_mi_acceso')).data
const aA = await acc('ADMIN_A')
comprobar('El administrador general ve y edita', aA?.veo && aA?.edito && aA?.general)
await s.ADMIN_A.rpc('doc_dar_edicion', { p_persona: ID.GESTOR_A, p_puede: false })
const aG = await acc('GESTOR_A')
comprobar('El gestor ve pero no edita sin el engranaje', aG?.veo && !aG?.edito)
const aS = await acc('ADMSEDE_C1')
comprobar('El administrador de sede ve pero no edita', aS?.veo && !aS?.edito && !aS?.general)
const aU = await acc('USUARIO_A2')
comprobar('El usuario no ve Documentos', aU && !aU.veo)
const aUG = await acc('USUGES_C1')
comprobar('El usuario gestor no ve Documentos', aUG && !aUG.veo)

console.log('\n── 2. Clases')
const clase = await s.ADMIN_A.rpc('doc_guardar_clase', { p_id: null, p_nombre: `Procedimiento ${SUF}` })
comprobar('El administrador crea una clase', !clase.error && clase.data, clase.error?.message)
const repetida = await s.ADMIN_A.rpc('doc_guardar_clase', { p_id: null, p_nombre: `procedimiento ${SUF}` })
comprobar('No se repite una clase (sin importar mayúsculas)', Boolean(repetida.error))
comprobar('El gestor sin permiso no crea clases', NO_AUTORIZADO(await s.GESTOR_A.rpc('doc_guardar_clase', { p_id: null, p_nombre: `Instructivo ${SUF}` })))
const C = clase.data

console.log('\n── 3. Subir y guardar')
const d1 = randomUUID()
const sinPermiso = await subir(s.GESTOR_A, d1)
comprobar('El gestor sin permiso no puede subir un PDF', Boolean(sinPermiso.error))
const deOtra = await subir(s.ADMIN_B, d1)
comprobar('Otra empresa no puede subir en la carpeta de esta', Boolean(deOtra.error))
const noPdf = await s.ADMIN_A.storage.from('documentos').upload(`${A}/${d1}/${azar8()}.pdf`, new Blob(['hola'], { type: 'text/plain' }), { contentType: 'text/plain' })
comprobar('El almacén rechaza lo que no es PDF', Boolean(noPdf.error))
const sinArchivo = await s.ADMIN_A.rpc('doc_guardar', { p_datos: datos(d1, C) })
comprobar('No se guarda un documento sin PDF', Boolean(sinArchivo.error))
const v1 = await subir(s.ADMIN_A, d1)
comprobar('El administrador sube el PDF', !v1.error, v1.error?.message)
const g1 = await s.ADMIN_A.rpc('doc_guardar', { p_datos: { ...datos(d1, C), archivo_ruta: v1.ruta } })
comprobar('El administrador guarda el documento', !g1.error, g1.error?.message)
const ajena = await s.ADMIN_A.rpc('doc_guardar', { p_datos: { ...datos(randomUUID(), C, { codigo: `X-${SUF}` }), archivo_ruta: v1.ruta } })
comprobar('No se puede usar el PDF de otro documento', Boolean(ajena.error))
const futuro = await s.ADMIN_A.rpc('doc_guardar', { p_datos: { ...datos(d1, C), aprobado_el: '2099-01-01' } })
comprobar('La fecha de aprobación no puede ser futura', Boolean(futuro.error))
const venceAntes = await s.ADMIN_A.rpc('doc_guardar', { p_datos: { ...datos(d1, C), vence_el: '2026-01-01' } })
comprobar('El vencimiento no puede ser antes de la aprobación', Boolean(venceAntes.error))
const conVence = await s.ADMIN_A.rpc('doc_guardar', { p_datos: { ...datos(d1, C), vence_el: '2027-11-01' } })
comprobar('Se pone un vencimiento', !conVence.error, conVence.error?.message)

console.log('\n── 4. Ver y descargar')
const lista = async (n) => (await s[n].from('documentos').select('id, archivo_ruta, vence_el').eq('id', d1)).data ?? []
comprobar('El gestor lo ve en la lista', (await lista('GESTOR_A')).length === 1)
comprobar('El usuario no lo ve', (await lista('USUARIO_A2')).length === 0)
comprobar('Otra empresa no lo ve', (await lista('ADMIN_B')).length === 0)
comprobar('Quedó con el vencimiento', (await lista('ADMIN_A'))[0]?.vence_el === '2027-11-01')
const baja = await s.GESTOR_A.storage.from('documentos').download(v1.ruta)
comprobar('El gestor descarga el PDF', !baja.error && baja.data?.size > 100)
comprobar('El usuario no puede descargarlo', Boolean((await s.USUARIO_A2.storage.from('documentos').download(v1.ruta)).error))
comprobar('Otra empresa no puede descargarlo', Boolean((await s.ADMIN_B.storage.from('documentos').download(v1.ruta)).error))
comprobar('Sin cuenta no se puede descargar del almacén', Boolean((await anonimo.storage.from('documentos').download(v1.ruta)).error))
await s.ADMIN_A.storage.from('documentos').remove([v1.ruta])
comprobar('El PDF vigente no se puede borrar del almacén', await existe(v1.ruta))

console.log('\n── 5. El engranaje')
comprobar('El gestor no puede darse permiso', NO_AUTORIZADO(await s.GESTOR_A.rpc('doc_dar_edicion', { p_persona: ID.GESTOR_A, p_puede: true })))
comprobar('No se da permiso a un usuario', Boolean((await s.ADMIN_A.rpc('doc_dar_edicion', { p_persona: ID.USUARIO_A2, p_puede: true })).error))
comprobar('No se da permiso a alguien de otra empresa', Boolean((await s.ADMIN_A.rpc('doc_dar_edicion', { p_persona: ID.ADMIN_B, p_puede: true })).error))
const dar = await s.ADMIN_A.rpc('doc_dar_edicion', { p_persona: ID.GESTOR_A, p_puede: true })
comprobar('El administrador da permiso al gestor', !dar.error, dar.error?.message)
const gest = (await s.ADMIN_A.rpc('doc_gestores')).data ?? []
comprobar('El engranaje lo muestra marcado', gest.some((g) => g.persona_id === ID.GESTOR_A && g.puede_editar))
comprobar('Solo el administrador general ve el engranaje', NO_AUTORIZADO(await s.ADMSEDE_C1.rpc('doc_gestores')))
comprobar('Ahora el gestor edita', (await acc('GESTOR_A'))?.edito)

console.log('\n── 6. Versión nueva (la anterior se borra)')
const v2 = await subir(s.GESTOR_A, d1, pdf('Version 2'))
comprobar('El gestor con permiso sube la versión nueva', !v2.error, v2.error?.message)
const g2 = await s.GESTOR_A.rpc('doc_guardar', { p_datos: { ...datos(d1, C, { version: '2', aprobado_el: '2026-11-20', vence_el: '2027-11-20' }), archivo_ruta: v2.ruta } })
comprobar('…y queda como vigente', !g2.error && g2.data?.anterior === v1.ruta, g2.error?.message)
await s.GESTOR_A.storage.from('documentos').remove([g2.data?.anterior])
comprobar('La versión anterior se borró del almacén', !(await existe(v1.ruta)) && (await existe(v2.ruta)))
comprobar('La versión 2 se descarga', !(await s.ADMIN_A.storage.from('documentos').download(v2.ruta)).error)

console.log('\n── 7. QR público (sin cuenta)')
const token = (await s.GESTOR_A.rpc('doc_qr_token')).data
comprobar('Hay un código QR para la empresa', /^[0-9a-f]{64}$/.test(token ?? ''))
comprobar('El mismo código cada vez', (await s.ADMIN_A.rpc('doc_qr_token')).data === token)
comprobar('El usuario no obtiene el código', NO_AUTORIZADO(await s.USUARIO_A2.rpc('doc_qr_token')))
comprobar('La app no llama a la lista del servidor directamente', NO_AUTORIZADO(await s.ADMIN_A.rpc('doc_publicos', { p_token: token })))
let r = await publica({ token })
comprobar('Sin cuenta: la lista abre', r.estado === 200 && Array.isArray(r.datos?.documentos), String(r.estado))
comprobar('…y no muestra el documento privado', !r.datos?.documentos?.some((x) => x.id === d1))
comprobar('…ni rutas de archivos', !JSON.stringify(r.datos).includes('.pdf'))
r = await publica({ token, id: d1 })
comprobar('Sin cuenta no se abre un documento privado', r.estado === 404)
await s.GESTOR_A.rpc('doc_guardar', { p_datos: { ...datos(d1, C, { version: '2', aprobado_el: '2026-11-20', vence_el: '2027-11-20', publico: true }) } })
r = await publica({ token })
comprobar('Al hacerlo público aparece en la lista', r.datos?.documentos?.some((x) => x.id === d1 && x.version === '2'))
const { data: bytes, error: errPdf } = await anonimo.functions.invoke('documentos-publicos', { body: { token, id: d1 } })
comprobar('Sin cuenta se abre para verlo', !errPdf && bytes instanceof Blob && bytes.size > 100)
comprobar('Un código inventado no abre nada', (await publica({ token: 'f'.repeat(64) })).estado === 404)
comprobar('Un código mal formado no abre nada', (await publica({ token: 'abc' })).estado === 404)
comprobar('Con el código de esta empresa no se abre un documento de otra', (await publica({ token, id: randomUUID() })).estado === 404)

console.log('\n── 8. Eliminar')
comprobar('El usuario no elimina', NO_AUTORIZADO(await s.USUARIO_A2.rpc('doc_eliminar', { p_id: d1 })))
comprobar('Otra empresa no elimina', Boolean((await s.ADMIN_B.rpc('doc_eliminar', { p_id: d1 })).error))
await s.ADMIN_A.rpc('doc_dar_edicion', { p_persona: ID.GESTOR_A, p_puede: false })
comprobar('Al quitarle el permiso, el gestor ya no elimina', NO_AUTORIZADO(await s.GESTOR_A.rpc('doc_eliminar', { p_id: d1 })))
comprobar('No se quita una clase con documentos', Boolean((await s.ADMIN_A.rpc('doc_borrar_clase', { p_id: C })).error))
const el = await s.ADMIN_A.rpc('doc_eliminar', { p_id: d1 })
comprobar('El administrador elimina el documento', el.data === v2.ruta, el.error?.message)
await s.ADMIN_A.storage.from('documentos').remove([el.data])
comprobar('…y su PDF se borra del almacén', !(await existe(v2.ruta)))
comprobar('…y ya no está en el QR', !(await publica({ token })).datos?.documentos?.some((x) => x.id === d1))
const bc = await s.ADMIN_A.rpc('doc_borrar_clase', { p_id: C })
comprobar('Sin documentos, la clase se quita', !bc.error, bc.error?.message)

console.log('\n── 9. Nadie escribe directo en las tablas')
comprobar('No se inserta directo en documentos', Boolean((await s.ADMIN_A.from('documentos').insert({ id: randomUUID(), empresa_id: A })).error))
comprobar('No se lee la tabla del QR directo', ((await s.ADMIN_A.from('doc_qr').select('token')).data ?? []).length === 0)

resumen()
