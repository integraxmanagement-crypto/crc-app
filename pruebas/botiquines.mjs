// Prueba: inspección de botiquines (pedido del dueño, 03/12/2026). Solo cuentas y datos FICTICIOS de crc-dev: empresa D de
// separacion-sedes.mjs (sede 1 y sede 2) y la empresa A como «otra empresa». Revisa la lista de cada botiquín (agregar, cambiar,
// quitar, copiar, historial, quién puede), la inspección (faltante, vencido, por vencer y X piden plan de acción; la lista se actualiza
// con lo repuesto y lo agregado) y que cada inspección guarde la lista de ese día. Al final da de baja los botiquines de prueba.
// Uso: node pruebas/botiquines.mjs
import { randomInt, randomUUID } from 'node:crypto'
import { comprobar, ingresarComo, llamarFuncion, resumen } from './comun.mjs'

const SUF = String(randomInt(10000, 99999))
const s = {}
for (const n of ['ADMIN_C', 'ADMSEDE_C1', 'GESTOR_C2', 'USUARIO_C1', 'ADMIN_A']) {
  const { c, error } = await ingresarComo(n)
  if (error) throw new Error(`${n} no pudo ingresar: ${error.message}`)
  s[n] = c
}
const ID = {}
for (const n of Object.keys(s)) ID[n] = (await s[n].auth.getUser()).data.user.id
const D = (await s.ADMIN_C.rpc('mi_perfil')).data.vinculo.empresa_id
const S1 = (await s.ADMSEDE_C1.rpc('est_mi_acceso')).data.administrar[0]
const NEGADO = (r) => r.error?.code === '42501'
const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Lima' })
const [ay, am] = hoy.split('-').map(Number)
const mesTexto = (dm) => { const t = new Date(Date.UTC(ay, am - 1 + dm, 1)); return `${String(t.getUTCMonth() + 1).padStart(2, '0')}/${t.getUTCFullYear()}` }

console.log('\n── 0. Preparación: formato de botiquines publicado en la empresa D y dos botiquines')
const base = (await s.ADMIN_C.from('plantillas').select('id').is('empresa_id', null).eq('codigo', 'botiquines').single()).data
let plantilla = (await s.ADMIN_C.from('plantillas').select('id, tipo_activo_id').eq('empresa_id', D).eq('base_id', base.id).eq('vigente', true).maybeSingle()).data
if (!plantilla) {
  const c = await s.ADMIN_C.rpc('copiar_plantilla', { p_empresa: D, p_origen: base.id })
  if (c.error) throw new Error(c.error.message)
  plantilla = (await s.ADMIN_C.from('plantillas').select('id, tipo_activo_id').eq('id', c.data).single()).data
}
let version = (await s.ADMIN_C.from('plantillas_versiones').select('id, estado, receta').eq('plantilla_id', plantilla.id).eq('estado', 'vigente').maybeSingle()).data
if (!version) {
  const b = (await s.ADMIN_C.from('plantillas_versiones').select('id, receta').eq('plantilla_id', plantilla.id).eq('estado', 'borrador').single()).data
  await s.ADMIN_C.rpc('guardar_borrador', { p_version: b.id, p_datos: { receta: b.receta, logo: 'positivo', codigo_formato: 'FIC-BQ', version_formato: '01', fecha_aprobacion: '2026-12-01' } })
  const p = await s.ADMIN_C.rpc('publicar_version', { p_version: b.id })
  if (p.error) throw new Error(p.error.message)
  version = (await s.ADMIN_C.from('plantillas_versiones').select('id, estado, receta').eq('id', b.id).single()).data
}
// Si la copia de la empresa quedó con una versión vieja (sin «Resultado de la inspección»), se publica la versión actual de la base.
const claves = (v) => (v.receta.secciones ?? []).flatMap((x) => x.puntos.map((q) => q.clave))
if (!claves(version).includes('BQ-R00')) {
  const vb = (await s.ADMIN_C.from('plantillas_versiones').select('receta').eq('plantilla_id', base.id).eq('estado', 'vigente').single()).data
  const nb = await s.ADMIN_C.rpc('nuevo_borrador', { p_plantilla: plantilla.id })
  if (nb.error) throw new Error(nb.error.message)
  await s.ADMIN_C.rpc('guardar_borrador', { p_version: nb.data, p_datos: { receta: vb.receta, logo: 'positivo', codigo_formato: 'FIC-BQ', version_formato: '02', fecha_aprobacion: '2026-12-04' } })
  const pb = await s.ADMIN_C.rpc('publicar_version', { p_version: nb.data })
  if (pb.error) throw new Error(pb.error.message)
  version = (await s.ADMIN_C.from('plantillas_versiones').select('id, estado, receta').eq('id', nb.data).single()).data
}
comprobar('La versión de la empresa pide el resultado y las conclusiones como obligatorios', ['BQ-R00', 'BQ-R01'].every((k) => version.receta.secciones.flatMap((x) => x.puntos).find((q) => q.clave === k)?.obligatorio === true))
comprobar('La copia del formato trae su Excel de registro', ((await s.ADMIN_C.from('plantillas_excel').select('plantilla_id').eq('plantilla_id', plantilla.id)).data ?? []).length === 1)
const activo = async (codigo) => {
  const r = await s.ADMIN_C.rpc('guardar_activo', { p_empresa: D, p_id: null, p_datos: { tipo_id: plantilla.tipo_activo_id, codigo, sede_id: S1, datos: {} } })
  if (r.error) throw new Error(r.error.message)
  return r.data
}
const B1 = await activo(`${SUF}1`)
const B2 = await activo(`${SUF}2`)

console.log('\n── 1. Lista del botiquín: quién puede y qué se acepta')
const poner = (n, a, id, d) => s[n].rpc('bot_guardar_insumo', { p_activo: a, p_id: id, p_datos: d })
let r = await poner('ADMSEDE_C1', B1, null, { nombre: 'Gasas estériles', cantidad: 10, vence: mesTexto(12) })
comprobar('El admin de la sede agrega un medicamento', !r.error, r.error?.message)
const GASAS = r.data
r = await poner('ADMSEDE_C1', B1, null, { nombre: 'Paracetamol 500 mg', cantidad: 20, vence: `15/${mesTexto(1)}` })
const PARA = r.data
comprobar('Con vencimiento de día, mes y año', !r.error, r.error?.message)
r = await poner('ADMSEDE_C1', B1, null, { nombre: 'Tijera punta roma', cantidad: 1, vence: 'No aplica' })
const TIJ = r.data
comprobar('Y uno que no vence', !r.error, r.error?.message)
comprobar('Un vencimiento mal escrito se rechaza', Boolean((await poner('ADMSEDE_C1', B1, null, { nombre: 'Alcohol', cantidad: 1, vence: '2027-01' })).error))
comprobar('Una cantidad negativa se rechaza', Boolean((await poner('ADMSEDE_C1', B1, null, { nombre: 'Alcohol', cantidad: -1, vence: '' })).error))
comprobar('Un nombre repetido se rechaza', Boolean((await poner('ADMSEDE_C1', B1, null, { nombre: 'gasas  estériles', cantidad: 5, vence: '' })).error))
comprobar('El gestor de la otra sede no lo cambia', NEGADO(await poner('GESTOR_C2', B1, null, { nombre: 'Alcohol', cantidad: 1, vence: '' })))
comprobar('Otra empresa no lo cambia', NEGADO(await poner('ADMIN_A', B1, null, { nombre: 'Alcohol', cantidad: 1, vence: '' })))
r = await poner('ADMSEDE_C1', null, GASAS, { nombre: 'Gasas estériles', cantidad: 12, vence: mesTexto(12) })
comprobar('Se cambia la cantidad necesaria', !r.error, r.error?.message)
r = await poner('ADMSEDE_C1', B1, null, { nombre: 'Venda elástica', cantidad: 2, vence: '' })
const VENDA = r.data
r = await s.ADMSEDE_C1.rpc('bot_quitar_insumo', { p_id: VENDA })
comprobar('Se quita un medicamento', !r.error, r.error?.message)
const lista1 = (await s.ADMSEDE_C1.from('bot_insumos').select('id, nombre, cantidad, vence').eq('activo_id', B1).eq('vigente', true)).data ?? []
comprobar('La lista queda con 3 y la cantidad nueva', lista1.length === 3 && lista1.find((x) => x.id === GASAS)?.cantidad === 12)
comprobar('«No aplica» y vacío se guardan como «No aplica»', lista1.find((x) => x.id === TIJ)?.vence === 'No aplica')
comprobar('Otra empresa no ve la lista', ((await s.ADMIN_A.from('bot_insumos').select('id').eq('activo_id', B1)).data ?? []).length === 0)
comprobar('El gestor de la otra sede no ve la lista', ((await s.GESTOR_C2.from('bot_insumos').select('id').eq('activo_id', B1)).data ?? []).length === 0)

console.log('\n── 2. Copiar la lista a otro botiquín')
r = await s.ADMSEDE_C1.rpc('bot_copiar_lista', { p_destino: B2, p_origen: B1 })
comprobar('Se copian los 3 medicamentos', !r.error && r.data === 3, r.error?.message ?? String(r.data))
r = await s.ADMSEDE_C1.rpc('bot_copiar_lista', { p_destino: B2, p_origen: B1 })
comprobar('Copiar otra vez no repite nada', !r.error && r.data === 0, r.error?.message ?? String(r.data))
comprobar('No se copia de un botiquín a sí mismo', Boolean((await s.ADMSEDE_C1.rpc('bot_copiar_lista', { p_destino: B1, p_origen: B1 })).error))
const hist = (await s.ADMSEDE_C1.from('bot_historial').select('accion').eq('activo_id', B1)).data ?? []
comprobar('El historial guarda agregar, cambiar y quitar', ['agregar', 'cambiar', 'quitar'].every((a) => hist.some((h) => h.accion === a)))

console.log('\n── 3. Inspección')
const fila = (id, nombre, nec, exi, vence, estado = 'si', accion = null, obs = null) => ({
  ...(id ? { 'BQ-ID': { valor: id } } : {}), 'BQ-NOMBRE': { valor: nombre }, 'BQ-NEC': { valor: nec }, 'BQ-EXI': { valor: exi },
  'BQ-VENCE': { valor: vence }, 'BQ-EST': { valor: estado, obs, accion },
})
const accion = { texto: 'Reponer en botiquín (ficticio)', responsable: ID.ADMSEDE_C1, plazo: '2026-12-31' }
const enviar = (filas, extra = {}) => llamarFuncion(s.ADMSEDE_C1, 'registrar-inspeccion', {
  modo: 'registrar', id: randomUUID(), version_id: version.id, sede_id: S1, activo_id: B1,
  activo_foto: { codigo: `${SUF}1`, numero: 1, subtipo: null, datos: {}, dotacion: {} },
  respuestas: { 'BQ-R00': { valor: 'Resultado de la prueba (ficticio)' }, 'BQ-R01': { valor: 'Prueba automática (ficticia)' } }, filas: { insumos: filas }, observacion: null, fecha: hoy,
  iniciada_en_equipo: new Date(Date.now() - 600000).toISOString(), cerrada_en_equipo: new Date().toISOString(), dispositivo: 'Prueba automática',
  archivos: [], firmantes: [], mi_firma: null, ...extra,
})
// Gasas: faltan 2 · Paracetamol: vence este mes o el próximo (por vencer) · Tijera: bien · nuevo: Alcohol agregado en la inspección.
let f = [fila(GASAS, 'Gasas estériles', 12, 10, mesTexto(12)), fila(PARA, 'Paracetamol 500 mg', 20, 20, `15/${mesTexto(1)}`), fila(TIJ, 'Tijera punta roma', 1, 1, 'No aplica')]
r = await enviar(f)
comprobar('Sin plan de acción para lo que falta o vence, no se recibe', r.estado === 422 && (r.datos?.faltan ?? []).length === 2, JSON.stringify(r.datos))
r = await enviar([fila(GASAS, 'Gasas estériles', 12, 12, mesTexto(12))], { respuestas: {} })
comprobar('Sin el resultado ni las conclusiones no se recibe', r.estado === 422 && (r.datos?.faltan ?? []).some((x) => x.startsWith('BQ-R00')) && (r.datos?.faltan ?? []).some((x) => x.startsWith('BQ-R01')), JSON.stringify(r.datos))
r = await enviar([fila(GASAS, 'Gasas estériles', 12, 12, mesTexto(12))], { respuestas: { 'BQ-R00': { valor: 'Bien' } } })
comprobar('Sin las conclusiones tampoco', r.estado === 422 && (r.datos?.faltan ?? []).some((x) => x.startsWith('BQ-R01')), JSON.stringify(r.datos))
r = await enviar([fila(GASAS, 'Gasas estériles', 12, 12, '13/2026')])
comprobar('Un vencimiento mal escrito no se recibe', r.estado === 422, JSON.stringify(r.datos))
f = [
  fila(GASAS, 'Gasas estériles', 12, 10, mesTexto(12), 'si', accion),
  fila(PARA, 'Paracetamol 500 mg', 20, 20, mesTexto(9)), // repuesto: vence más adelante (ya no por vencer)
  fila(TIJ, 'Tijera punta roma', 1, 1, 'No aplica', 'no', accion, 'Oxidada (ficticio)'),
  fila(null, 'Alcohol 70°', 1, 1, mesTexto(10)),
]
r = await enviar(f)
comprobar('Con los planes de acción, la inspección se recibe', r.estado === 200, JSON.stringify(r.datos))
const INSP = r.datos?.id
const insp = (await s.ADMSEDE_C1.from('inspecciones').select('resultado, filas, hallazgos').eq('id', INSP).single()).data
comprobar('Resultado «No conforme»', insp?.resultado === 'No conforme', insp?.resultado)
comprobar('2 planes de acción: faltante y X del inspector', (insp?.hallazgos ?? []).length === 2, JSON.stringify(insp?.hallazgos))
const planes = (await s.ADMSEDE_C1.from('hallazgos').select('texto, responsable_id, plazo').eq('inspeccion_id', INSP)).data ?? []
comprobar('Los planes llegan a Gestión de planes de acción con responsable y plazo', planes.length === 2 && planes.every((p) => p.responsable_id === ID.ADMSEDE_C1 && p.plazo), JSON.stringify(planes))
const lista2 = (await s.ADMSEDE_C1.from('bot_insumos').select('id, nombre, vence').eq('activo_id', B1).eq('vigente', true)).data ?? []
comprobar('El vencimiento repuesto queda en la lista', lista2.find((x) => x.id === PARA)?.vence === mesTexto(9))
comprobar('El medicamento agregado en la inspección queda en la lista', lista2.some((x) => x.nombre === 'Alcohol 70°'))
const rep = (await s.ADMSEDE_C1.from('bot_historial').select('accion, inspeccion_id').eq('activo_id', B1).eq('inspeccion_id', INSP)).data ?? []
comprobar('El historial dice que se repuso y agregó en esa inspección', rep.some((h) => h.accion === 'reponer') && rep.some((h) => h.accion === 'agregar'))

console.log('\n── 4. Trazabilidad: la inspección guarda la lista de ese día')
await poner('ADMSEDE_C1', null, GASAS, { nombre: 'Gasas estériles', cantidad: 30, vence: mesTexto(14) })
const guardada = (await s.ADMSEDE_C1.from('inspecciones').select('filas').eq('id', INSP).single()).data
const g = guardada?.filas?.insumos?.find((x) => x['BQ-ID']?.valor === GASAS)
comprobar('Cambiar la lista después no cambia lo inspeccionado', g?.['BQ-NEC']?.valor === 12 && g?.['BQ-EXI']?.valor === 10)
r = await enviar([fila(PARA, 'Paracetamol 500 mg', 20, 20, mesTexto(9)), fila(VENDA, 'Venda elástica', 2, 2, 'No aplica')])
const lista3 = (await s.ADMSEDE_C1.from('bot_insumos').select('id').eq('activo_id', B1).eq('vigente', true)).data ?? []
comprobar('Un medicamento quitado no vuelve por una inspección', r.estado === 200 && !lista3.some((x) => x.id === VENDA), JSON.stringify(r.datos))

console.log('\n── 5. Limpieza')
for (const b of [B1, B2]) await s.ADMIN_C.rpc('dar_baja_activo', { p_id: b, p_fecha: hoy, p_motivo: 'Prueba automática (ficticia)' })
comprobar('Un botiquín dado de baja ya no se cambia', NEGADO(await poner('ADMSEDE_C1', B1, null, { nombre: 'Algodón', cantidad: 1, vence: '' })))

resumen()
