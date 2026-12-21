// Prueba de «Ver como» (20/12/2026). Solo cuentas FICTICIAS de crc-dev. El dueño de la plataforma (ficticio) abre una sesión de SOLO LECTURA
// como otra persona. Comprueba: quién puede abrirla; que se puede mirar; que NO se puede escribir (tablas, archivos, funciones del servidor);
// que el dueño sigue pudiendo escribir con su propia sesión; que la sesión de la persona real no se toca; que quedó anotada; y que
// ninguna tabla de public queda sin el seguro. No cambia contraseñas.
// Uso: node pruebas/ver-como.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import { PNG_FICTICIO, cliente, comprobar, ingresarComo, llamarFuncion, resultados, resumen } from './comun.mjs'

const s = {}
for (const n of ['DUENO', 'ADMIN_A', 'USUARIO_A2']) {
  const { c, error } = await ingresarComo(n)
  if (error) throw new Error(`${n} no pudo ingresar: ${error.message}`)
  s[n] = c
}
const id = async (n) => (await s[n].auth.getUser()).data.user.id
const ADMIN_A_ID = await id('ADMIN_A')
const DUENO_ID = await id('DUENO')
const A = (await s.ADMIN_A.rpc('mi_perfil')).data.vinculo.empresa_id

console.log('\n── Quién puede abrirla')
const noDueno = await llamarFuncion(s.ADMIN_A, 'ver-como', { persona_id: await id('USUARIO_A2') })
comprobar('Un administrador de empresa NO puede abrir «ver como»', noDueno.estado === 403, `estado ${noDueno.estado}`)
const aDueno = await llamarFuncion(s.DUENO, 'ver-como', { persona_id: DUENO_ID })
comprobar('Ni siquiera el dueño puede «ver como» otro dueño (o sí mismo)', aDueno.estado === 403, `estado ${aDueno.estado}`)
const mala = await llamarFuncion(s.DUENO, 'ver-como', { persona_id: 'no-es-un-id' })
comprobar('Un identificador mal escrito se rechaza', mala.estado === 400, `estado ${mala.estado}`)
const lista = await s.DUENO.rpc('ver_como_lista', { p_buscar: 'a' })
comprobar('La lista pide al menos 2 letras', !lista.error && lista.data.length === 0)
const lista2 = await s.DUENO.rpc('ver_como_lista', { p_buscar: 'ADMIN' })
comprobar('El dueño encuentra personas por nombre', !lista2.error, lista2.error?.message ?? `${lista2.data?.length} resultados`)
comprobar('La lista tapa el documento', (lista2.data ?? []).every((p) => /···/.test(p.documento) && !/^\w+ \d{5}/.test(p.documento)))
comprobar('La lista no trae dueños de la plataforma', !(lista2.data ?? []).some((p) => p.persona_id === DUENO_ID))
comprobar('Un administrador NO puede pedir la lista', (await s.ADMIN_A.rpc('ver_como_lista', { p_buscar: 'ADMIN' })).error?.code === '42501')

console.log('\n── Abrir la sesión')
const antes = (await s.ADMIN_A.auth.getSession()).data.session
const r = await llamarFuncion(s.DUENO, 'ver-como', { persona_id: ADMIN_A_ID })
comprobar('El dueño abre la vista como un administrador', r.estado === 200 && !!r.datos?.access_token, `estado ${r.estado} ${r.datos?.error ?? ''}`)
const v = cliente()
await v.auth.setSession({ access_token: r.datos.access_token, refresh_token: r.datos.refresh_token })
const miPerfil = (await v.rpc('mi_perfil')).data
comprobar('Se ve la app como esa persona (su rol, su empresa)', miPerfil?.vinculo?.empresa_id === A && miPerfil?.vinculo?.rol === 'admin_empresa' && miPerfil?.es_dueno === false)
comprobar('Se puede mirar sus datos (lectura)', !(await v.from('empresas').select('id').eq('id', A).single()).error)
comprobar('Quedó anotado quién miró como quién', (await s.DUENO.from('ver_como_sesiones').select('dueno_id, persona_id').eq('persona_id', ADMIN_A_ID).eq('dueno_id', DUENO_ID)).data?.length > 0)
comprobar('El administrador común NO ve el registro', ((await s.ADMIN_A.from('ver_como_sesiones').select('session_id')).data ?? []).length === 0)

console.log('\n── Solo lectura')
const bloqueado = (x) => x.error?.code === 'VC001' || /solo puedes mirar/i.test(x.error?.message ?? '')
const grupoId = (await s.ADMIN_A.from('cap_grupos').select('id').eq('empresa_id', A).limit(1)).data?.[0]?.id
const datosTema = { titulo: 'NO DEBERÍA GUARDARSE', descripcion: 'x', grupo_id: grupoId, sede_id: null, con_video: false, video_url: '', obligatorio: true, nota_minima: 14, vigencia_meses: 12, alcance: { tipo: 'todos' }, preguntas: [{ tipo: 'vf', enunciado: 'El extintor PQS sirve para fuego A, B y C (ficticio)', puntaje: 20, clave: true }] }
const intento = await v.rpc('cap_guardar_tema', { p_id: null, p_datos: datosTema })
comprobar('No puede guardar un tema (escribir con una función)', bloqueado(intento), intento.error?.message)
const propio = await s.ADMIN_A.rpc('cap_guardar_tema', { p_id: null, p_datos: { ...datosTema, titulo: 'Tema de prueba ver como (ficticio)' } })
comprobar('Con su propia sesión la misma persona SÍ puede guardar un tema', !propio.error, propio.error?.message)
comprobar('No quedó guardado el tema de la vista', ((await s.ADMIN_A.from('cap_temas').select('id').eq('titulo', 'NO DEBERÍA GUARDARSE')).data ?? []).length === 0)
comprobar('No puede cambiar una tabla directo (update)', !!(await v.from('empresas').update({ nombre_comercial: 'NO DEBERÍA' }).eq('id', A)).error)
const rutaLogo = `${A}/ver-como-prueba.png`
const sube = await v.storage.from('logos').upload(rutaLogo, PNG_FICTICIO, { contentType: 'image/png', upsert: true })
comprobar('No puede subir archivos', !!sube.error, sube.error?.message)
if (!sube.error) await s.ADMIN_A.storage.from('logos').remove([rutaLogo])
const U2 = await id('USUARIO_A2')
comprobar('Control: la persona real SÍ puede dar contraseña a un usuario de su empresa', !!(await s.ADMIN_A.rpc('puedo_dar_contrasena', { p_persona: U2 })).data)
comprobar('Desde la vista NO puede dar contraseñas (la base lo niega)', (await v.rpc('puedo_dar_contrasena', { p_persona: U2 })).data == null)
comprobar('Control: la persona real SÍ puede crear cuentas de usuario', (await s.ADMIN_A.rpc('puedo_crear_cuenta', { p_empresa: A, p_rol: 'usuario', p_sedes: [] })).data === true)
comprobar('Desde la vista NO puede crear cuentas (la base lo niega)', (await v.rpc('puedo_crear_cuenta', { p_empresa: A, p_rol: 'usuario', p_sedes: [] })).data === false)
const cuenta = { empresa_id: A, rol: 'usuario', tipo_documento: 'dni', numero_documento: '1234', apellidos_nombres: 'NO CREAR', fecha_ingreso: '2026-12-20' }
comprobar('La función «crear-cuenta» lo rechaza (403)', (await llamarFuncion(v, 'crear-cuenta', cuenta)).estado === 403)
comprobar('Control: «crear-cuenta» con la sesión real llega a la revisión del documento (400)', (await llamarFuncion(s.ADMIN_A, 'crear-cuenta', cuenta)).estado === 400)
comprobar('La función «registrar-inspeccion» lo rechaza', (await llamarFuncion(v, 'registrar-inspeccion', {})).estado === 401)
comprobar('La función «carga-personal» lo rechaza (403)', (await llamarFuncion(v, 'carga-personal', { empresa_id: A, filas: [{}] })).estado === 403)
comprobar('La función «confirmar-entrega-epp» lo rechaza', (await llamarFuncion(v, 'confirmar-entrega-epp', {})).estado === 401)
comprobar('Desde esa vista no se abre otra «ver como»', [401, 403].includes((await llamarFuncion(v, 'ver-como', { persona_id: await id('USUARIO_A2') })).estado))
comprobar('Desde esa vista no se pide la lista de personas', !!(await v.rpc('ver_como_lista', { p_buscar: 'ADMIN' })).error)

console.log('\n── Lo demás sigue igual')
const grupoPrueba = await s.DUENO.from('cap_grupos').select('id').limit(1)
comprobar('La persona real sigue con su sesión', !!(await s.ADMIN_A.auth.getUser()).data.user && !!antes)
comprobar('El usuario común sigue trabajando', !(await s.USUARIO_A2.rpc('mi_perfil')).error && !!grupoPrueba)

console.log('\n── Cobertura')
const sin = await s.DUENO.rpc('ver_como_tablas_sin_seguro')
comprobar('Todas las tablas de public tienen el seguro de solo lectura', !sin.error && sin.data.length === 0, sin.data?.length ? `faltan: ${sin.data.join(', ')}` : sin.error?.message)

const fallas = resumen()
mkdirSync('pruebas/resultados', { recursive: true })
writeFileSync('pruebas/resultados/ver-como.md', `# Prueba de «Ver como» (${new Date().toISOString().slice(0, 10)})\n\n${resultados.map((x) => `- ${x.paso ? '✅' : '❌'} ${x.nombre}${x.detalle ? ` (${x.detalle})` : ''}`).join('\n')}\n\n${resultados.length - fallas} de ${resultados.length} pruebas pasaron.\n`)
console.log('Informe: pruebas/resultados/ver-como.md')
process.exit(fallas ? 1 : 0)
