// Prueba de carga (punto 4, autorizada por el dueño el 16/11/2026). Solo crc-dev y solo cuentas y datos FICTICIOS.
// Simula personas usando la app a la vez, por escalones (10, 25, 50, 100), y mide cuánto tarda cada cosa y cuántas fallan.
// Cada persona simulada: abre la app (perfil + campana), recorre pantallas (inspecciones, planes de acción, PASST, listas,
// condiciones) con pausas de 1 a 3 segundos, y los gestores además registran inspecciones ficticias (dejan registros «CARGA»).
// Para no chocar con el límite de ingresos, se ingresa UNA vez por cuenta ficticia y las personas simuladas comparten esas sesiones.
// Si un escalón pasa de 5 % de errores, no se sube al siguiente.
// Uso: node pruebas/prueba-de-carga.mjs [escalones] [segundos]     p. ej.  node pruebas/prueba-de-carga.mjs 5 30
import { randomInt, randomUUID } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { CLAVE_PUBLICA, URL, ingresarComo } from './comun.mjs'

const ESCALONES = (process.argv[2] ?? '10,25,50,100').split(',').map(Number)
const SEGUNDOS = Number(process.argv[3] ?? 90)
const TOPE_ERRORES = 0.05
const HOY = new Date(Date.now() - 5 * 3600_000).toISOString().slice(0, 10)
const SUFIJO = String(randomInt(10000, 99999))
const esperar = (ms) => new Promise((r) => setTimeout(r, ms))

// ───── Sesiones: una por cuenta ficticia ─────
const NOMBRES = ['ADMIN_A', 'GESTOR_A', 'USUARIO_A2', 'ADMIN_B', 'GESTOR_B', 'ADMIN_C', 'ADMSEDE_C1', 'ADMSEDE_C2', 'GESTOR_C2', 'USUARIO_C1', 'GESTOR_C12']
const sesiones = []
for (const n of NOMBRES) {
  const { c, error } = await ingresarComo(n)
  if (error) {
    console.log(`(se omite ${n}: no pudo ingresar)`)
    continue
  }
  const { data } = await c.auth.getSession()
  const perfil = (await c.rpc('mi_perfil')).data
  sesiones.push({ nombre: n, c, token: data.session.access_token, id: data.session.user.id, empresa: perfil?.vinculo?.empresa_id, sedes: (perfil?.sedes ?? []).map((s) => s.id), rol: perfil?.vinculo?.rol })
}
if (sesiones.length < 6) throw new Error('No ingresaron suficientes cuentas ficticias para la prueba')

// ───── Preparación: un formato y un equipo ficticios para las inspecciones de la prueba ─────
const admin = sesiones.find((s) => s.nombre === 'ADMIN_A')
const gestor = sesiones.find((s) => s.nombre === 'GESTOR_A')
let escritura = null
if (admin && gestor) {
  const punto = (clave, texto) => ({ clave, texto, tipo: 'cumple', obligatorio: true, critico: false, hallazgo: 'no_cumple', obs_si_no_cumple: false, foto_si_no_cumple: false, pide_accion: false })
  const receta = {
    version: 1,
    secciones: [{ clave: 'general', titulo: 'Revisión (ficticia)', puntos: [punto('CAR-01', 'Señal visible (ficticio)'), punto('CAR-02', 'Acceso libre (ficticio)'), punto('CAR-03', 'Batería cargada (ficticio)')] }],
    firmas: [{ clave: 'inspector', titulo: 'Inspector', obligatoria: true, externo: false, minimo: 1 }],
    reglas: [{ tipo: 'x_en', etiqueta: 'Con observaciones', alcance: 'todos' }],
    resultado_defecto: 'Conforme', puntaje: false, na_favorable: true, hallazgo_vencimiento: false, observacion_general: true,
  }
  const paso = async (que, promesa) => {
    const r = await promesa
    if (r.error) throw new Error(`Preparación (${que}): ${r.error.message}`)
    return r.data
  }
  const A = admin.empresa
  const sede = admin.sedes[0]
  const tipo = await paso('tipo', admin.c.rpc('guardar_tipo_activo', { p_empresa: A, p_id: null, p_datos: { nombre: `Equipo ficticio CARGA ${SUFIJO}`, subtipos: [] } }))
  const plantilla = await paso('formato', admin.c.rpc('nueva_plantilla', { p_empresa: A, p_datos: { nombre: `CARGA ficticio ${SUFIJO}`, aplica_a: 'activo', tipo_activo_id: tipo, frecuencia: 'mensual' } }))
  const version = (await paso('versión', admin.c.from('plantillas_versiones').select('id').eq('plantilla_id', plantilla).single())).id
  await paso('borrador', admin.c.rpc('guardar_borrador', { p_version: version, p_datos: { receta, codigo_formato: `FIC-CAR-${SUFIJO}`, version_formato: '01', fecha_aprobacion: HOY, logo: 'ninguno' } }))
  await paso('publicar', admin.c.rpc('publicar_version', { p_version: version }))
  const equipo = await paso('equipo', admin.c.rpc('guardar_activo', { p_empresa: A, p_id: null, p_datos: { tipo_id: tipo, codigo: `CAR-${SUFIJO}`, sede_id: sede } }))
  escritura = { version, sede, equipo }
  console.log(`Preparación lista: formato y equipo ficticios «CARGA ${SUFIJO}».`)
}

// ───── Medición ─────
let medidas = []
async function pedir(operacion, s, ruta, cuerpo) {
  const t0 = performance.now()
  let ok = false
  let estado = 0
  let datos = null
  try {
    const r = await fetch(`${URL}${ruta}`, {
      method: cuerpo === undefined ? 'GET' : 'POST',
      headers: { apikey: CLAVE_PUBLICA, Authorization: `Bearer ${s.token}`, ...(cuerpo === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
      signal: AbortSignal.timeout(30_000),
    })
    estado = r.status
    datos = await r.json().catch(() => null)
    ok = r.ok
  } catch (e) {
    estado = e?.name === 'TimeoutError' ? -1 : 0
  }
  medidas.push({ operacion, ms: performance.now() - t0, ok, estado, detalle: ok ? '' : String(datos?.message ?? datos?.error ?? '').slice(0, 80) })
  return ok ? datos : null
}

// ───── Lo que hace una persona simulada ─────
const pantallas = {
  async abrir(s) {
    await Promise.all([pedir('Abrir la app: perfil', s, '/rest/v1/rpc/mi_perfil', {}), pedir('Abrir la app: campana', s, '/rest/v1/rpc/mis_avisos', {})])
  },
  async inspecciones(s) {
    await pedir('Lista de inspecciones', s, '/rest/v1/inspecciones?select=id,numero,fecha,estado,plantilla_id,sede_id,plantillas(nombre)&order=fecha.desc&limit=50')
  },
  async hallazgos(s) {
    await pedir('Lista de planes de acción', s, '/rest/v1/hallazgos?select=*,plantillas(nombre),sedes(nombre)&order=creado_en.desc&limit=100')
  },
  async passt(s) {
    const programas = await pedir('PASST: programas', s, '/rest/v1/passt_programas?select=*,sedes(nombre)&limit=20')
    const p = programas?.[randomInt(0, Math.max(1, programas.length))]
    if (p) await pedir('PASST: actividades de un programa', s, `/rest/v1/passt_nodos?programa_id=eq.${p.id}&limit=1000`)
  },
  async listas(s) {
    if (!s.empresa) return
    await Promise.all([
      pedir('Listas: sedes', s, `/rest/v1/sedes?select=id,nombre&empresa_id=eq.${s.empresa}&activa=eq.true`),
      pedir('Listas: áreas', s, `/rest/v1/unidades?select=id,nombre,vigente,nivel,padre_id&empresa_id=eq.${s.empresa}`),
      pedir('Listas: formatos', s, `/rest/v1/plantillas?select=id,nombre,vigente&empresa_id=eq.${s.empresa}`),
      pedir('Listas: personas', s, '/rest/v1/rpc/personas_de_mi_empresa', {}),
    ])
  },
  async condiciones(s) {
    if (!s.sedes.length) return
    await pedir('Matriz de condiciones', s, `/rest/v1/condiciones?select=id,sede_id,fecha_hallazgo,fecha_programada,fecha_cierre,datos,borrador&sede_id=eq.${s.sedes[0]}&matriz=eq.condiciones&limit=300`)
  },
  async firmas(s) {
    await pedir('Mis firmas pendientes', s, `/rest/v1/firmas?select=*,inspecciones(numero,fecha,estado)&persona_id=eq.${s.id}&estado=eq.pendiente&limit=200`)
  },
  async registrar(s) {
    await pedir('GUARDAR: registrar una inspección', s, '/functions/v1/registrar-inspeccion', {
      modo: 'registrar', id: randomUUID(), version_id: escritura.version, sede_id: escritura.sede, activo_id: escritura.equipo, fecha: HOY, cerrada_en_equipo: new Date().toISOString(), archivos: [],
      // Una de cada cuatro sale con una X: nace un plan de acción (lo más pesado que hace el servidor al guardar).
      respuestas: { 'CAR-01': { valor: randomInt(0, 4) === 0 ? 'no' : 'si' }, 'CAR-02': { valor: 'si' }, 'CAR-03': { valor: 'si' } },
      firmantes: [{ rol_clave: 'inspector', rol_titulo: 'Inspector', persona_id: s.id }],
    })
  },
}
const LECTURAS = ['inspecciones', 'inspecciones', 'hallazgos', 'hallazgos', 'passt', 'listas', 'condiciones', 'firmas']

async function persona(s, hasta, arranque) {
  await esperar(arranque)
  await pantallas.abrir(s)
  while (Date.now() < hasta) {
    await esperar(randomInt(1000, 3000))
    if (Date.now() >= hasta) break
    // Los gestores de la empresa A registran una inspección en 1 de cada 6 acciones.
    if (escritura && s.nombre === 'GESTOR_A' && randomInt(0, 6) === 0) await pantallas.registrar(s)
    else await pantallas[LECTURAS[randomInt(0, LECTURAS.length)]](s)
  }
}

// ───── Escalones ─────
const pct = (orden, p) => orden[Math.min(orden.length - 1, Math.floor((orden.length * p) / 100))] ?? 0
function resumir(lista) {
  const ms = lista.map((m) => m.ms).sort((a, b) => a - b)
  const fallas = lista.filter((m) => !m.ok)
  return { n: lista.length, fallas: fallas.length, p50: Math.round(pct(ms, 50)), p95: Math.round(pct(ms, 95)), max: Math.round(ms.at(-1) ?? 0) }
}
const informe = []
for (const n of ESCALONES) {
  medidas = []
  const t0 = Date.now()
  const hasta = t0 + SEGUNDOS * 1000
  console.log(`\n── ${n} personas a la vez, ${SEGUNDOS} segundos`)
  // Las personas entran repartidas en los primeros 10 segundos y se reparten entre las cuentas ficticias.
  await Promise.all(Array.from({ length: n }, (_, i) => persona(sesiones[i % sesiones.length], hasta, Math.floor((i / n) * Math.min(10_000, SEGUNDOS * 250)))))
  const dur = (Date.now() - t0) / 1000
  const total = resumir(medidas)
  const porOperacion = [...new Set(medidas.map((m) => m.operacion))].sort().map((o) => ({ operacion: o, ...resumir(medidas.filter((m) => m.operacion === o)) }))
  const errores = {}
  for (const m of medidas.filter((x) => !x.ok)) {
    const k = `${m.operacion} · ${m.estado === -1 ? 'sin respuesta en 30 s' : m.estado === 0 ? 'fallo de red' : `HTTP ${m.estado}`}${m.detalle ? ` · ${m.detalle}` : ''}`
    errores[k] = (errores[k] ?? 0) + 1
  }
  const tasa = total.n ? total.fallas / total.n : 1
  informe.push({ n, dur, total, porOperacion, errores, tasa })
  console.log(`   ${total.n} pedidos (${(total.n / dur).toFixed(1)} por segundo) · fallas ${total.fallas} (${(tasa * 100).toFixed(1)} %) · mitad en ${total.p50} ms · 95 % en ${total.p95} ms · el peor ${total.max} ms`)
  for (const o of porOperacion) console.log(`   ${o.operacion.padEnd(38)} ${String(o.n).padStart(5)} pedidos · fallas ${String(o.fallas).padStart(3)} · mitad ${String(o.p50).padStart(5)} ms · 95 % ${String(o.p95).padStart(5)} ms · peor ${String(o.max).padStart(6)} ms`)
  for (const [k, v] of Object.entries(errores)) console.log(`   ⚠ ${v} × ${k}`)
  if (tasa > TOPE_ERRORES) {
    console.log(`   Se detiene aquí: más de ${TOPE_ERRORES * 100} % de errores.`)
    break
  }
  await esperar(Math.min(15_000, SEGUNDOS * 200)) // respiro entre escalones
}

// ───── Informe ─────
const lineas = ['# Prueba de carga (punto 4)', '', `Fecha: ${new Date().toISOString()} · Base: crc-dev (plan gratuito) · Cuentas y datos FICTICIOS · ${sesiones.length} sesiones compartidas`, '',
  `Cada escalón duró ${SEGUNDOS} segundos. Cada persona simulada abre la app y recorre pantallas con pausas de 1 a 3 segundos; los gestores de la empresa A registran inspecciones ficticias «CARGA ${SUFIJO}».`, '']
for (const e of informe) {
  lineas.push(`## ${e.n} personas a la vez`, '', `${e.total.n} pedidos (${(e.total.n / e.dur).toFixed(1)} por segundo) · fallas: ${e.total.fallas} (${(e.tasa * 100).toFixed(1)} %) · la mitad en ${e.total.p50} ms o menos · 95 % en ${e.total.p95} ms o menos · el peor: ${e.total.max} ms`, '',
    '| Qué | Pedidos | Fallas | Mitad (ms) | 95 % (ms) | Peor (ms) |', '|---|---:|---:|---:|---:|---:|',
    ...e.porOperacion.map((o) => `| ${o.operacion} | ${o.n} | ${o.fallas} | ${o.p50} | ${o.p95} | ${o.max} |`), '')
  for (const [k, v] of Object.entries(e.errores)) lineas.push(`- ⚠ ${v} × ${k}`)
  if (Object.keys(e.errores).length) lineas.push('')
}
if (SEGUNDOS >= 60) {
  mkdirSync(new globalThis.URL('./resultados/', import.meta.url), { recursive: true })
  writeFileSync(new globalThis.URL('./resultados/prueba-de-carga.md', import.meta.url), lineas.join('\n'))
  console.log('\nInforme: pruebas/resultados/prueba-de-carga.md')
}
process.exit(0)
