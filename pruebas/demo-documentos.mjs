// Deja en crc-dev dos documentos FICTICIOS de muestra (uno público y uno privado) para ver Documentos en pantalla.
// Imprime el código del QR. Para borrarlos: node pruebas/demo-documentos.mjs --borrar
import { randomUUID } from 'node:crypto'
import { jsPDF } from 'jspdf'
import { ingresarComo } from './comun.mjs'

const { c } = await ingresarComo('ADMIN_A')
const A = (await c.rpc('mi_perfil')).data.vinculo.empresa_id
const MUESTRA = /^DEMO-DOC-/
const actuales = (await c.from('documentos').select('id, codigo')).data ?? []
for (const d of actuales.filter((x) => MUESTRA.test(x.codigo))) {
  const r = await c.rpc('doc_eliminar', { p_id: d.id })
  if (r.data) await c.storage.from('documentos').remove([r.data])
}
const clases = (await c.from('doc_clases').select('id, nombre')).data ?? []
for (const k of clases.filter((x) => /\(muestra\)$/.test(x.nombre))) await c.rpc('doc_borrar_clase', { p_id: k.id })
if (process.argv.includes('--borrar')) process.exit(console.log('Muestra borrada'))

const clase = (await c.rpc('doc_guardar_clase', { p_id: null, p_nombre: 'Procedimiento (muestra)' })).data
const claseM = (await c.rpc('doc_guardar_clase', { p_id: null, p_nombre: 'Manual (muestra)' })).data
async function crear(codigo, nombre, claseId, publico, paginas, vence) {
  const d = new jsPDF()
  for (let i = 1; i <= paginas; i++) {
    if (i > 1) d.addPage()
    d.setFontSize(18); d.text(nombre, 20, 25)
    d.setFontSize(11); d.text(`${codigo} - Documento FICTICIO de prueba - pagina ${i} de ${paginas}`, 20, 35)
    for (let l = 0; l < 20; l++) d.text(`${l + 1}. Paso de ejemplo del procedimiento, solo para ver la pantalla.`, 20, 50 + l * 10)
  }
  const id = randomUUID()
  const ruta = `${A}/${id}/${randomUUID().slice(0, 8)}.pdf`
  const up = await c.storage.from('documentos').upload(ruta, new Blob([d.output('arraybuffer')], { type: 'application/pdf' }), { contentType: 'application/pdf' })
  if (up.error) throw up.error
  const g = await c.rpc('doc_guardar', { p_datos: { id, clase_id: claseId, codigo, nombre, version: '2', aprobado_el: '2026-10-15', vence_el: vence, publico, archivo_ruta: ruta } })
  if (g.error) throw g.error
}
await crear('DEMO-DOC-001', 'Trabajos en altura (ficticio)', clase, true, 3, '2026-12-20')
await crear('DEMO-DOC-002', 'Manual del sistema de gestión (ficticio)', claseM, false, 1, null)
console.log('QR', (await c.rpc('doc_qr_token')).data)
