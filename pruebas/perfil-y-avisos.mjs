// Prueba del caché (16/11/2026). Solo cuentas y datos FICTICIOS de crc-dev. No cambia nada en la base.
// Comprueba que:
//  1. «mi_perfil» (una llamada) dice lo mismo que las 6 consultas que reemplaza, para cada tipo de cuenta.
//  2. «mis_avisos» (una llamada) da los mismos números que las consultas de la campana.
//  3. Sin sesión no se puede llamar a ninguna de las dos.
//  4. La memoria corta de listas (src/cache.ts) entrega copias, se refresca, vence y se borra cuando toca.
// Uso: node pruebas/perfil-y-avisos.mjs
import { cliente, comprobar, ingresarComo, resumen } from './comun.mjs'

const seccion = (t) => console.log(`\n── ${t}`)
// Compara sin importar el orden de los campos (el servidor los devuelve en orden alfabético).
const ordenado = (x) => (Array.isArray(x) ? x.map(ordenado) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, ordenado(x[k])])) : x)
const igual = (a, b) => JSON.stringify(ordenado(a)) === JSON.stringify(ordenado(b))

// Lo que hacía la app antes: 6 consultas (más una para las sedes del administrador general).
async function perfilAntes(c, id) {
  const [persona, vinculo, dueno, misSedes, misPermisos, vencida] = await Promise.all([
    c.from('personas').select('apellidos_nombres, numero_documento, debe_cambiar_contrasena').eq('id', id).maybeSingle(),
    c.from('vinculos').select('puesto, area, empresa_id, rol, empresas(razon_social), roles(nombre)').eq('persona_id', id).eq('estado', 'activo').maybeSingle(),
    c.from('duenos_plataforma').select('persona_id').eq('persona_id', id).maybeSingle(),
    c.from('vinculos_sedes').select('sedes(id, nombre, activa), vinculos!inner(persona_id, estado)').eq('vinculos.persona_id', id).eq('vinculos.estado', 'activo'),
    c.rpc('mis_permisos'),
    c.rpc('contrasena_vencida'),
  ])
  const error = persona.error || vinculo.error || dueno.error || misSedes.error || misPermisos.error || vencida.error
  if (error) throw new Error(error.message)
  const v = vinculo.data
  let sedes = (misSedes.data ?? []).flatMap((x) => (x.sedes?.activa ? [{ id: x.sedes.id, nombre: x.sedes.nombre }] : []))
  if (v?.rol === 'admin_empresa') sedes = (await c.from('sedes').select('id, nombre').eq('empresa_id', v.empresa_id).eq('activa', true)).data
  return {
    apellidos_nombres: persona.data.apellidos_nombres,
    numero_documento: persona.data.numero_documento,
    debe_cambiar_contrasena: persona.data.debe_cambiar_contrasena,
    contrasena_vencida: vencida.data === true,
    es_dueno: Boolean(dueno.data),
    vinculo: v ? { puesto: v.puesto, area: v.area, empresa_id: v.empresa_id, rol: v.rol, empresa: v.empresas?.razon_social ?? null, rol_nombre: v.roles?.nombre ?? null } : null,
    sedes: sedes.map((s) => s.id).sort(),
    permisos: [...(misPermisos.data ?? [])].sort(),
  }
}

// Lo que hacía la campana antes: una consulta por cada número.
async function avisosAntes(c, id, perfil) {
  const cuenta = async (q) => {
    const r = await q
    if (r.error) throw new Error(r.error.message)
    return r.count ?? 0
  }
  const resuelve = perfil.permisos.includes('solicitudes.resolver')
  const solicita = perfil.vinculo?.rol === 'gestor'
  const hallazgos = await cuenta(c.from('hallazgos').select('id', { count: 'exact', head: true }).eq('responsable_id', id).in('estado', ['abierto', 'en_proceso']))
  const f = await c.from('firmas').select('id, inspecciones(estado)').eq('persona_id', id).eq('estado', 'pendiente')
  if (f.error) throw new Error(f.error.message)
  const firmas = f.data.filter((x) => x.inspecciones?.estado === 'cerrada').length
  let solicitudes = 0
  if (resuelve || solicita) {
    solicitudes += await cuenta(c.from('solicitudes_cambio').select('id', { count: 'exact', head: true }).eq('solicitado_por', id).in('estado', ['aprobada', 'denegada']).eq('visto_solicitante', false))
    if (resuelve) {
      solicitudes += await cuenta(c.from('solicitudes_cambio').select('id', { count: 'exact', head: true }).eq('estado', 'pendiente').neq('solicitado_por', id))
      solicitudes += await cuenta(c.from('solicitudes_cambio').select('id', { count: 'exact', head: true }).eq('estado', 'comunicada').not('vistos', 'cs', `{${id}}`))
    }
  }
  return { hallazgos, firmas, solicitudes }
}

seccion('1 y 2. Perfil y avisos: una llamada dice lo mismo que las consultas de antes')
const CUENTAS = ['DUENO', 'ADMIN_A', 'GESTOR_A', 'USUARIO_A2', 'ADMIN_B', 'GESTOR_B', 'ADMIN_C', 'ADMSEDE_C1', 'ADMSEDE_C2', 'GESTOR_C2', 'USUARIO_C1', 'GESTOR_C12']
let probadas = 0
for (const n of CUENTAS) {
  const { c, error } = await ingresarComo(n)
  if (error || !c) {
    console.log(`   (se omite ${n}: no pudo ingresar)`)
    continue
  }
  probadas += 1
  const id = (await c.auth.getUser()).data.user.id
  const antes = await perfilAntes(c, id)
  const r = await c.rpc('mi_perfil')
  const ahora = r.data ? { ...r.data, sedes: (r.data.sedes ?? []).map((s) => s.id).sort(), permisos: [...(r.data.permisos ?? [])].sort() } : null
  comprobar(`${n}: el perfil en una llamada es igual al de antes`, !r.error && igual(antes, ahora), r.error?.message ?? (igual(antes, ahora) ? `${antes.sedes.length} sedes, ${antes.permisos.length} permisos` : `antes ${JSON.stringify(antes)} · ahora ${JSON.stringify(ahora)}`))
  const a = await c.rpc('mis_avisos')
  const esperado = await avisosAntes(c, id, antes)
  comprobar(`${n}: los avisos en una llamada son iguales a los de antes`, !a.error && igual(esperado, { hallazgos: a.data?.hallazgos, firmas: a.data?.firmas, solicitudes: a.data?.solicitudes }), a.error?.message ?? JSON.stringify({ esperado, recibido: a.data }))
}
comprobar('Se probaron al menos 8 tipos de cuenta', probadas >= 8, `${probadas}`)

seccion('3. Sin sesión')
const anon = cliente()
const p0 = await anon.rpc('mi_perfil')
const a0 = await anon.rpc('mis_avisos')
comprobar('Sin sesión no se puede pedir el perfil', Boolean(p0.error) || p0.data === null, p0.error?.message ?? JSON.stringify(p0.data))
comprobar('Sin sesión no se pueden pedir los avisos', Boolean(a0.error), a0.error?.message ?? JSON.stringify(a0.data))

seccion('4. Memoria corta de listas')
const { conMemoria, olvidarTodo } = await import('../src/cache.ts')
const ahoraReal = Date.now
let reloj = ahoraReal()
Date.now = () => reloj
let llamadas = 0
const traer = async () => ({ n: ++llamadas, lista: [3, 1, 2] })
const v1 = await conMemoria('k', traer)
const v2 = await conMemoria('k', traer)
comprobar('La segunda lectura no vuelve al servidor', llamadas === 1 && v2.n === 1)
v2.lista.sort()
const v3 = await conMemoria('k', traer)
comprobar('Se entrega una copia: ordenarla no cambia lo guardado', igual(v3.lista, [3, 1, 2]) && v1 !== v2)
reloj += 60_000
const v4 = await conMemoria('k', traer)
await new Promise((r) => setTimeout(r, 10))
comprobar('Pasados 30 segundos entrega lo guardado y refresca por detrás', v4.n === 1 && llamadas === 2)
comprobar('La siguiente lectura ya trae lo refrescado', (await conMemoria('k', traer)).n === 2 && llamadas === 2)
reloj += 6 * 60_000
comprobar('Pasados 5 minutos espera el dato nuevo', (await conMemoria('k', traer)).n === 3)
olvidarTodo()
comprobar('Al borrar la memoria (guardar algo, cerrar sesión) se lee de nuevo', (await conMemoria('k', traer)).n === 4)
// Una lectura en curso cuando se borra la memoria no deja guardado el dato viejo.
let soltar
const lenta = () => new Promise((r) => (soltar = () => r({ n: ++llamadas })))
const enCurso = conMemoria('lenta', lenta)
olvidarTodo()
soltar()
await enCurso
const antesDe = llamadas
soltar = null
const otra = conMemoria('lenta', lenta)
await new Promise((r) => setTimeout(r, 5))
comprobar('Una lectura empezada antes de un cambio no queda en memoria', typeof soltar === 'function')
soltar?.()
await otra
// Un fallo no se guarda.
let falla = true
const aVeces = async () => {
  if (falla) throw new Error('sin señal')
  return 'bien'
}
const e1 = await conMemoria('f', aVeces).then(() => null, (e) => e.message)
falla = false
comprobar('Un fallo no se guarda: el siguiente intento vuelve a pedir', e1 === 'sin señal' && (await conMemoria('f', aVeces)) === 'bien', `${antesDe}`)
Date.now = ahoraReal

process.exit(resumen() === 0 ? 0 : 1)
