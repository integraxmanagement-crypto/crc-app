// Prueba: administrador a partir de un trabajador que ya existe (pedido del dueño, 02/12/2026). Solo datos FICTICIOS de crc-dev.
// Crea un trabajador ficticio nuevo (DNI 97xxxxxx), el dueño de la plataforma lo pasa a administrador de sede y luego general,
// y comprueba quién puede hacerlo y qué se rechaza. Al final cesa a esa persona para que no quede activa. No cambia contraseñas.
// Uso: node pruebas/admin-desde-trabajador.mjs
import { randomInt } from 'node:crypto'
import { comprobar, ingresarComo, llamarFuncion, resumen } from './comun.mjs'

const s = {}
for (const n of ['DUENO', 'ADMIN_A', 'ADMIN_B', 'GESTOR_A']) {
  const { c, error } = await ingresarComo(n)
  if (error) throw new Error(`${n} no pudo ingresar: ${error.message}`)
  s[n] = c
}
const A = (await s.ADMIN_A.rpc('mi_perfil')).data.vinculo.empresa_id
const B = (await s.ADMIN_B.rpc('mi_perfil')).data.vinculo.empresa_id
const sedesA = ((await s.DUENO.from('sedes').select('id').eq('empresa_id', A).eq('activa', true)).data ?? []).map((x) => x.id)
const sedesB = ((await s.DUENO.from('sedes').select('id').eq('empresa_id', B).eq('activa', true)).data ?? []).map((x) => x.id)
const NO_AUTORIZADO = (r) => r.error?.code === '42501' || /No autorizado/i.test(r.error?.message ?? '')

console.log('\n── 1. Un trabajador ficticio nuevo en la empresa A')
const dni = `97${String(randomInt(0, 999999)).padStart(6, '0')}`
const alta = await llamarFuncion(s.ADMIN_A, 'crear-cuenta', {
  empresa_id: A, rol: 'usuario', tipo_documento: 'dni', numero_documento: dni,
  apellidos_nombres: `PRUEBA TRABAJADOR ${dni} (ficticio)`, fecha_ingreso: '2026-11-01', sedes: [sedesA[0]],
})
comprobar('El administrador crea un usuario ficticio', alta.estado === 200, String(alta.estado))
const vinculo = alta.datos?.vinculo_id

console.log('\n── 2. Quién ve la lista y quién puede hacerlo')
const lista = await s.DUENO.rpc('trabajadores_para_administrador', { p_empresa: A })
comprobar('El dueño ve a los trabajadores de la empresa', !lista.error && lista.data.some((t) => t.vinculo_id === vinculo), lista.error?.message)
comprobar('…sin administradores en la lista', !(lista.data ?? []).some((t) => ['admin_empresa', 'admin_sede'].includes(t.rol)))
comprobar('…con sus sedes', (lista.data ?? []).find((t) => t.vinculo_id === vinculo)?.sedes?.includes(sedesA[0]))
comprobar('El administrador de la empresa no ve esa lista', NO_AUTORIZADO(await s.ADMIN_A.rpc('trabajadores_para_administrador', { p_empresa: A })))
comprobar('El gestor no ve esa lista', NO_AUTORIZADO(await s.GESTOR_A.rpc('trabajadores_para_administrador', { p_empresa: A })))
comprobar('El administrador de la empresa no puede hacerlo', NO_AUTORIZADO(await s.ADMIN_A.rpc('hacer_administrador', { p_vinculo: vinculo, p_rol: 'admin_empresa', p_sedes: [] })))
comprobar('Otra empresa no puede hacerlo', NO_AUTORIZADO(await s.ADMIN_B.rpc('hacer_administrador', { p_vinculo: vinculo, p_rol: 'admin_empresa', p_sedes: [] })))

console.log('\n── 3. Rechazos')
comprobar('Un rol que no es de administrador se rechaza', Boolean((await s.DUENO.rpc('hacer_administrador', { p_vinculo: vinculo, p_rol: 'gestor', p_sedes: [] })).error))
comprobar('De sede sin sedes se rechaza', Boolean((await s.DUENO.rpc('hacer_administrador', { p_vinculo: vinculo, p_rol: 'admin_sede', p_sedes: [] })).error))
if (sedesB.length) comprobar('Una sede de otra empresa se rechaza', Boolean((await s.DUENO.rpc('hacer_administrador', { p_vinculo: vinculo, p_rol: 'admin_sede', p_sedes: [sedesB[0]] })).error))
const sigue = (await s.DUENO.from('vinculos').select('rol').eq('id', vinculo).single()).data
comprobar('Tras los rechazos sigue siendo usuario', sigue?.rol === 'usuario')

console.log('\n── 4. Pasa a administrador')
const deSede = await s.DUENO.rpc('hacer_administrador', { p_vinculo: vinculo, p_rol: 'admin_sede', p_sedes: [sedesA[0]] })
comprobar('El dueño lo hace administrador de sede', !deSede.error, deSede.error?.message)
let v = (await s.DUENO.from('vinculos').select('rol, persona_id, vinculos_sedes(sede_id)').eq('id', vinculo).single()).data
comprobar('…con rol de sede y su sede', v?.rol === 'admin_sede' && v.vinculos_sedes.length === 1 && v.vinculos_sedes[0].sede_id === sedesA[0])
comprobar('…es la misma persona (no se creó otra)', v?.persona_id === alta.datos?.persona_id)
comprobar('Ya no aparece en la lista de trabajadores', !((await s.DUENO.rpc('trabajadores_para_administrador', { p_empresa: A })).data ?? []).some((t) => t.vinculo_id === vinculo))
comprobar('No se puede volver a hacer administrador', Boolean((await s.DUENO.rpc('hacer_administrador', { p_vinculo: vinculo, p_rol: 'admin_empresa', p_sedes: [] })).error))
const hist = (await s.DUENO.from('vinculos_historial').select('accion, rol').eq('vinculo_id', vinculo)).data ?? []
comprobar('El cambio quedó en el historial', hist.some((h) => h.accion === 'cambio' && h.rol === 'admin_sede'))
const enLista = ((await s.DUENO.from('vinculos').select('id').eq('empresa_id', A).in('rol', ['admin_empresa', 'admin_sede']).eq('estado', 'activo')).data ?? []).some((x) => x.id === vinculo)
comprobar('Aparece entre los administradores de la empresa', enLista)

console.log('\n── 4b. Administrador general (todas las sedes)')
const dni2 = `97${String(randomInt(0, 999999)).padStart(6, '0')}`
const alta2 = await llamarFuncion(s.ADMIN_A, 'crear-cuenta', {
  empresa_id: A, rol: 'gestor', tipo_documento: 'dni', numero_documento: dni2,
  apellidos_nombres: `PRUEBA GESTOR ${dni2} (ficticio)`, fecha_ingreso: '2026-11-01', sedes: [sedesA[0]],
})
const vinculo2 = alta2.datos?.vinculo_id
const general = await s.DUENO.rpc('hacer_administrador', { p_vinculo: vinculo2, p_rol: 'admin_empresa', p_sedes: [sedesA[0]] })
comprobar('Un gestor pasa a administrador general', !general.error, general.error?.message)
const v2 = (await s.DUENO.from('vinculos').select('rol, vinculos_sedes(sede_id)').eq('id', vinculo2).single()).data
comprobar('…sin sedes propias (ve todas)', v2?.rol === 'admin_empresa' && v2.vinculos_sedes.length === 0)
const cese2 = await s.DUENO.rpc('cesar_vinculo', { p_vinculo: vinculo2, p_fecha_cese: '2026-12-02', p_motivo: 'Prueba ficticia terminada' })
comprobar('Se cesa al segundo trabajador ficticio', !cese2.error, cese2.error?.message)

console.log('\n── 5. Limpieza')
const cese = await s.DUENO.rpc('cesar_vinculo', { p_vinculo: vinculo, p_fecha_cese: '2026-12-02', p_motivo: 'Prueba ficticia terminada' })
comprobar('Se cesa al trabajador ficticio', !cese.error, cese.error?.message)
comprobar('Un vínculo cesado no se puede hacer administrador', Boolean((await s.DUENO.rpc('hacer_administrador', { p_vinculo: vinculo, p_rol: 'admin_empresa', p_sedes: [] })).error))

resumen()
