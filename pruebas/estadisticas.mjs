// Prueba: Estadísticas (pedido del dueño, 03/12/2026). Solo cuentas y datos FICTICIOS de crc-dev: empresa D de separacion-sedes.mjs
// (sede 1 y sede 2) y la empresa A como «otra empresa». Revisa quién ve, quién llena, el engranaje solo del general, objetivos,
// permisos de llenado para gestores y los avisos mensual y trimestral. Al final borra todo lo de prueba. Uso: node pruebas/estadisticas.mjs
import { comprobar, ingresarComo, resumen } from './comun.mjs'

const s = {}
for (const n of ['ADMIN_C', 'ADMSEDE_C1', 'ADMSEDE_C2', 'GESTOR_C2', 'GESTOR_C12', 'USUARIO_C1', 'ADMIN_A']) {
  const { c, error } = await ingresarComo(n)
  if (error) throw new Error(`${n} no pudo ingresar: ${error.message}`)
  s[n] = c
}
const ID = {}
for (const n of Object.keys(s)) ID[n] = (await s[n].auth.getUser()).data.user.id
const acceso = async (n) => (await s[n].rpc('est_mi_acceso')).data
const S1 = (await acceso('ADMSEDE_C1')).administrar[0]
const S2 = (await acceso('ADMSEDE_C2')).administrar[0]
const EMPRESA = (await s.ADMIN_C.rpc('mi_perfil')).data.vinculo.empresa_id
const A = 2025
const datos = (extra = {}) => ({ hht_propias: 100000, hht_terceros: 20000, leves: 2, incapacitantes: 1, mortales: 0, dias_perdidos: 10, dias_anteriores: 0,
  enfermedades: 0, expuestos: 0, cancer: 0, incidentes: 3, incidentes_peligrosos: 1, transito: 0, ...extra })
const mes = (n, sede, m, d = datos(), anio = A) => s[n].rpc('est_guardar_mes', { p_sede: sede, p_anio: anio, p_mes: m, p_datos: d })
const NEGADO = (r) => r.error?.code === '42501'
const filas = async (n, tabla, anio = A) => (await s[n].from(tabla).select('*').eq('empresa_id', EMPRESA).eq('anio', anio)).data ?? []
const hoy = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Lima' }))
const ant = new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1)

console.log('\n── 1. Acceso')
const aG = await acceso('ADMIN_C')
comprobar('El admin general tiene el engranaje y llena las dos sedes', aG.general && aG.llenar.includes(S1) && aG.llenar.includes(S2))
const aS1 = await acceso('ADMSEDE_C1')
comprobar('El admin de la sede 1 llena solo su sede, sin engranaje', !aS1.general && aS1.llenar.length === 1 && aS1.llenar[0] === S1)
const aG2 = await acceso('GESTOR_C2')
comprobar('Un gestor sin permiso ve pero no llena', aG2.ve && aG2.llenar.length === 0)
comprobar('Un usuario no ve Estadísticas', !(await acceso('USUARIO_C1')).ve)

console.log('\n── 2. Llenar meses')
let r = await mes('ADMSEDE_C1', S1, 1)
comprobar('El admin de la sede 1 llena enero de su sede', !r.error, r.error?.message)
comprobar('…pero no la sede 2', NEGADO(await mes('ADMSEDE_C1', S2, 1)))
comprobar('El gestor sin permiso no llena', NEGADO(await mes('GESTOR_C2', S2, 1)))
comprobar('Otra empresa no llena', NEGADO(await mes('ADMIN_A', S1, 2)))
comprobar('Un número negativo se rechaza', Boolean((await mes('ADMIN_C', S2, 1, datos({ leves: -1 }))).error))
comprobar('Un número con decimales en accidentes se rechaza', Boolean((await mes('ADMIN_C', S2, 1, datos({ leves: 1.5 }))).error))
comprobar('Un mes futuro se rechaza', Boolean((await mes('ADMIN_C', S2, 1, datos(), hoy.getFullYear() + 1)).error))
r = await mes('ADMIN_C', S2, 1, datos({ hht_propias: 50000.5 }))
comprobar('El admin general llena la sede 2 (con horas decimales)', !r.error, r.error?.message)
r = await mes('ADMSEDE_C1', S1, 1, datos({ leves: 5 }))
const e1 = (await filas('ADMSEDE_C1', 'est_meses')).find((f) => f.sede_id === S1 && f.mes === 1)
comprobar('Volver a guardar el mes lo actualiza', !r.error && e1?.leves === 5)

console.log('\n── 3. Quién ve qué')
comprobar('El admin de la sede 1 solo ve su sede', (await filas('ADMSEDE_C1', 'est_meses')).every((f) => f.sede_id === S1))
comprobar('El gestor de la sede 2 ve su sede (solo indicadores)', (await filas('GESTOR_C2', 'est_meses')).some((f) => f.sede_id === S2) && (await filas('GESTOR_C2', 'est_meses')).every((f) => f.sede_id === S2))
comprobar('El admin general ve las dos', new Set((await filas('ADMIN_C', 'est_meses')).map((f) => f.sede_id)).size === 2)
comprobar('El usuario no ve nada', (await filas('USUARIO_C1', 'est_meses')).length === 0)
comprobar('Otra empresa no ve nada', (await filas('ADMIN_A', 'est_meses')).length === 0)

console.log('\n── 4. Permiso de llenar para gestores')
comprobar('El admin de la sede 1 no da permiso en la sede 2', NEGADO(await s.ADMSEDE_C1.rpc('est_dar_edicion', { p_sede: S2, p_persona: ID.GESTOR_C2, p_puede: true })))
comprobar('No se da permiso a un gestor que no es de esa sede', Boolean((await s.ADMSEDE_C1.rpc('est_dar_edicion', { p_sede: S1, p_persona: ID.GESTOR_C2, p_puede: true })).error))
comprobar('No se da permiso a un usuario', Boolean((await s.ADMSEDE_C1.rpc('est_dar_edicion', { p_sede: S1, p_persona: ID.USUARIO_C1, p_puede: true })).error))
r = await s.ADMSEDE_C2.rpc('est_dar_edicion', { p_sede: S2, p_persona: ID.GESTOR_C2, p_puede: true })
comprobar('El admin de la sede 2 da permiso a su gestor', !r.error, r.error?.message)
const gs = (await s.ADMSEDE_C2.rpc('est_gestores', { p_sede: S2 })).data ?? []
comprobar('La lista de gestores lo muestra con permiso', gs.some((g) => g.persona_id === ID.GESTOR_C2 && g.puede))
comprobar('Un gestor no ve la lista de gestores', ((await s.GESTOR_C2.rpc('est_gestores', { p_sede: S2 })).data ?? []).length === 0)
r = await mes('GESTOR_C2', S2, 2)
comprobar('Con permiso, el gestor llena su sede', !r.error, r.error?.message)
comprobar('…pero no la sede 1', NEGADO(await mes('GESTOR_C2', S1, 2)))
comprobar('El gestor de dos sedes sin permiso sigue sin llenar', NEGADO(await mes('GESTOR_C12', S2, 3)))
await s.ADMSEDE_C2.rpc('est_dar_edicion', { p_sede: S2, p_persona: ID.GESTOR_C2, p_puede: false })
comprobar('Al quitar el permiso ya no llena', NEGADO(await mes('GESTOR_C2', S2, 3)))

console.log('\n── 5. Análisis trimestral')
const trim = (n, sede, t, d) => s[n].rpc('est_guardar_trimestre', { p_sede: sede, p_anio: A, p_trimestre: t, p_datos: d })
r = await trim('ADMSEDE_C1', S1, 1, { resultados: 'Se cumplió el objetivo (ficticio)', causas: 'Caídas al mismo nivel', conclusiones: 'Reforzar orden y limpieza', responsable: 'Prueba', cargo: 'Supervisor', fecha: '2025-04-05' })
comprobar('El admin de la sede 1 guarda el trimestre 1', !r.error, r.error?.message)
comprobar('Un trimestre 5 se rechaza', Boolean((await trim('ADMSEDE_C1', S1, 5, {})).error))
comprobar('Una fecha mala se rechaza', Boolean((await trim('ADMSEDE_C1', S1, 2, { fecha: '2025-13-40' })).error))
comprobar('El gestor sin permiso no lo guarda', NEGADO(await trim('GESTOR_C2', S2, 1, { resultados: 'x' })))

console.log('\n── 6. Engranaje (solo el admin general)')
const cfg = (n, e, c) => s[n].rpc('est_guardar_config', { p_estandar: e, p_columnas: c })
comprobar('El admin de sede no configura', NEGADO(await cfg('ADMSEDE_C1', 'osha', ['incapacitantes'])))
comprobar('El gestor no configura', NEGADO(await cfg('GESTOR_C12', 'osha', ['incapacitantes'])))
comprobar('Una fórmula inventada se rechaza', Boolean((await cfg('ADMIN_C', 'nasa', ['incapacitantes'])).error))
comprobar('Una columna inventada se rechaza', Boolean((await cfg('ADMIN_C', 'peru', ['sillas'])).error))
comprobar('Sin ningún accidente se rechaza', Boolean((await cfg('ADMIN_C', 'peru', ['hht_terceros'])).error))
r = await cfg('ADMIN_C', 'ansi', ['incapacitantes', 'mortales', 'leves'])
const leida = (await s.GESTOR_C2.from('est_config').select('estandar, columnas').eq('empresa_id', EMPRESA)).data?.[0]
comprobar('El general la guarda y los demás la leen', !r.error && leida?.estandar === 'ansi' && leida.columnas.includes('leves'), r.error?.message)
comprobar('Otra empresa no la lee', ((await s.ADMIN_A.from('est_config').select('estandar').eq('empresa_id', EMPRESA)).data ?? []).length === 0)

console.log('\n── 6b. Datos del formato del registro (código, versión, fecha de aprobación)')
const fmtR = (n, d) => s[n].rpc('est_guardar_formato', { p_datos: d })
comprobar('El admin de sede no los cambia', NEGADO(await fmtR('ADMSEDE_C1', { mensual_codigo: 'X' })))
comprobar('Una fecha mala se rechaza', Boolean((await fmtR('ADMIN_C', { mensual_aprobado: '2026-02-31' })).error))
comprobar('Un código de más de 40 letras se rechaza', Boolean((await fmtR('ADMIN_C', { mensual_codigo: 'C'.repeat(41) })).error))
r = await fmtR('ADMIN_C', { mensual_codigo: 'REG-SST-ES-01', mensual_version: '02', mensual_aprobado: '2026-01-15', trimestral_codigo: 'REG-SST-ES-02', trimestral_version: '01', trimestral_aprobado: '2026-01-15' })
const fl = (await s.GESTOR_C2.from('est_config').select('estandar, mensual_codigo, trimestral_aprobado').eq('empresa_id', EMPRESA)).data?.[0]
comprobar('El general los guarda, la fórmula se mantiene y los gestores los leen', !r.error && fl?.mensual_codigo === 'REG-SST-ES-01' && fl.trimestral_aprobado === '2026-01-15' && fl.estandar === 'ansi', r.error?.message)

console.log('\n── 6c. Columnas opcionales y columnas propias')
const ocu = (n, o) => s[n].rpc('est_guardar_ocultas', { p_ocultas: o })
comprobar('El admin de sede no oculta columnas', NEGADO(await ocu('ADMSEDE_C1', ['hht_terceros'])))
comprobar('Las horas propias no se pueden ocultar', Boolean((await ocu('ADMIN_C', ['hht_propias'])).error))
r = await ocu('ADMIN_C', ['hht_terceros', 'transito'])
const oc = (await s.GESTOR_C2.from('est_config').select('ocultas, estandar').eq('empresa_id', EMPRESA)).data?.[0]
comprobar('El general oculta horas de terceros y tránsito, y la fórmula se mantiene', !r.error && oc?.ocultas.length === 2 && oc.estandar === 'ansi', r.error?.message)
const col = (n, c) => s[n].rpc('est_guardar_columna', { p_id: null, p_nombre: c.nombre, p_tipo: c.tipo, p_acumula: c.acumula ?? false, p_activa: true })
comprobar('El admin de sede no crea columnas', NEGADO(await col('ADMSEDE_C1', { nombre: 'Prueba', tipo: 'texto' })))
comprobar('Un tipo inventado se rechaza', Boolean((await col('ADMIN_C', { nombre: 'Prueba rara', tipo: 'fecha' })).error))
const cNum = await col('ADMIN_C', { nombre: `Primeros auxilios ${Date.now()}`, tipo: 'numero', acumula: true })
const cTxt = await col('ADMIN_C', { nombre: `Observación ${Date.now()}`, tipo: 'texto', acumula: true })
comprobar('El general crea una columna de número que suma y una de texto', !cNum.error && !cTxt.error, cNum.error?.message ?? cTxt.error?.message)
const cols = (await s.GESTOR_C2.from('est_columnas').select('id, tipo, acumula').eq('empresa_id', EMPRESA)).data ?? []
comprobar('Una columna de texto nunca «suma»', cols.find((c) => c.id === cTxt.data)?.acumula === false)
comprobar('Un nombre repetido se rechaza', Boolean((await s.ADMIN_C.rpc('est_guardar_columna', { p_id: null, p_nombre: cols.length ? (await s.ADMIN_C.from('est_columnas').select('nombre').eq('id', cNum.data).single()).data.nombre : 'x', p_tipo: 'texto', p_acumula: false, p_activa: true })).error))
const conExtra = (extra) => s.ADMSEDE_C1.rpc('est_guardar_mes', { p_sede: S1, p_anio: A, p_mes: 4, p_datos: { ...datos(), extra } })
r = await conExtra({ [cNum.data]: '3', [cTxt.data]: 'Charla de orden y limpieza' })
const fx = (await s.ADMSEDE_C1.from('est_meses').select('extra').eq('sede_id', S1).eq('anio', A).eq('mes', 4)).data?.[0]?.extra
comprobar('El mes guarda las columnas propias (número como número)', !r.error && fx?.[cNum.data] === 3 && fx?.[cTxt.data] === 'Charla de orden y limpieza', r.error?.message)
comprobar('Una columna inventada se rechaza', Boolean((await conExtra({ [crypto.randomUUID()]: 1 })).error))
comprobar('Texto en una columna de número se rechaza', Boolean((await conExtra({ [cNum.data]: 'tres' })).error))
await s.ADMIN_C.rpc('est_guardar_columna', { p_id: cTxt.data, p_nombre: (await s.ADMIN_C.from('est_columnas').select('nombre').eq('id', cTxt.data).single()).data.nombre, p_tipo: 'texto', p_acumula: false, p_activa: false })
comprobar('Una columna quitada ya no se llena', Boolean((await conExtra({ [cTxt.data]: 'x' })).error))
r = await conExtra({ [cNum.data]: '5' })
const fx2 = (await s.ADMSEDE_C1.from('est_meses').select('extra').eq('sede_id', S1).eq('anio', A).eq('mes', 4)).data?.[0]?.extra
comprobar('Lo llenado en una columna quitada se conserva', !r.error && fx2?.[cNum.data] === 5 && fx2?.[cTxt.data] === 'Charla de orden y limpieza', r.error?.message)
comprobar('Otra empresa no ve las columnas propias', ((await s.ADMIN_A.from('est_columnas').select('id').eq('empresa_id', EMPRESA)).data ?? []).length === 0)
await s.ADMIN_C.rpc('est_borrar_mes', { p_sede: S1, p_anio: A, p_mes: 4 })
await ocu('ADMIN_C', [])

console.log('\n── 7. Objetivos')
const obj = (n, sede, d) => s[n].rpc('est_guardar_objetivo', { p_sede: sede, p_anio: A, p_datos: d })
r = await obj('ADMSEDE_C1', S1, { modo: 'porcentaje', porcentaje: '10' })
comprobar('El admin de sede fija el objetivo de su sede por %', !r.error, r.error?.message)
comprobar('…pero no el de la sede 2', NEGADO(await obj('ADMSEDE_C1', S2, { modo: 'manual', if: '5' })))
comprobar('…ni el de la empresa', NEGADO(await obj('ADMSEDE_C1', null, { modo: 'manual', if: '5' })))
comprobar('El gestor no fija objetivos', NEGADO(await obj('GESTOR_C12', S1, { modo: 'manual', if: '5' })))
comprobar('Un % mayor a 100 se rechaza', Boolean((await obj('ADMIN_C', S2, { modo: 'porcentaje', porcentaje: '150' })).error))
comprobar('Manual sin ningún número se rechaza', Boolean((await obj('ADMIN_C', S2, { modo: 'manual' })).error))
r = await obj('ADMIN_C', null, { modo: 'manual', if: '4.5', ig: '120', ia: '0.5' })
const ob = (await filas('ADMIN_C', 'est_objetivos')).find((o) => o.sede_id === null)
comprobar('El general fija el objetivo de la empresa', !r.error && Number(ob?.if_obj) === 4.5, r.error?.message)
r = await obj('ADMIN_C', null, { modo: 'manual', if: '3' })
comprobar('Volver a fijarlo lo reemplaza (uno por año)', !r.error && (await filas('ADMIN_C', 'est_objetivos')).filter((o) => o.sede_id === null).length === 1)
comprobar('El admin de la sede 1 no ve el objetivo de la sede 2', (await filas('ADMSEDE_C1', 'est_objetivos')).every((o) => o.sede_id !== S2))

console.log('\n── 8. Avisos de la campana')
const avisos = async (n) => (await s[n].rpc('mis_avisos')).data
const v1 = await avisos('ADMSEDE_C1')
const yaLleno = (await s.ADMSEDE_C1.from('est_meses').select('id').eq('sede_id', S1).eq('anio', ant.getFullYear()).eq('mes', ant.getMonth() + 1)).data?.length
comprobar('El admin de sede recibe el aviso del mes pasado sin llenar', yaLleno ? true : v1.estadisticas_meses === 1, JSON.stringify(v1))
comprobar('Y el del último trimestre cerrado sin análisis', v1.estadisticas_trimestres >= 1, JSON.stringify(v1))
comprobar('El gestor sin permiso no recibe avisos de estadísticas', (await avisos('GESTOR_C2')).estadisticas_meses === 0)
comprobar('El usuario no recibe avisos de estadísticas', (await avisos('USUARIO_C1')).estadisticas_meses === 0)
comprobar('El general ve el aviso de las dos sedes', (await avisos('ADMIN_C')).estadisticas_meses >= (yaLleno ? 1 : 2))
let creadoAnt = false
if (!yaLleno) {
  r = await mes('ADMSEDE_C1', S1, ant.getMonth() + 1, datos(), ant.getFullYear())
  creadoAnt = !r.error
  comprobar('Al llenar el mes pasado, el aviso se va', !r.error && (await avisos('ADMSEDE_C1')).estadisticas_meses === 0, r.error?.message)
}

console.log('\n── 9. Limpieza')
for (const sede of [S1, S2]) for (let m = 1; m <= 3; m++) await s.ADMIN_C.rpc('est_borrar_mes', { p_sede: sede, p_anio: A, p_mes: m })
if (creadoAnt) await s.ADMIN_C.rpc('est_borrar_mes', { p_sede: S1, p_anio: ant.getFullYear(), p_mes: ant.getMonth() + 1 })
for (const sede of [S1, S2, null]) await s.ADMIN_C.rpc('est_guardar_objetivo', { p_sede: sede, p_anio: A, p_datos: { modo: 'ninguno' } })
await s.ADMIN_C.rpc('est_guardar_config', { p_estandar: 'peru', p_columnas: ['incapacitantes', 'mortales', 'dias_anteriores'] })
await s.ADMIN_C.rpc('est_guardar_formato', { p_datos: {} })
comprobar('El usuario no puede borrar meses', NEGADO(await s.USUARIO_C1.rpc('est_borrar_mes', { p_sede: S1, p_anio: A, p_mes: 1 })))
comprobar('Se borran los meses de prueba', (await filas('ADMIN_C', 'est_meses')).length === 0)
comprobar('Se borran los objetivos de prueba', (await filas('ADMIN_C', 'est_objetivos')).length === 0)
// Los textos trimestrales y las columnas propias de prueba se borran desde la base de datos al terminar (la app no los borra).

resumen()
