// Prueba: Excel de registro de las plantillas base (pedido del dueño, 03/12/2026). Solo cuentas y datos FICTICIOS de crc-dev.
// La empresa D copia el formato base de la caseta de ataque rápido (CAR): la copia debe traer el Excel de la base, la empresa debe
// poder abrir ese archivo y otra empresa (B) no. Al final desactiva la copia. Uso: node pruebas/excel-base.mjs
import { comprobar, ingresarComo, resumen } from './comun.mjs'

const s = {}
for (const n of ['ADMIN_C', 'ADMIN_B']) {
  const { c, error } = await ingresarComo(n)
  if (error) throw new Error(`${n} no pudo ingresar: ${error.message}`)
  s[n] = c
}
const D = (await s.ADMIN_C.rpc('mi_perfil')).data.vinculo.empresa_id
const base = (await s.ADMIN_C.from('plantillas').select('id, nombre').is('empresa_id', null).ilike('nombre', '%caseta de ataque%').single()).data
if (!base) throw new Error('No se encontró la plantilla base de la caseta de ataque rápido')

console.log('\n── 1. Copiar el formato base')
const copia = await s.ADMIN_C.rpc('copiar_plantilla', { p_empresa: D, p_origen: base.id })
comprobar('La empresa copia el formato base', !copia.error, copia.error?.message)
const ex = (await s.ADMIN_C.from('plantillas_excel').select('ruta, nombre_archivo, marcas').eq('plantilla_id', copia.data).maybeSingle()).data
comprobar('La copia trae el Excel de registro de la base', Boolean(ex?.ruta) && ex.marcas.length > 0, JSON.stringify(ex))

console.log('\n── 2. Quién abre el archivo')
// Se pide un enlace firmado (revisa el permiso cada vez); la descarga directa puede devolver una copia guardada.
const bajar = async (n) => !(await s[n].storage.from('formatos-excel').createSignedUrl(ex.ruta, 60)).error
comprobar('La empresa abre el Excel compartido para generar su registro', await bajar('ADMIN_C'))
comprobar('Otra empresa que no lo usa no lo abre', !(await bajar('ADMIN_B')))
comprobar('La empresa no ve la fila del Excel de la base', ((await s.ADMIN_C.from('plantillas_excel').select('plantilla_id').eq('plantilla_id', base.id)).data ?? []).length === 0)
comprobar('La empresa no puede cambiar el Excel de la base', Boolean((await s.ADMIN_C.rpc('registrar_excel', { p_plantilla: base.id, p_ruta: `00000000-0000-0000-0000-000000000000/${base.id}-1.xlsx`, p_nombre: 'x.xlsx', p_bytes: 1, p_marcas: ['x'] })).error))
comprobar('…ni quitarlo', Boolean((await s.ADMIN_C.rpc('quitar_excel', { p_plantilla: base.id })).error))

console.log('\n── 3. Limpieza')
const q = await s.ADMIN_C.rpc('quitar_excel', { p_plantilla: copia.data })
const v = await s.ADMIN_C.rpc('cambiar_vigencia_plantilla', { p_plantilla: copia.data, p_vigente: false })
comprobar('Se quita el Excel de la copia sin tocar el de la base y se desactiva la copia', !q.error && !v.error, q.error?.message ?? v.error?.message)
// Si la empresa tiene otra copia (aunque esté desactivada) con el mismo Excel, lo sigue abriendo; si no, ya no.
const otras = ((await s.ADMIN_C.from('plantillas_excel').select('plantilla_id').eq('ruta', ex.ruta)).data ?? []).length
comprobar(otras ? 'Con otra copia que usa ese Excel, lo sigue abriendo' : 'Sin otra copia que lo use, ya no abre el archivo', (await bajar('ADMIN_C')) === otras > 0)

resumen()
