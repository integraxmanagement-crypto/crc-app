// Prueba del programa anual (pedido del dueño, 03/12/2026): mes de inicio de la frecuencia (última semana de cada mes que toca) y
// motivo al final («Terminar cambios»). Solo cuentas y datos FICTICIOS de crc-dev (empresa A). Cada corrida crea dos programas
// ficticios de un año lejano. Uso: node pruebas/passt-mes-inicio.mjs
import { randomInt } from 'node:crypto'
import { semanasConMes } from '../src/inspecciones/periodos.ts'
import { comprobar, ingresarComo, resumen } from './comun.mjs'

const s = {}
for (const n of ['ADMIN_A', 'GESTOR_A']) {
  const { c, error } = await ingresarComo(n)
  if (error) throw new Error(`${n} no pudo ingresar: ${error.message}`)
  s[n] = c
}
const A = (await s.ADMIN_A.rpc('mi_perfil')).data.vinculo.empresa_id
const ANIO = randomInt(2040, 2099)
const SUF = String(randomInt(10000, 99999))

async function armar(seguimiento) {
  const c = await s.ADMIN_A.rpc('crear_programa', { p_empresa: A, p_datos: { anio: ANIO, nombre: `PASST mes de inicio ${SUF} (${seguimiento})`, seguimiento } })
  if (c.error) throw new Error(c.error.message)
  const P = c.data
  const og = ((await s.ADMIN_A.from('passt_nodos').select('id, tipo').eq('programa_id', P)).data ?? []).find((n) => n.tipo === 'objetivo_general')
  const nodo = (cl, datos, id = null) => cl.rpc('guardar_nodo', { p_programa: P, p_id: id, p_datos: datos })
  const oe = (await nodo(s.ADMIN_A, { tipo: 'objetivo_especifico', padre_id: og.id, texto: 'Objetivo ficticio' })).data
  const sec = (await nodo(s.ADMIN_A, { tipo: 'seccion', padre_id: oe, texto: 'Sección ficticia' })).data
  return { P, nodo, sec }
}
const semanas = semanasConMes(ANIO)
const programadas = async (act) =>
  ((await s.ADMIN_A.from('passt_semanas').select('semana').eq('actividad_id', act).eq('programada', true)).data ?? []).map((x) => x.semana).sort((a, b) => a - b)
// Lo esperado: por cada mes que toca, su última semana (o la primera, en un programa que se sigue por mes).
const esperado = (meses, ultima = true) => meses.map((m) => {
  const del = semanas.filter((w) => w.mes === m).map((w) => w.semana)
  return ultima ? Math.max(...del) : Math.min(...del)
})

console.log(`\n── 1. Mes de inicio (programa por semana, ${ANIO})`)
const sem = await armar('semana')
const t = await sem.nodo(s.ADMIN_A, { tipo: 'actividad', padre_id: sem.sec, texto: 'Inspección trimestral ficticia', frecuencia: 'trimestral', mes_inicio: 2 })
comprobar('Trimestral desde febrero: se programa en la última semana de feb, may, ago y nov', !t.error && JSON.stringify(await programadas(t.data)) === JSON.stringify(esperado([2, 5, 8, 11])), t.error?.message ?? JSON.stringify(await programadas(t.data)))
const t2 = await sem.nodo(s.ADMIN_A, { texto: 'Inspección trimestral ficticia', frecuencia: 'trimestral', mes_inicio: 3 }, t.data)
comprobar('Al cambiar a marzo se vuelve a programar: mar, jun, sep y dic', !t2.error && JSON.stringify(await programadas(t.data)) === JSON.stringify(esperado([3, 6, 9, 12])), t2.error?.message)
const m = await sem.nodo(s.ADMIN_A, { tipo: 'actividad', padre_id: sem.sec, texto: 'Revisión mensual ficticia', frecuencia: 'mensual' })
comprobar('Mensual sin mes de inicio: desde enero, la última semana de cada mes', !m.error && JSON.stringify(await programadas(m.data)) === JSON.stringify(esperado([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])), m.error?.message)
const w = await sem.nodo(s.ADMIN_A, { tipo: 'actividad', padre_id: sem.sec, texto: 'Charla semanal ficticia', frecuencia: 'semanal', mes_inicio: 5 })
comprobar('Semanal desde mayo: todas las semanas desde mayo', !w.error && JSON.stringify(await programadas(w.data)) === JSON.stringify(semanas.filter((x) => x.mes >= 5).map((x) => x.semana)), w.error?.message)
comprobar('Un mes 13 se rechaza', Boolean((await sem.nodo(s.ADMIN_A, { tipo: 'actividad', padre_id: sem.sec, texto: 'Mala', frecuencia: 'anual', mes_inicio: 13 })).error))
const g = await sem.nodo(s.GESTOR_A, { texto: 'Inspección trimestral ficticia', frecuencia: 'trimestral', mes_inicio: 4 }, t.data)
comprobar('El gestor no cambia el mes de inicio (lo define el administrador)', Boolean(g.error), g.error?.message)
comprobar('El mes de inicio queda guardado', ((await s.ADMIN_A.from('passt_nodos').select('mes_inicio').eq('id', t.data).single()).data?.mes_inicio) === 3)

console.log('\n── 2. Programa que se sigue por mes')
const mes = await armar('mes')
const a = await mes.nodo(s.ADMIN_A, { tipo: 'actividad', padre_id: mes.sec, texto: 'Semestral ficticia', frecuencia: 'semestral', mes_inicio: 4 })
comprobar('Semestral desde abril: abril y octubre (marcados en su mes)', !a.error && JSON.stringify(await programadas(a.data)) === JSON.stringify(esperado([4, 10], false)), a.error?.message)

console.log('\n── 3. Motivo al final')
const ap = await s.ADMIN_A.rpc('aprobar_programa', { p_id: sem.P })
comprobar('Se aprueba el programa', !ap.error, ap.error?.message)
const c1 = await sem.nodo(s.ADMIN_A, { texto: 'Revisión mensual ficticia (cambiada)', frecuencia: 'mensual' }, m.data)
const c2 = await s.ADMIN_A.rpc('programar_semana', { p_actividad: w.data, p_semana: 1, p_programada: true, p_motivo: null })
const pend = async () => ((await s.ADMIN_A.from('passt_historial').select('id').eq('programa_id', sem.P).eq('pendiente', true)).data ?? []).length
comprobar('Varios cambios sin motivo se guardan y quedan pendientes', !c1.error && !c2.error && (await pend()) === 2, c1.error?.message ?? c2.error?.message)
const pub = await s.ADMIN_A.rpc('doc_publicar_programa', { p_programa: sem.P, p_ruta: `${A}/x/00000000.pdf` })
comprobar('Con cambios sin motivo no se publica en Documentos', /sin motivo/i.test(pub.error?.message ?? ''), pub.error?.message)
const dm = await s.ADMIN_A.rpc('passt_dar_motivo', { p_programa: sem.P, p_motivo: 'Reprogramación ficticia de prueba' })
const conMotivo = ((await s.ADMIN_A.from('passt_historial').select('motivo').eq('programa_id', sem.P).eq('motivo', 'Reprogramación ficticia de prueba')).data ?? []).length
comprobar('Un solo motivo queda en los dos cambios', !dm.error && dm.data === 2 && conMotivo === 2 && (await pend()) === 0, dm.error?.message)

resumen()
