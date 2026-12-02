// Prueba: roles adicionales guardados por empresa (pedido del dueño, 02/12/2026). Solo cuentas FICTICIAS de crc-dev.
// Comprueba que un rol nuevo queda en la lista de la empresa, que se puede marcar a varias personas, que otra empresa no lo ve
// ni lo usa, y que «Otro» ya no existe. Al terminar quita las marcas; el rol de prueba («PRUEBA ROL …») se borra aparte con SQL.
// Uso: node pruebas/roles-adicionales.mjs
import { randomInt } from 'node:crypto'
import { comprobar, ingresarComo, resumen } from './comun.mjs'

const s = {}
for (const n of ['ADMIN_A', 'GESTOR_A', 'USUARIO_A2', 'ADMIN_B']) {
  const { c, error } = await ingresarComo(n)
  if (error) throw new Error(`${n} no pudo ingresar: ${error.message}`)
  s[n] = c
}
const perfil = async (n) => (await s[n].rpc('mi_perfil')).data
// Vínculo activo de cada cuenta (mi_perfil no trae su identificador).
const miVinculo = async (n) => {
  const yo = (await s[n].auth.getUser()).data.user.id
  return (await s[n].from('vinculos').select('id').eq('persona_id', yo).eq('estado', 'activo').single()).data?.id
}
const A = (await perfil('ADMIN_A')).vinculo.empresa_id
const vGestor = await miVinculo('GESTOR_A')
const vUsuario = await miVinculo('USUARIO_A2')
const NO_AUTORIZADO = (r) => r.error?.code === '42501' || /No autorizado/i.test(r.error?.message ?? '')
const NOMBRE = `PRUEBA ROL ${randomInt(10000, 99999)}`

console.log('\n── 1. Crear un rol nuevo')
const r1 = await s.ADMIN_A.rpc('crear_rol_adicional', { p_empresa: A, p_nombre: NOMBRE })
comprobar('El administrador crea un rol nuevo', !r1.error && r1.data, r1.error?.message)
const r2 = await s.ADMIN_A.rpc('crear_rol_adicional', { p_empresa: A, p_nombre: `  ${NOMBRE.toLowerCase()} ` })
comprobar('Con el mismo nombre se usa el mismo rol (no se repite)', r2.data === r1.data)
comprobar('No se crea uno igual a los de siempre', Boolean((await s.ADMIN_A.rpc('crear_rol_adicional', { p_empresa: A, p_nombre: 'Brigadista' })).error))
comprobar('Un nombre muy corto se rechaza', Boolean((await s.ADMIN_A.rpc('crear_rol_adicional', { p_empresa: A, p_nombre: 'ab' })).error))
comprobar('Otra empresa no crea roles aquí', NO_AUTORIZADO(await s.ADMIN_B.rpc('crear_rol_adicional', { p_empresa: A, p_nombre: 'Intruso' })))
comprobar('Un usuario no crea roles', NO_AUTORIZADO(await s.USUARIO_A2.rpc('crear_rol_adicional', { p_empresa: A, p_nombre: 'Intruso' })))
const codigo = `r-${r1.data}`

console.log('\n── 2. La lista de la empresa')
const listaA = (await s.ADMIN_A.from('roles_adicionales').select('id, nombre')).data ?? []
comprobar('Aparece en la lista de la empresa', listaA.some((r) => r.id === r1.data))
comprobar('Otra empresa no lo ve', !((await s.ADMIN_B.from('roles_adicionales').select('id')).data ?? []).some((r) => r.id === r1.data))
comprobar('Nadie escribe directo en la lista', Boolean((await s.ADMIN_A.from('roles_adicionales').insert({ empresa_id: A, nombre: 'Directo' })).error))

console.log('\n── 3. Marcar a varias personas')
const m1 = await s.ADMIN_A.rpc('dar_etiqueta', { p_vinculo: vGestor, p_etiqueta: codigo, p_detalle: null })
comprobar('Se marca al gestor', !m1.error, m1.error?.message)
const m2 = await s.ADMIN_A.rpc('dar_etiqueta', { p_vinculo: vUsuario, p_etiqueta: codigo, p_detalle: null })
comprobar('Se marca al usuario con el mismo rol (sin volver a escribirlo)', !m2.error, m2.error?.message)
const m3 = await s.ADMIN_A.rpc('dar_etiqueta', { p_vinculo: vUsuario, p_etiqueta: 'miembro_comite', p_detalle: null })
comprobar('La misma persona puede tener varios roles', !m3.error, m3.error?.message)
const marcas = (await s.ADMIN_A.from('etiquetas_persona').select('vinculo_id, etiqueta').eq('etiqueta', codigo)).data ?? []
comprobar('Quedan las dos personas con ese rol', marcas.length === 2)
comprobar('«Otro» ya no se acepta', Boolean((await s.ADMIN_A.rpc('dar_etiqueta', { p_vinculo: vGestor, p_etiqueta: 'otro', p_detalle: 'Algo' })).error))
comprobar('Un rol inventado no se acepta', Boolean((await s.ADMIN_A.rpc('dar_etiqueta', { p_vinculo: vGestor, p_etiqueta: 'r-00000000-0000-0000-0000-000000000000', p_detalle: null })).error))
const vB = await miVinculo('ADMIN_B')
comprobar('Otra empresa no puede marcar con este rol', Boolean((await s.ADMIN_B.rpc('dar_etiqueta', { p_vinculo: vB, p_etiqueta: codigo, p_detalle: null })).error))

console.log('\n── 4. Quitar')
await s.ADMIN_A.rpc('quitar_etiqueta', { p_vinculo: vGestor, p_etiqueta: codigo })
await s.ADMIN_A.rpc('quitar_etiqueta', { p_vinculo: vUsuario, p_etiqueta: codigo })
await s.ADMIN_A.rpc('quitar_etiqueta', { p_vinculo: vUsuario, p_etiqueta: 'miembro_comite' })
comprobar('Se quitan las marcas de prueba', ((await s.ADMIN_A.from('etiquetas_persona').select('etiqueta').eq('etiqueta', codigo)).data ?? []).length === 0)
comprobar('El rol sigue en la lista para usarlo después', ((await s.ADMIN_A.from('roles_adicionales').select('id').eq('id', r1.data)).data ?? []).length === 1)

resumen()
