// Prueba: el programa anual publicado en Documentos (pedido del dueño, 02/12/2026). Solo cuentas FICTICIAS de crc-dev (empresa A).
// Usa un PDF de prueba (el PDF de verdad se arma en el navegador). Comprueba quién publica, que queda un solo documento en la clase
// «Programas», público, que al republicar se reemplaza el PDF y el anterior se borra, y que un borrador no se publica.
// Al final elimina el documento de prueba. Uso: node pruebas/documento-programa.mjs
import { randomUUID } from 'node:crypto'
import { jsPDF } from 'jspdf'
import { comprobar, ingresarComo, resumen } from './comun.mjs'

const s = {}
for (const n of ['ADMIN_A', 'GESTOR_A', 'USUARIO_A2', 'ADMIN_B']) {
  const { c, error } = await ingresarComo(n)
  if (error) throw new Error(`${n} no pudo ingresar: ${error.message}`)
  s[n] = c
}
const A = (await s.ADMIN_A.rpc('mi_perfil')).data.vinculo.empresa_id
const NO_AUTORIZADO = (r) => r.error?.code === '42501' || /No autorizado/i.test(r.error?.message ?? '')
const pdf = (t) => { const d = new jsPDF(); d.text(t, 20, 20); return new Blob([d.output('arraybuffer')], { type: 'application/pdf' }) }
const azar8 = () => randomUUID().replace(/-/g, '').slice(0, 8)
const existe = async (ruta) => ((await s.ADMIN_A.storage.from('documentos').list(ruta.split('/').slice(0, 2).join('/'))).data ?? []).some((o) => ruta.endsWith(`/${o.name}`))

const programas = (await s.ADMIN_A.from('passt_programas').select('id, estado, anio, sede_id').eq('empresa_id', A).eq('vigente', true)).data ?? []
const aprobado = programas.find((p) => p.estado === 'aprobado' && !p.sede_id) ?? programas.find((p) => p.estado === 'aprobado')
const borrador = programas.find((p) => p.estado === 'borrador')
if (!aprobado) throw new Error('La empresa A no tiene un programa aprobado')

console.log('\n── 1. Quién publica')
comprobar('El gestor (no aprueba) no puede publicar', NO_AUTORIZADO(await s.GESTOR_A.rpc('doc_preparar_programa', { p_programa: aprobado.id })))
comprobar('Un usuario no puede publicar', NO_AUTORIZADO(await s.USUARIO_A2.rpc('doc_preparar_programa', { p_programa: aprobado.id })))
comprobar('Otra empresa no puede publicar', NO_AUTORIZADO(await s.ADMIN_B.rpc('doc_preparar_programa', { p_programa: aprobado.id })))
if (borrador) comprobar('Un programa en borrador no se publica', Boolean((await s.ADMIN_A.rpc('doc_preparar_programa', { p_programa: borrador.id })).error))
const prep = await s.ADMIN_A.rpc('doc_preparar_programa', { p_programa: aprobado.id })
comprobar('Quien aprueba prepara el documento', !prep.error && prep.data?.documento_id, prep.error?.message)
const prep2 = await s.ADMIN_A.rpc('doc_preparar_programa', { p_programa: aprobado.id })
comprobar('Siempre es el mismo documento', prep2.data?.documento_id === prep.data?.documento_id)
const DOC = prep.data.documento_id

console.log('\n── 2. Publicar')
const r1 = `${A}/${DOC}/${azar8()}.pdf`
comprobar('Otra empresa no sube a esa carpeta', Boolean((await s.ADMIN_B.storage.from('documentos').upload(`${A}/${DOC}/${azar8()}.pdf`, pdf('x'), { contentType: 'application/pdf' })).error))
comprobar('Quien aprueba sube el PDF', !(await s.ADMIN_A.storage.from('documentos').upload(r1, pdf('Programa v1'), { contentType: 'application/pdf' })).error)
comprobar('No se publica un PDF de otra carpeta', Boolean((await s.ADMIN_A.rpc('doc_publicar_programa', { p_programa: aprobado.id, p_ruta: `${A}/${randomUUID()}/${azar8()}.pdf` })).error))
const pub1 = await s.ADMIN_A.rpc('doc_publicar_programa', { p_programa: aprobado.id, p_ruta: r1 })
comprobar('Se publica', !pub1.error, pub1.error?.message)
const doc = (await s.ADMIN_A.from('documentos').select('nombre, publico, archivo_ruta, doc_clases(nombre)').eq('id', DOC).single()).data
comprobar('Queda en la clase «Programas»', doc?.doc_clases?.nombre === 'Programas')
comprobar('Con el nombre del programa y su año', doc?.nombre?.startsWith(`Programa anual de SST ${aprobado.anio}`), doc?.nombre)
comprobar('Queda público (se ve con el QR)', doc?.publico === true)
comprobar('El gestor lo ve en Documentos', ((await s.GESTOR_A.from('documentos').select('id').eq('id', DOC)).data ?? []).length === 1)

console.log('\n── 3. Republicar (reemplaza el PDF)')
const r2 = `${A}/${DOC}/${azar8()}.pdf`
await s.ADMIN_A.storage.from('documentos').upload(r2, pdf('Programa v2'), { contentType: 'application/pdf' })
const pub2 = await s.ADMIN_A.rpc('doc_publicar_programa', { p_programa: aprobado.id, p_ruta: r2 })
comprobar('Se republica y devuelve el PDF anterior', !pub2.error && pub2.data?.anterior === r1, pub2.error?.message)
await s.ADMIN_A.storage.from('documentos').remove([pub2.data?.anterior])
comprobar('El PDF anterior se borró', !(await existe(r1)) && (await existe(r2)))
const cuantos = ((await s.ADMIN_A.from('documentos').select('id, doc_clases!inner(nombre)').eq('empresa_id', A).eq('doc_clases.nombre', 'Programas').ilike('nombre', 'Programa anual de SST%')).data ?? []).length
comprobar('Sigue habiendo un solo documento del programa', cuantos === 1, String(cuantos))

console.log('\n── 4. Limpieza')
const el = await s.ADMIN_A.rpc('doc_eliminar', { p_id: DOC })
if (el.data) await s.ADMIN_A.storage.from('documentos').remove([el.data])
comprobar('Se elimina el documento de prueba', !el.error && !(await existe(r2)), el.error?.message)

resumen()
