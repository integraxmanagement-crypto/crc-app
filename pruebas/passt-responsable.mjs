// Prueba: responsable de una actividad del programa anual = persona de cualquier rol, rol o texto (pedido del dueño, 02/12/2026).
// Solo cuentas FICTICIAS de crc-dev (empresa A). Crea actividades de prueba en un programa de A del año en curso, comprueba quién
// las ve en «Mis actividades» y quién las marca, y al final las da de baja y quita la etiqueta de prueba. No cambia contraseñas.
// Uso: node pruebas/passt-responsable.mjs
import { comprobar, ingresarComo, resumen } from './comun.mjs'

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
const NO_AUTORIZADO = (r) => r.error?.code === '42501' || /No autorizado/i.test(r.error?.message ?? '')

// Año y semana de hoy (ISO), como la app.
const hoy = new Date()
const jue = new Date(Date.UTC(hoy.getFullYear(), hoy.getMonth(), hoy.getDate()))
jue.setUTCDate(jue.getUTCDate() + 3 - ((jue.getUTCDay() + 6) % 7))
const ANIO = jue.getUTCFullYear()
const SEMANA = Math.ceil(((jue - Date.UTC(ANIO, 0, 1)) / 864e5 + 1) / 7)

const prog = (await s.ADMIN_A.from('passt_programas').select('id, estado').eq('empresa_id', A).eq('anio', ANIO).eq('vigente', true).limit(1)).data?.[0]
if (!prog) throw new Error(`La empresa A no tiene programa vigente de ${ANIO}`)
const motivo = prog.estado === 'aprobado' ? 'Prueba automática de responsables (ficticia)' : null
const seccion = (await s.ADMIN_A.from('passt_nodos').select('id').eq('programa_id', prog.id).eq('tipo', 'seccion').eq('vigente', true).limit(1)).data?.[0]?.id
const nueva = (texto, extra) => s.ADMIN_A.rpc('guardar_nodo', { p_programa: prog.id, p_id: null, p_datos: { tipo: 'actividad', padre_id: seccion, texto, motivo, ...extra } })
const creadas = []

console.log('\n── 1. Quién puede ser responsable')
const lista = (await s.ADMIN_A.rpc('passt_responsables', { p_empresa: A })).data ?? []
comprobar('La lista de responsables incluye usuarios', lista.some((x) => x.persona_id === ID.USUARIO_A2 && x.rol === 'usuario'))
let r = await nueva('PRUEBA responsable usuario (ficticia)', { responsable_id: ID.USUARIO_A2 })
comprobar('Un usuario puede ser responsable', !r.error, r.error?.message)
if (r.data) creadas.push(r.data)
const actPersona = r.data
r = await nueva('PRUEBA responsable rol (ficticia)', { responsable_rol: 'brigadista' })
comprobar('Un rol puede ser responsable', !r.error, r.error?.message)
if (r.data) creadas.push(r.data)
const actRol = r.data
r = await nueva('PRUEBA responsable escrito (ficticia)', { responsable_texto: 'Jefe de brigada' })
comprobar('Un texto escrito puede ser responsable', !r.error, r.error?.message)
if (r.data) creadas.push(r.data)
const fila = (await s.ADMIN_A.from('passt_nodos').select('responsable_texto, responsable_rol, responsable_id').eq('id', r.data).single()).data
comprobar('…y queda guardado', fila?.responsable_texto === 'Jefe de brigada' && !fila.responsable_rol && !fila.responsable_id)
comprobar('No se aceptan dos responsables a la vez', Boolean((await nueva('PRUEBA doble', { responsable_id: ID.USUARIO_A2, responsable_texto: 'Otro' })).error))
comprobar('Un rol que no existe se rechaza', Boolean((await nueva('PRUEBA rol falso', { responsable_rol: 'r-00000000-0000-0000-0000-000000000000' })).error))
comprobar('Una persona de otra empresa se rechaza', Boolean((await nueva('PRUEBA otra empresa', { responsable_id: ID.ADMIN_B })).error))
comprobar('Un texto muy corto se rechaza', Boolean((await nueva('PRUEBA texto corto', { responsable_texto: 'a' })).error))
for (const id of [actPersona, actRol]) await s.ADMIN_A.rpc('programar_semana', { p_actividad: id, p_semana: SEMANA, p_programada: true, p_motivo: motivo })

console.log('\n── 2. Mis actividades')
const vU3 = await miVinculo('USUARIO_A3')
await s.ADMIN_A.rpc('dar_etiqueta', { p_vinculo: vU3, p_etiqueta: 'brigadista', p_detalle: null })
const misU2 = (await s.USUARIO_A2.rpc('mis_actividades_passt', { p_anio: ANIO })).data ?? []
comprobar('El usuario responsable la ve aunque no vea el programa', misU2.some((a) => a.actividad_id === actPersona && !a.puedo_ver_programa))
comprobar('…pero no ve la de un rol que no tiene', !misU2.some((a) => a.actividad_id === actRol))
const misU3 = (await s.USUARIO_A3.rpc('mis_actividades_passt', { p_anio: ANIO })).data ?? []
comprobar('Quien tiene el rol la ve (marcada «por tu rol»)', misU3.some((a) => a.actividad_id === actRol && a.por_rol === 'brigadista'))
comprobar('El usuario no puede leer el programa directo', ((await s.USUARIO_A2.from('passt_nodos').select('id').eq('id', actPersona)).data ?? []).length === 0)
comprobar('Otra empresa no ve esas actividades', !((await s.ADMIN_B.rpc('mis_actividades_passt', { p_anio: ANIO })).data ?? []).some((a) => creadas.includes(a.actividad_id)))

console.log('\n── 3. Marcar como hecha')
const marcar = (n, id, comentario = 'Hecho en la prueba (ficticio)') => s[n].rpc('marcar_semana', { p_actividad: id, p_semana: SEMANA, p_ejecutada: true, p_comentario: comentario, p_foto_ruta: null, p_foto_bytes: null })
comprobar('Un usuario sin el rol no la marca', NO_AUTORIZADO(await marcar('USUARIO_A2', actRol)))
r = await marcar('USUARIO_A3', actRol)
comprobar('Quien tiene el rol la marca', !r.error, r.error?.message)
r = await marcar('USUARIO_A2', actPersona)
comprobar('El usuario responsable la marca', !r.error, r.error?.message)
comprobar('Queda marcada para él', ((await s.USUARIO_A2.rpc('mis_actividades_passt', { p_anio: ANIO })).data ?? []).find((a) => a.actividad_id === actPersona)?.manuales.includes(SEMANA))
comprobar('Un gestor que no es responsable no la marca', NO_AUTORIZADO(await marcar('GESTOR_A', actPersona)))

console.log('\n── 4. Limpieza')
await s.ADMIN_A.rpc('quitar_etiqueta', { p_vinculo: vU3, p_etiqueta: 'brigadista' })
let bajas = 0
for (const id of creadas) if (!(await s.ADMIN_A.rpc('baja_nodo', { p_id: id, p_motivo: motivo })).error) bajas++
comprobar('Se dan de baja las actividades de prueba', bajas === creadas.length, `${bajas}/${creadas.length}`)
comprobar('Ya no aparecen en Mis actividades', !((await s.USUARIO_A2.rpc('mis_actividades_passt', { p_anio: ANIO })).data ?? []).some((a) => creadas.includes(a.actividad_id)))

resumen()
