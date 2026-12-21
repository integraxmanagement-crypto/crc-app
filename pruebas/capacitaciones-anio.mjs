// Prueba de Capacitaciones: año del tema y copia de un examen a otro año (19/12/2026). Solo cuentas y datos FICTICIOS de crc-dev.
// Comprueba: el año por defecto y el año elegido; que la copia trae las mismas preguntas y respuestas, queda inactiva y sin intentos;
// que editar la copia no cambia el original; quién puede copiar; y que el año no válido se rechaza.
// Cada corrida crea temas ficticios nuevos con un sufijo. No cambia contraseñas.
// Uso: node pruebas/capacitaciones-anio.mjs
import { randomInt } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { comprobar, ingresarComo, resultados, resumen } from './comun.mjs'

const NO_AUTORIZADO = (r) => r.error?.code === '42501' || /No autorizado|permission denied/i.test(r.error?.message ?? '')
const SUF = String(randomInt(10000, 99999))
const s = {}
for (const n of ['ADMIN_A', 'GESTOR_A', 'USUARIO_A2', 'ADMIN_B']) {
  const { c, error } = await ingresarComo(n)
  if (error) throw new Error(`${n} no pudo ingresar: ${error.message}`)
  s[n] = c
}
await s.ADMIN_A.rpc('cap_preparar')
const A = (await s.ADMIN_A.rpc('mi_perfil')).data.vinculo.empresa_id
const SEDE_A = (await s.GESTOR_A.rpc('mi_perfil')).data.sedes[0]?.id
const grupo = ((await s.ADMIN_A.from('cap_grupos').select('id, nombre').eq('empresa_id', A)).data ?? []).find((g) => g.nombre === 'De ley')?.id
const preguntas = () => [
  { tipo: 'vf', enunciado: 'El extintor PQS sirve para fuego A, B y C (ficticio)', puntaje: 8, clave: true },
  { tipo: 'multiple', enunciado: '¿Qué EPP es obligatorio en altura? (ficticio)', puntaje: 12,
    opciones: [{ id: 'a', texto: 'Arnés' }, { id: 'b', texto: 'Sandalias' }, { id: 'c', texto: 'Línea de vida' }], clave: ['a', 'c'] },
]
const tema = (extra = {}) => ({
  titulo: `Examen de año CAP ${SUF}`, descripcion: 'Tema de prueba (ficticio)', grupo_id: grupo, sede_id: null, con_video: false, video_url: '',
  obligatorio: true, nota_minima: 14, vigencia_meses: 12, alcance: { tipo: 'todos' }, preguntas: preguntas(), ...extra,
})
const hoy = new Date().getFullYear()
const leerT = async (id) => (await s.ADMIN_A.from('cap_temas').select('*').eq('id', id).single()).data
const leerP = async (id) => (await s.ADMIN_A.from('cap_preguntas').select('orden, tipo, enunciado, opciones, clave, puntaje, opcional').eq('tema_id', id).order('orden')).data

console.log('\n── Año del tema')
const base = await s.ADMIN_A.rpc('cap_guardar_tema', { p_id: null, p_datos: tema() })
comprobar('Un tema sin año toma el año actual', !base.error && (await leerT(base.data)).anio === hoy, base.error?.message)
const t27 = await s.ADMIN_A.rpc('cap_guardar_tema', { p_id: null, p_datos: tema({ titulo: `Examen 2027 CAP ${SUF}`, anio: 2027 }) })
comprobar('Un tema con año 2027 queda en 2027', !t27.error && (await leerT(t27.data)).anio === 2027, t27.error?.message)
comprobar('Un año no válido se rechaza', /año/i.test((await s.ADMIN_A.rpc('cap_guardar_tema', { p_id: null, p_datos: tema({ anio: 1999 }) })).error?.message ?? ''))
const ed = await s.ADMIN_A.rpc('cap_guardar_tema', { p_id: t27.data, p_datos: tema({ titulo: `Examen 2027 editado CAP ${SUF}` }) })
comprobar('Editar sin enviar año conserva el año', !ed.error && (await leerT(t27.data)).anio === 2027, ed.error?.message)

console.log('\n── Copiar un examen a otro año')
const c = await s.ADMIN_A.rpc('cap_copiar_tema', { p_tema: base.data, p_anio: hoy + 1 })
comprobar('El administrador copia un tema al año siguiente', !c.error && !!c.data, c.error?.message)
const copia = c.data ? await leerT(c.data) : null
const orig = await leerT(base.data)
comprobar('La copia queda en el año elegido, inactiva y con otro id', copia?.anio === hoy + 1 && copia.estado === 'inactivo' && copia.id !== orig.id)
comprobar('La copia conserva título, grupo, nota mínima, vigencia y alcance', copia?.titulo === orig.titulo && copia.grupo_id === orig.grupo_id && Number(copia.nota_minima) === Number(orig.nota_minima) && copia.vigencia_meses === orig.vigencia_meses && copia.alcance_tipo === orig.alcance_tipo)
const pO = await leerP(base.data)
const pC = c.data ? await leerP(c.data) : []
comprobar('La copia trae las mismas preguntas, respuestas correctas y puntajes', JSON.stringify(pO) === JSON.stringify(pC) && pC.length === 2)
comprobar('La copia no tiene intentos', ((await s.ADMIN_A.from('cap_intentos').select('id').eq('tema_id', c.data)).data ?? []).length === 0)
const mod = await s.ADMIN_A.rpc('cap_guardar_tema', { p_id: c.data, p_datos: tema({ anio: hoy + 1, preguntas: [...preguntas(), { tipo: 'vf', enunciado: 'Pregunta nueva solo en la copia (ficticio)', puntaje: 0, opcional: true, clave: false }] }) })
comprobar('La copia se puede modificar (agregar una pregunta)', !mod.error && (await leerP(c.data)).length === 3, mod.error?.message)
comprobar('Modificar la copia no cambia el original', (await leerP(base.data)).length === 2 && (await leerT(base.data)).anio === hoy)
comprobar('Se puede copiar al mismo año otra vez (otra copia)', !(await s.ADMIN_A.rpc('cap_copiar_tema', { p_tema: base.data, p_anio: hoy + 1 })).error)
comprobar('Un año no válido no copia', /año/i.test((await s.ADMIN_A.rpc('cap_copiar_tema', { p_tema: base.data, p_anio: 1999 })).error?.message ?? ''))

console.log('\n── Quién puede copiar')
comprobar('Un usuario no copia', NO_AUTORIZADO(await s.USUARIO_A2.rpc('cap_copiar_tema', { p_tema: base.data, p_anio: hoy + 1 })))
comprobar('Un gestor no copia un tema de toda la empresa', NO_AUTORIZADO(await s.GESTOR_A.rpc('cap_copiar_tema', { p_tema: base.data, p_anio: hoy + 1 })))
comprobar('Otra empresa no copia un tema ajeno', NO_AUTORIZADO(await s.ADMIN_B.rpc('cap_copiar_tema', { p_tema: base.data, p_anio: hoy + 1 })))
const ts = await s.GESTOR_A.rpc('cap_guardar_tema', { p_id: null, p_datos: tema({ titulo: `Tema de sede año CAP ${SUF}`, sede_id: SEDE_A }) })
const cs = await s.GESTOR_A.rpc('cap_copiar_tema', { p_tema: ts.data, p_anio: hoy + 1 })
comprobar('Un gestor copia un tema de su sede y la copia queda en su sede', !cs.error && (await leerT(cs.data)).sede_id === SEDE_A, cs.error?.message)
comprobar('No se puede copiar un tema que no existe', NO_AUTORIZADO(await s.ADMIN_A.rpc('cap_copiar_tema', { p_tema: '00000000-0000-0000-0000-000000000000', p_anio: hoy + 1 })))
comprobar('No se puede llamar sin sesión', ((await (await import('./comun.mjs')).cliente().rpc('cap_copiar_tema', { p_tema: base.data, p_anio: hoy + 1 })).error) != null)

const fallas = resumen()
const lineas = ['# Prueba de Capacitaciones · año y copia de exámenes', '', `Fecha: ${new Date().toISOString()} · Base: crc-dev · Datos FICTICIOS · **${resultados.length - fallas} de ${resultados.length} correctas**`, '']
for (const r of resultados) lineas.push(`- ${r.paso ? '✅' : '❌'} ${r.nombre}${r.detalle && !r.paso ? ` — ${r.detalle}` : ''}`)
mkdirSync(new URL('./resultados/', import.meta.url), { recursive: true })
writeFileSync(new URL('./resultados/capacitaciones-anio.md', import.meta.url), lineas.join('\n') + '\n')
console.log('Informe: pruebas/resultados/capacitaciones-anio.md')
process.exit(fallas ? 1 : 0)
