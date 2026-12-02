// Prueba: modificar o eliminar administradores, y roles adicionales para administradores (pedido del dueño, 02/12/2026).
// Solo datos FICTICIOS de crc-dev. Crea un trabajador ficticio (DNI 96xxxxxx), lo hace administrador y prueba modificarlo,
// marcarle roles, quitarle el rol de administrador y cesarlo. Al final queda cesado y sin roles. No cambia contraseñas.
// Uso: node pruebas/administradores-editar.mjs
import { randomInt } from 'node:crypto'
import { comprobar, ingresarComo, llamarFuncion, resumen } from './comun.mjs'

const s = {}
for (const n of ['DUENO', 'ADMIN_A', 'GESTOR_A', 'ADMIN_B']) {
  const { c, error } = await ingresarComo(n)
  if (error) throw new Error(`${n} no pudo ingresar: ${error.message}`)
  s[n] = c
}
const A = (await s.ADMIN_A.rpc('mi_perfil')).data.vinculo.empresa_id
const sedesA = ((await s.DUENO.from('sedes').select('id').eq('empresa_id', A).eq('activa', true)).data ?? []).map((x) => x.id)
const miVinculo = async (n) => {
  const yo = (await s[n].auth.getUser()).data.user.id
  return (await s[n].from('vinculos').select('id').eq('persona_id', yo).eq('estado', 'activo').single()).data?.id
}
const vAdminA = await miVinculo('ADMIN_A')
const NO_AUTORIZADO = (r) => r.error?.code === '42501' || /No autorizado/i.test(r.error?.message ?? '')
const leer = async (id) => (await s.DUENO.from('vinculos').select('rol, estado, fecha_ingreso, vinculos_sedes(sede_id), personas(apellidos_nombres)').eq('id', id).single()).data

console.log('\n── 1. Un administrador ficticio')
const dni = `96${String(randomInt(0, 999999)).padStart(6, '0')}`
const alta = await llamarFuncion(s.ADMIN_A, 'crear-cuenta', {
  empresa_id: A, rol: 'usuario', tipo_documento: 'dni', numero_documento: dni,
  apellidos_nombres: `PRUEBA ADMIN ${dni} (ficticio)`, fecha_ingreso: '2026-11-01', sedes: [sedesA[0]],
})
const V = alta.datos?.vinculo_id
const hecho = await s.DUENO.rpc('hacer_administrador', { p_vinculo: V, p_rol: 'admin_sede', p_sedes: [sedesA[0]] })
comprobar('Queda como administrador de sede', alta.estado === 200 && !hecho.error, hecho.error?.message)

console.log('\n── 2. Modificar')
const datos = (extra = {}) => ({ rol: 'admin_sede', sedes: [sedesA[0]], apellidos_nombres: `PRUEBA ADMIN ${dni} CORREGIDO (ficticio)`, fecha_ingreso: '2026-10-15', puesto_id: null, unidad_id: null, ...extra })
comprobar('El administrador general no puede modificar administradores', NO_AUTORIZADO(await s.ADMIN_A.rpc('editar_administrador', { p_vinculo: V, p_datos: datos() })))
comprobar('Otra empresa no puede', NO_AUTORIZADO(await s.ADMIN_B.rpc('editar_administrador', { p_vinculo: V, p_datos: datos() })))
let r = await s.DUENO.rpc('editar_administrador', { p_vinculo: V, p_datos: datos() })
comprobar('El dueño corrige nombre y fecha', !r.error, r.error?.message)
let v = await leer(V)
comprobar('…quedaron guardados', v?.personas?.apellidos_nombres.includes('CORREGIDO') && v.fecha_ingreso === '2026-10-15')
comprobar('De sede sin sedes se rechaza', Boolean((await s.DUENO.rpc('editar_administrador', { p_vinculo: V, p_datos: datos({ sedes: [] }) })).error))
comprobar('Un nombre muy corto se rechaza', Boolean((await s.DUENO.rpc('editar_administrador', { p_vinculo: V, p_datos: datos({ apellidos_nombres: 'ab' }) })).error))
r = await s.DUENO.rpc('editar_administrador', { p_vinculo: V, p_datos: datos({ rol: 'admin_empresa', sedes: [] }) })
v = await leer(V)
comprobar('Pasa a administrador general (sin sedes propias)', !r.error && v?.rol === 'admin_empresa' && v.vinculos_sedes.length === 0, r.error?.message)
r = await s.DUENO.rpc('editar_administrador', { p_vinculo: V, p_datos: datos() })
v = await leer(V)
comprobar('Vuelve a administrador de sede con su sede', !r.error && v?.rol === 'admin_sede' && v.vinculos_sedes.length === 1, r.error?.message)

console.log('\n── 3. Roles adicionales para administradores')
r = await s.ADMIN_A.rpc('dar_etiqueta', { p_vinculo: V, p_etiqueta: 'miembro_comite', p_detalle: null })
comprobar('El administrador general marca un rol a un administrador de sede', !r.error, r.error?.message)
r = await s.ADMIN_A.rpc('dar_etiqueta', { p_vinculo: vAdminA, p_etiqueta: 'brigadista', p_detalle: null })
comprobar('El administrador general se marca un rol a sí mismo', !r.error, r.error?.message)
comprobar('El administrador general ve esos roles', ((await s.ADMIN_A.from('etiquetas_persona').select('etiqueta').in('vinculo_id', [V, vAdminA])).data ?? []).length >= 2)
comprobar('El gestor no marca roles a un administrador', NO_AUTORIZADO(await s.GESTOR_A.rpc('dar_etiqueta', { p_vinculo: V, p_etiqueta: 'brigadista', p_detalle: null })))
comprobar('Otra empresa no marca roles a un administrador', NO_AUTORIZADO(await s.ADMIN_B.rpc('dar_etiqueta', { p_vinculo: V, p_etiqueta: 'brigadista', p_detalle: null })))
r = await s.DUENO.rpc('dar_etiqueta', { p_vinculo: V, p_etiqueta: 'monitor_seguridad', p_detalle: null })
comprobar('El dueño marca un rol a un administrador', !r.error, r.error?.message)
await s.ADMIN_A.rpc('quitar_etiqueta', { p_vinculo: vAdminA, p_etiqueta: 'brigadista' })
comprobar('El administrador general se quita su rol', !((await s.ADMIN_A.from('etiquetas_persona').select('etiqueta').eq('vinculo_id', vAdminA).eq('etiqueta', 'brigadista')).data ?? []).length)

console.log('\n── 4. Quitar el rol de administrador')
comprobar('El administrador general no puede quitarlo', NO_AUTORIZADO(await s.ADMIN_A.rpc('quitar_administrador', { p_vinculo: V, p_rol: 'gestor', p_sedes: [sedesA[0]] })))
comprobar('Sin sedes se rechaza', Boolean((await s.DUENO.rpc('quitar_administrador', { p_vinculo: V, p_rol: 'gestor', p_sedes: [] })).error))
comprobar('A otro rol de administrador se rechaza', Boolean((await s.DUENO.rpc('quitar_administrador', { p_vinculo: V, p_rol: 'admin_empresa', p_sedes: [sedesA[0]] })).error))
r = await s.DUENO.rpc('quitar_administrador', { p_vinculo: V, p_rol: 'gestor', p_sedes: [sedesA[0]] })
v = await leer(V)
comprobar('Pasa a gestor y sigue activo en la empresa', !r.error && v?.rol === 'gestor' && v.estado === 'activo' && v.vinculos_sedes.length === 1, r.error?.message)
comprobar('Ya no se puede «modificar» como administrador', Boolean((await s.DUENO.rpc('editar_administrador', { p_vinculo: V, p_datos: datos() })).error))

console.log('\n── 5. Cesar a un administrador')
await s.DUENO.rpc('hacer_administrador', { p_vinculo: V, p_rol: 'admin_sede', p_sedes: [sedesA[0]] })
for (const e of ['miembro_comite', 'monitor_seguridad']) await s.DUENO.rpc('quitar_etiqueta', { p_vinculo: V, p_etiqueta: e })
r = await s.DUENO.rpc('cesar_vinculo', { p_vinculo: V, p_fecha_cese: '2026-12-02', p_motivo: 'Prueba ficticia terminada' })
v = await leer(V)
comprobar('El dueño lo cesa (queda en el historial)', !r.error && v?.estado === 'cesado', r.error?.message)
comprobar('Un cesado no se modifica', Boolean((await s.DUENO.rpc('editar_administrador', { p_vinculo: V, p_datos: datos() })).error))

resumen()
