// Prueba: documentos compartidos con grupos (pedido del dueño, 03/12/2026). Solo cuentas y datos FICTICIOS de crc-dev (empresa A).
// Un documento privado se comparte con un rol adicional y luego con un tipo de cuenta; se comprueba quién lo ve y abre, y que público y
// compartido no van juntos. Al final elimina el documento, la clase y la etiqueta de prueba. Uso: node pruebas/documentos-compartidos.mjs
import { randomInt, randomUUID } from 'node:crypto'
import { jsPDF } from 'jspdf'
import { comprobar, ingresarComo, resumen } from './comun.mjs'

const SUF = String(randomInt(10000, 99999))
const s = {}
for (const n of ['ADMIN_A', 'GESTOR_A', 'USUARIO_A2', 'USUARIO_A3', 'ADMIN_B']) {
  const { c, error } = await ingresarComo(n)
  if (error) throw new Error(`${n} no pudo ingresar: ${error.message}`)
  s[n] = c
}
const ID = {}
for (const n of Object.keys(s)) ID[n] = (await s[n].auth.getUser()).data.user.id
const miVinculo = async (n) => (await s[n].from('vinculos').select('id').eq('persona_id', ID[n]).eq('estado', 'activo').single()).data?.id
const A = (await s.ADMIN_A.rpc('mi_perfil')).data.vinculo.empresa_id
const pdf = () => { const d = new jsPDF(); d.text('Compartido (ficticio)', 20, 20); return new Blob([d.output('arraybuffer')], { type: 'application/pdf' }) }

await s.ADMIN_A.rpc('doc_dar_edicion', { p_persona: ID.GESTOR_A, p_puede: false })
const clase = (await s.ADMIN_A.rpc('doc_guardar_clase', { p_id: null, p_nombre: `Compartidos ${SUF}` })).data
const DOC = randomUUID()
const ruta = `${A}/${DOC}/${randomUUID().replace(/-/g, '').slice(0, 8)}.pdf`
await s.ADMIN_A.storage.from('documentos').upload(ruta, pdf(), { contentType: 'application/pdf' })
const datos = (extra = {}) => ({ id: DOC, clase_id: clase, codigo: `CMP-${SUF}`, nombre: `Plan de emergencia ficticio ${SUF}`, version: '1', aprobado_el: '2026-11-01', vence_el: null, publico: false, compartido_con: [], ...extra })
const guardar = (extra) => s.ADMIN_A.rpc('doc_guardar', { p_datos: datos(extra) })
const ve = async (n) => ((await s[n].from('documentos').select('id').eq('id', DOC)).data ?? []).length === 1
const abre = async (n) => !(await s[n].storage.from('documentos').download(ruta)).error

console.log('\n── 1. Privado')
const g0 = await s.ADMIN_A.rpc('doc_guardar', { p_datos: { ...datos(), archivo_ruta: ruta } })
comprobar('Se guarda privado', !g0.error, g0.error?.message)
comprobar('El usuario no lo ve', !(await ve('USUARIO_A2')) && !(await ve('USUARIO_A3')))
comprobar('…ni abre el PDF', !(await abre('USUARIO_A3')))

console.log('\n── 2. Compartido con un rol adicional (brigadistas)')
const vU3 = await miVinculo('USUARIO_A3')
await s.ADMIN_A.rpc('dar_etiqueta', { p_vinculo: vU3, p_etiqueta: 'brigadista', p_detalle: null })
let r = await guardar({ compartido_con: ['brigadista'] })
comprobar('Se comparte con brigadistas', !r.error, r.error?.message)
comprobar('El brigadista (usuario) lo ve', await ve('USUARIO_A3'))
comprobar('…y abre el PDF para verlo', await abre('USUARIO_A3'))
comprobar('Un usuario que no es brigadista no lo ve', !(await ve('USUARIO_A2')) && !(await abre('USUARIO_A2')))
comprobar('El usuario ve las clases de su empresa (para agrupar)', ((await s.USUARIO_A3.from('doc_clases').select('id').eq('id', clase)).data ?? []).length === 1)
comprobar('Otra empresa no lo ve', !(await ve('ADMIN_B')))

console.log('\n── 3. Compartido con un tipo de cuenta (usuarios)')
r = await guardar({ compartido_con: ['cuenta:usuario'] })
comprobar('Se comparte con los usuarios', !r.error, r.error?.message)
comprobar('Ahora el otro usuario lo ve', await ve('USUARIO_A2') && await abre('USUARIO_A2'))
comprobar('Un grupo inventado se rechaza', Boolean((await guardar({ compartido_con: ['jefes_del_mundo'] })).error))
comprobar('Un rol propio de otra empresa se rechaza', Boolean((await guardar({ compartido_con: [`r-${randomUUID()}`] })).error))

console.log('\n── 4. Público limpia los grupos')
r = await guardar({ publico: true, compartido_con: ['brigadista'] })
const fila = (await s.ADMIN_A.from('documentos').select('publico, compartido_con').eq('id', DOC).single()).data
comprobar('Al hacerlo público quedan sin grupos', !r.error && fila?.publico === true && fila.compartido_con.length === 0, r.error?.message)
comprobar('Público: todos los de la empresa lo ven', await ve('USUARIO_A2') && await ve('USUARIO_A3'))
r = await guardar({ publico: false, compartido_con: [] })
comprobar('De vuelta a privado, el usuario ya no lo ve', !r.error && !(await ve('USUARIO_A2')))

console.log('\n── 5. Limpieza')
await s.ADMIN_A.rpc('quitar_etiqueta', { p_vinculo: vU3, p_etiqueta: 'brigadista' })
const el = await s.ADMIN_A.rpc('doc_eliminar', { p_id: DOC })
if (el.data) await s.ADMIN_A.storage.from('documentos').remove([el.data])
const bc = await s.ADMIN_A.rpc('doc_borrar_clase', { p_id: clase })
comprobar('Se borra lo de prueba', !el.error && !bc.error, el.error?.message ?? bc.error?.message)

resumen()
