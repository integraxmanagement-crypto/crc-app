// Prueba de Capacitaciones, paso 1: base de datos y seguridad (30/11/2026). Solo cuentas y datos FICTICIOS de crc-dev.
// Comprueba: quién crea, edita, lanza y califica; que las respuestas correctas nunca llegan a quien da el examen; que la
// nota la pone el servidor; el video antes del examen; el alcance (todos, roles adicionales, áreas); la separación entre
// empresas y entre sedes; el bloqueo de preguntas cuando ya hay intentos; y que nadie escribe directo en las tablas.
// Cada corrida crea temas ficticios nuevos con un sufijo. No cambia contraseñas. Deja las etiquetas como estaban.
// Uso: node pruebas/capacitaciones.mjs
import { randomInt } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { cliente, comprobar, ingresarComo, resultados, resumen } from './comun.mjs'

const grupos = []
function seccion(titulo) {
  grupos.push({ titulo, desde: resultados.length })
  console.log(`\n── ${titulo}`)
}
const NO_AUTORIZADO = (r) => r.error?.code === '42501' || /No autorizado|no está disponible|permission denied/i.test(r.error?.message ?? '')
const SUF = String(randomInt(10000, 99999))

const s = {}
for (const n of ['ADMIN_A', 'GESTOR_A', 'USUARIO_A2', 'ADMIN_B', 'ADMIN_C', 'ADMSEDE_C1', 'GESTOR_C2', 'USUARIO_C1', 'USUGES_C1']) {
  const { c, error } = await ingresarComo(n)
  if (error) throw new Error(`${n} no pudo ingresar: ${error.message}`)
  s[n] = c
}
const yo = async (n) => (await s[n].auth.getUser()).data.user.id
const ID = {}
for (const n of Object.keys(s)) ID[n] = await yo(n)
const perfil = async (n) => (await s[n].rpc('mi_perfil')).data
const PA = await perfil('ADMIN_A')
const A = PA.vinculo.empresa_id
const SEDE_A = (await perfil('GESTOR_A')).sedes[0]?.id
const PC1 = await perfil('ADMSEDE_C1')
const PC2 = await perfil('GESTOR_C2')
const S1 = PC1.sedes[0]?.id
const S2 = PC2.sedes[0]?.id

// Preguntas de ejemplo: una de cada tipo, más una opcional que no suma.
const preguntas = () => [
  { tipo: 'vf', enunciado: 'El extintor PQS sirve para fuego clase A, B y C (ficticio)', puntaje: 4, clave: true },
  { tipo: 'multiple', enunciado: '¿Qué EPP es obligatorio en altura? (ficticio)', puntaje: 6,
    opciones: [{ id: 'a', texto: 'Arnés' }, { id: 'b', texto: 'Sandalias' }, { id: 'c', texto: 'Línea de vida' }], clave: ['a', 'c'] },
  { tipo: 'unir', enunciado: 'Une cada color con su significado (ficticio)', puntaje: 6,
    opciones: { izquierda: [{ id: 'r', texto: 'Rojo' }, { id: 'v', texto: 'Verde' }], derecha: [{ id: '1', texto: 'Prohibición' }, { id: '2', texto: 'Evacuación' }] },
    clave: { r: '1', v: '2' } },
  { tipo: 'libre', enunciado: 'Explica qué harías ante un sismo (ficticio)', puntaje: 4 },
  { tipo: 'libre', enunciado: '¿Qué mejorarías de esta capacitación? (opcional, ficticio)', opcional: true },
]
const tema = (extra = {}) => ({
  titulo: `Uso de extintores CAP ${SUF}`, descripcion: 'Tema de prueba (ficticio)', grupo_id: grupoLey, sede_id: null,
  con_video: true, video_url: 'https://www.youtube.com/watch?v=ficticio', obligatorio: true, nota_minima: 14, vigencia_meses: 12,
  alcance: { tipo: 'todos' }, preguntas: preguntas(), ...extra,
})

seccion('1. Grupos y quién crea temas')
await s.ADMIN_A.rpc('cap_preparar')
const gA = (await s.ADMIN_A.from('cap_grupos').select('id, nombre').eq('empresa_id', A)).data ?? []
comprobar('La empresa tiene sus grupos de partida (De ley, Brigadistas, Comité, Otros)', ['De ley', 'Brigadistas', 'Comité', 'Otros'].every((n) => gA.some((g) => g.nombre === n)), gA.map((g) => g.nombre).join(', '))
const grupoLey = gA.find((g) => g.nombre === 'De ley')?.id
comprobar('Otra empresa no ve esos grupos', ((await s.ADMIN_B.from('cap_grupos').select('id').eq('empresa_id', A)).data ?? []).length === 0)
comprobar('Un usuario no crea grupos', NO_AUTORIZADO(await s.USUARIO_A2.rpc('cap_guardar_grupo', { p_id: null, p_nombre: `Intruso ${SUF}`, p_vigente: true })))
const gNuevo = await s.GESTOR_A.rpc('cap_guardar_grupo', { p_id: null, p_nombre: `Grupo ficticio ${SUF}`, p_vigente: true })
comprobar('Un gestor agrega un grupo', !gNuevo.error, gNuevo.error?.message)
comprobar('No se repite el nombre de un grupo', /Ya hay un grupo/.test((await s.GESTOR_A.rpc('cap_guardar_grupo', { p_id: null, p_nombre: `grupo FICTICIO ${SUF}`, p_vigente: true })).error?.message ?? ''))

comprobar('Un usuario no crea temas', NO_AUTORIZADO(await s.USUARIO_A2.rpc('cap_guardar_tema', { p_id: null, p_datos: tema() })))
comprobar('Un gestor no crea un tema de toda la empresa (solo el administrador general)', NO_AUTORIZADO(await s.GESTOR_A.rpc('cap_guardar_tema', { p_id: null, p_datos: tema() })))
const tSede = await s.GESTOR_A.rpc('cap_guardar_tema', { p_id: null, p_datos: tema({ titulo: `Tema de sede CAP ${SUF}`, sede_id: SEDE_A }) })
comprobar('Un gestor crea un tema de su sede', !tSede.error, tSede.error?.message)
comprobar('Otra empresa no crea temas en esta empresa', NO_AUTORIZADO(await s.ADMIN_B.rpc('cap_guardar_tema', { p_id: null, p_datos: tema({ sede_id: SEDE_A }) })))

seccion('2. Validaciones al crear')
const mal = async (cambio, texto, nombre) => {
  const r = await s.ADMIN_A.rpc('cap_guardar_tema', { p_id: null, p_datos: tema(cambio) })
  comprobar(nombre, Boolean(r.error) && texto.test(r.error.message), r.error?.message ?? 'se guardó')
}
await mal({ video_url: 'video-sin-enlace' }, /enlace del video/, 'Con video, el enlace debe empezar con https://')
await mal({ titulo: 'ab' }, /título/, 'El título es obligatorio')
await mal({ nota_minima: 25 }, /0 a 20/, 'La nota mínima va de 0 a 20')
await mal({ alcance: { tipo: 'roles', roles: [] } }, /roles adicionales/, 'Con alcance por roles hay que elegir al menos uno')
await mal({ preguntas: [{ tipo: 'multiple', enunciado: 'Sin correcta', puntaje: 2, opciones: [{ id: 'a', texto: 'x' }, { id: 'b', texto: 'y' }], clave: [] }] }, /opción correcta/, 'Opción múltiple sin respuesta correcta no se acepta')
await mal({ preguntas: [{ tipo: 'unir', enunciado: 'Unir incompleto', puntaje: 2, opciones: { izquierda: [{ id: 'a', texto: 'x' }, { id: 'b', texto: 'y' }], derecha: [{ id: '1', texto: 'p' }, { id: '2', texto: 'q' }] }, clave: { a: '1' } }] }, /une cada elemento/, '«Unir» exige unir todos los elementos')
await mal({ preguntas: [{ tipo: 'vf', enunciado: 'Sin puntaje', puntaje: 0, clave: true }] }, /puntaje/, 'Una pregunta evaluada necesita puntaje')
const vacio = await s.ADMIN_A.rpc('cap_guardar_tema', { p_id: null, p_datos: tema({ titulo: `Sin preguntas CAP ${SUF}`, preguntas: [] }) })
comprobar('Se puede guardar un tema sin preguntas todavía', !vacio.error, vacio.error?.message)
comprobar('…pero no se puede lanzar sin preguntas', /al menos una pregunta/.test((await s.ADMIN_A.rpc('cap_cambiar_estado', { p_tema: vacio.data, p_estado: 'lanzado' })).error?.message ?? ''))

seccion('3. Lanzar y quién ve qué')
const t1 = await s.ADMIN_A.rpc('cap_guardar_tema', { p_id: null, p_datos: tema() })
comprobar('El administrador general crea un tema de toda la empresa con video y 5 preguntas', !t1.error, t1.error?.message)
const T1 = t1.data
comprobar('Nace inactivo: el usuario todavía no lo ve', ((await s.USUARIO_A2.rpc('cap_mis_capacitaciones')).data ?? []).every((x) => x.tema_id !== T1))
comprobar('Un usuario no puede lanzarlo', NO_AUTORIZADO(await s.USUARIO_A2.rpc('cap_cambiar_estado', { p_tema: T1, p_estado: 'lanzado' })))
comprobar('Un gestor no lanza un tema de toda la empresa', NO_AUTORIZADO(await s.GESTOR_A.rpc('cap_cambiar_estado', { p_tema: T1, p_estado: 'lanzado' })))
const avisosAntes = (await s.USUARIO_A2.rpc('mis_avisos')).data
const lz = await s.ADMIN_A.rpc('cap_cambiar_estado', { p_tema: T1, p_estado: 'lanzado' })
comprobar('El administrador lo lanza', !lz.error, lz.error?.message)
const avisosDespues = (await s.USUARIO_A2.rpc('mis_avisos')).data
comprobar('Al lanzarlo, la campana del usuario suma 1 capacitación pendiente y 1 nueva', avisosDespues?.capacitaciones === avisosAntes?.capacitaciones + 1 && avisosDespues?.capacitaciones_nuevas === avisosAntes?.capacitaciones_nuevas + 1, `${avisosAntes?.capacitaciones}/${avisosAntes?.capacitaciones_nuevas} → ${avisosDespues?.capacitaciones}/${avisosDespues?.capacitaciones_nuevas}`)
comprobar('A otra empresa no le aparece', !((await s.ADMIN_B.rpc('cap_mis_capacitaciones')).data ?? []).some((x) => x.tema_id === T1))
comprobar('Ahora el usuario lo tiene pendiente', ((await s.USUARIO_A2.rpc('cap_mis_capacitaciones')).data ?? []).some((x) => x.tema_id === T1 && x.estado === 'pendiente'))
comprobar('Otra empresa no ve el tema', ((await s.ADMIN_B.from('cap_temas').select('id').eq('id', T1)).data ?? []).length === 0)
comprobar('Otra empresa no puede abrir el examen', NO_AUTORIZADO(await s.ADMIN_B.rpc('cap_examen', { p_tema: T1 })))
const pregUsu = (await s.USUARIO_A2.from('cap_preguntas').select('id, clave').eq('tema_id', T1)).data ?? []
comprobar('El usuario NO puede leer las preguntas con sus respuestas correctas', pregUsu.length === 0)
comprobar('El gestor de sede tampoco (el tema es de toda la empresa)', ((await s.GESTOR_A.from('cap_preguntas').select('id').eq('tema_id', T1)).data ?? []).length === 0)
const pregAdm = (await s.ADMIN_A.from('cap_preguntas').select('id, tipo, clave, orden').eq('tema_id', T1).order('orden')).data ?? []
comprobar('Quien creó el tema sí ve las preguntas para editarlas', pregAdm.length === 5)
const P = Object.fromEntries(pregAdm.map((p) => [p.orden, p.id]))

seccion('4. Video antes del examen')
let ex = (await s.USUARIO_A2.rpc('cap_examen', { p_tema: T1 })).data
comprobar('Antes de abrir el video no se muestran las preguntas', ex?.preguntas?.length === 0 && ex.puede_dar === false, JSON.stringify({ n: ex?.preguntas?.length, puede: ex?.puede_dar }))
const antesVideo = await s.USUARIO_A2.rpc('cap_enviar_examen', { p_tema: T1, p_respuestas: {} })
comprobar('Sin abrir el video no se puede enviar el examen', /abre el video/.test(antesVideo.error?.message ?? ''), antesVideo.error?.message)
const vid = await s.USUARIO_A2.rpc('cap_abrir_video', { p_tema: T1 })
comprobar('Al abrir el video queda anotada la fecha y hora', !vid.error && !Number.isNaN(Date.parse(vid.data)), vid.error?.message)
ex = (await s.USUARIO_A2.rpc('cap_examen', { p_tema: T1 })).data
comprobar('Ahora aparecen las 5 preguntas y se puede dar', ex?.preguntas?.length === 5 && ex.puede_dar === true)
comprobar('El examen que llega al usuario NO trae las respuestas correctas', !JSON.stringify(ex).includes('clave') && !JSON.stringify(ex).includes('"correcta"'))

seccion('5. Dar el examen: la nota la pone el servidor')
const r1 = await s.USUARIO_A2.rpc('cap_enviar_examen', { p_tema: T1, p_respuestas: { [P[1]]: false, [P[2]]: ['a'], [P[3]]: { r: '1', v: '1' } } })
comprobar('Primer intento con errores y la respuesta libre en blanco: desaprobado', r1.data?.estado === 'desaprobado', JSON.stringify(r1.data ?? r1.error?.message))
const d1 = Object.fromEntries((r1.data?.detalle ?? []).map((d) => [d.id, d]))
comprobar('Verdadero/falso equivocado: incorrecta y 0 puntos', d1[P[1]]?.correcta === false && Number(d1[P[1]].obtenido) === 0)
comprobar('Opción múltiple incompleta: incorrecta (todo o nada)', d1[P[2]]?.correcta === false && Number(d1[P[2]].obtenido) === 0)
comprobar('«Unir» con 1 de 2 bien: puntaje parcial (3 de 6)', d1[P[3]]?.parcial === true && Number(d1[P[3]].obtenido) === 3)
comprobar('Nota = 3 de 20 puntos posibles → 3,0 en escala de 20', Number(r1.data?.nota) === 3 && Number(r1.data?.puntaje_maximo) === 20, `${r1.data?.nota} / ${r1.data?.puntaje_maximo}`)
comprobar('El resultado no revela cuál era la respuesta correcta', !JSON.stringify(r1.data).includes('clave'))
const r2 = await s.USUARIO_A2.rpc('cap_enviar_examen', { p_tema: T1, p_respuestas: { [P[1]]: true, [P[2]]: ['c', 'a'], [P[3]]: { r: '1', v: '2' }, [P[4]]: 'Me agacho, me cubro y me sujeto (ficticio)', [P[5]]: 'Más ejemplos (ficticio)' } })
comprobar('Segundo intento todo bien y respuesta libre escrita: queda «en revisión»', r2.data?.estado === 'en_revision' && r2.data.nota === null, JSON.stringify(r2.data ?? r2.error?.message))
comprobar('Mientras está en revisión no puede dar otro intento', /en revisión/.test((await s.USUARIO_A2.rpc('cap_enviar_examen', { p_tema: T1, p_respuestas: {} })).error?.message ?? ''))
comprobar('Su estado en el tema es «en revisión»', ((await s.USUARIO_A2.rpc('cap_mis_capacitaciones')).data ?? []).find((x) => x.tema_id === T1)?.estado === 'en_revision')

seccion('6. Calificar respuestas libres')
const I2 = r2.data?.intento_id
comprobar('El usuario no puede calificar', NO_AUTORIZADO(await s.USUARIO_A2.rpc('cap_calificar', { p_intento: I2, p_puntajes: { [P[4]]: 4 } })))
comprobar('Otra empresa no puede calificar', NO_AUTORIZADO(await s.ADMIN_B.rpc('cap_calificar', { p_intento: I2, p_puntajes: { [P[4]]: 4 } })))
comprobar('No se acepta un puntaje mayor al de la pregunta', /puntaje de 0 a/.test((await s.GESTOR_A.rpc('cap_calificar', { p_intento: I2, p_puntajes: { [P[4]]: 9 } })).error?.message ?? ''))
const cal = await s.GESTOR_A.rpc('cap_calificar', { p_intento: I2, p_puntajes: { [P[4]]: 3 } })
comprobar('El gestor la califica (3 de 4) y queda aprobado con 19,0', cal.data?.estado === 'aprobado' && Number(cal.data.nota) === 19, JSON.stringify(cal.data ?? cal.error?.message))
comprobar('No se califica dos veces', /ya tiene nota/.test((await s.GESTOR_A.rpc('cap_calificar', { p_intento: I2, p_puntajes: { [P[4]]: 4 } })).error?.message ?? ''))
comprobar('Ya aprobado, no puede volver a darlo', /Ya aprobaste/.test((await s.USUARIO_A2.rpc('cap_enviar_examen', { p_tema: T1, p_respuestas: {} })).error?.message ?? ''))
const mis = ((await s.USUARIO_A2.rpc('cap_mis_capacitaciones')).data ?? []).find((x) => x.tema_id === T1)
comprobar('En sus capacitaciones figura aprobado con la mejor nota', mis?.estado === 'aprobado' && Number(mis.nota) === 19)
comprobar('Aprobado, ya no cuenta en su campana', (await s.USUARIO_A2.rpc('mis_avisos')).data?.capacitaciones === avisosAntes?.capacitaciones)
await s.ADMIN_A.rpc('cap_abrir_video', { p_tema: T1 })
const propio = await s.ADMIN_A.rpc('cap_enviar_examen', { p_tema: T1, p_respuestas: { [P[1]]: true, [P[4]]: 'Respuesta del administrador (ficticia)' } })
comprobar('El administrador también da el examen (el tema es para todos)', propio.data?.estado === 'en_revision', propio.error?.message)
comprobar('Nadie califica su propio examen', /propio examen/.test((await s.ADMIN_A.rpc('cap_calificar', { p_intento: propio.data?.intento_id, p_puntajes: { [P[4]]: 4 } })).error?.message ?? ''))

seccion('7. Intentos e indicadores: quién ve qué')
const misInt = (await s.USUARIO_A2.from('cap_intentos').select('id, respuestas').eq('tema_id', T1)).data ?? []
comprobar('El usuario ve sus 2 intentos', misInt.length === 2)
comprobar('El usuario no ve el intento del administrador', ((await s.USUARIO_A2.from('cap_intentos').select('id').eq('id', propio.data?.intento_id)).data ?? []).length === 0)
comprobar('Otra empresa no ve ningún intento', ((await s.ADMIN_B.from('cap_intentos').select('id').eq('tema_id', T1)).data ?? []).length === 0)
comprobar('El intento guarda las preguntas sin las respuestas correctas (para el PDF)', !JSON.stringify((await s.USUARIO_A2.from('cap_intentos').select('preguntas').eq('id', I2).single()).data).includes('clave'))
comprobar('El usuario no ve la matriz de indicadores', NO_AUTORIZADO(await s.USUARIO_A2.rpc('cap_matriz')))
const mzG = (await s.GESTOR_A.rpc('cap_matriz').eq('tema_id', T1)).data ?? []
comprobar('El gestor ve al usuario de su sede como aprobado en la matriz', mzG.some((x) => x.persona_id === ID.USUARIO_A2 && x.tema_id === T1 && x.estado === 'aprobado'))
const mzA = (await s.ADMIN_A.rpc('cap_matriz').eq('tema_id', T1)).data ?? []
comprobar('El administrador general ve a todos, incluido su propio intento en revisión', mzA.some((x) => x.persona_id === ID.ADMIN_A && x.tema_id === T1 && x.estado === 'en_revision'))
comprobar('La matriz de otra empresa no trae nada de esta', ((await s.ADMIN_B.rpc('cap_matriz').eq('tema_id', T1)).data ?? []).length === 0)

seccion('8. Alcance por roles adicionales y por áreas')
const t2 = await s.ADMIN_A.rpc('cap_guardar_tema', { p_id: null, p_datos: tema({ titulo: `Brigada CAP ${SUF}`, con_video: false, video_url: null, alcance: { tipo: 'roles', roles: ['brigadista'] } }) })
await s.ADMIN_A.rpc('cap_cambiar_estado', { p_tema: t2.data, p_estado: 'lanzado' })
const vinA2 = (await s.ADMIN_A.from('vinculos').select('id, unidad_id').eq('persona_id', ID.USUARIO_A2).eq('estado', 'activo').single()).data
const etiquetasAntes = ((await s.ADMIN_A.from('etiquetas_persona').select('etiqueta').eq('vinculo_id', vinA2.id)).data ?? []).map((e) => e.etiqueta)
const eraBrigadista = etiquetasAntes.includes('brigadista')
if (eraBrigadista) await s.ADMIN_A.rpc('quitar_etiqueta', { p_vinculo: vinA2.id, p_etiqueta: 'brigadista' })
comprobar('Un tema para brigadistas no le toca a quien no es brigadista', ((await s.USUARIO_A2.rpc('cap_mis_capacitaciones')).data ?? []).every((x) => x.tema_id !== t2.data))
comprobar('…ni puede abrirlo', NO_AUTORIZADO(await s.USUARIO_A2.rpc('cap_examen', { p_tema: t2.data })))
await s.ADMIN_A.rpc('dar_etiqueta', { p_vinculo: vinA2.id, p_etiqueta: 'brigadista', p_detalle: null })
comprobar('Al marcarlo como brigadista, el tema le aparece solo', ((await s.USUARIO_A2.rpc('cap_mis_capacitaciones')).data ?? []).some((x) => x.tema_id === t2.data))
if (!eraBrigadista) await s.ADMIN_A.rpc('quitar_etiqueta', { p_vinculo: vinA2.id, p_etiqueta: 'brigadista' })
comprobar('La etiqueta de la persona quedó como estaba', (((await s.ADMIN_A.from('etiquetas_persona').select('etiqueta').eq('vinculo_id', vinA2.id)).data ?? []).some((e) => e.etiqueta === 'brigadista')) === eraBrigadista)
if (vinA2.unidad_id) {
  const unidad = (await s.ADMIN_A.from('unidades').select('id, padre_id').eq('id', vinA2.unidad_id).single()).data
  const otra = (await s.ADMIN_A.from('unidades').select('id').eq('empresa_id', A).neq('id', vinA2.unidad_id).is('padre_id', null).limit(1)).data?.[0]
  const arriba = unidad?.padre_id ?? unidad?.id
  const t3 = await s.ADMIN_A.rpc('cap_guardar_tema', { p_id: null, p_datos: tema({ titulo: `Área CAP ${SUF}`, con_video: false, video_url: null, alcance: { tipo: 'areas', areas: [arriba] } }) })
  await s.ADMIN_A.rpc('cap_cambiar_estado', { p_tema: t3.data, p_estado: 'lanzado' })
  comprobar('Un tema para un área le toca a quien está en esa área o en una subárea', ((await s.USUARIO_A2.rpc('cap_mis_capacitaciones')).data ?? []).some((x) => x.tema_id === t3.data))
  if (otra && otra.id !== arriba) {
    const t4 = await s.ADMIN_A.rpc('cap_guardar_tema', { p_id: null, p_datos: tema({ titulo: `Otra área CAP ${SUF}`, con_video: false, video_url: null, alcance: { tipo: 'areas', areas: [otra.id] } }) })
    await s.ADMIN_A.rpc('cap_cambiar_estado', { p_tema: t4.data, p_estado: 'lanzado' })
    comprobar('…y no a quien es de otra área', ((await s.USUARIO_A2.rpc('cap_mis_capacitaciones')).data ?? []).every((x) => x.tema_id !== t4.data))
  }
} else {
  console.log('   (se omite la prueba por áreas: la persona ficticia no tiene área)')
}

seccion('9. Separación entre sedes (empresa C)')
const tS1 = await s.ADMSEDE_C1.rpc('cap_guardar_tema', { p_id: null, p_datos: { ...tema({ con_video: false, video_url: null }), grupo_id: null, sede_id: S1, titulo: `Sede 1 CAP ${SUF}` } })
comprobar('Hace falta un grupo de la propia empresa', /grupo/.test(tS1.error?.message ?? ''))
await s.ADMIN_C.rpc('cap_preparar')
const grupoC = (await s.ADMSEDE_C1.from('cap_grupos').select('id').eq('nombre', 'De ley').single()).data?.id
comprobar('No se puede usar un grupo de otra empresa', /grupo/.test((await s.ADMSEDE_C1.rpc('cap_guardar_tema', { p_id: null, p_datos: tema({ sede_id: S1, con_video: false, video_url: null }) })).error?.message ?? ''))
const c1 = await s.ADMSEDE_C1.rpc('cap_guardar_tema', { p_id: null, p_datos: tema({ grupo_id: grupoC, sede_id: S1, con_video: false, video_url: null, titulo: `Sede 1 CAP ${SUF}` }) })
comprobar('El administrador de la sede 1 crea un tema de su sede', !c1.error, c1.error?.message)
comprobar('…pero no uno de la sede 2', NO_AUTORIZADO(await s.ADMSEDE_C1.rpc('cap_guardar_tema', { p_id: null, p_datos: tema({ grupo_id: grupoC, sede_id: S2, con_video: false, video_url: null }) })))
comprobar('…ni uno de toda la empresa', NO_AUTORIZADO(await s.ADMSEDE_C1.rpc('cap_guardar_tema', { p_id: null, p_datos: tema({ grupo_id: grupoC, sede_id: null, con_video: false, video_url: null }) })))
await s.ADMSEDE_C1.rpc('cap_cambiar_estado', { p_tema: c1.data, p_estado: 'lanzado' })
comprobar('El usuario de la sede 1 lo tiene pendiente', ((await s.USUARIO_C1.rpc('cap_mis_capacitaciones')).data ?? []).some((x) => x.tema_id === c1.data))
comprobar('El gestor de la sede 2 no ve el tema de la sede 1', ((await s.GESTOR_C2.from('cap_temas').select('id').eq('id', c1.data)).data ?? []).length === 0)
comprobar('…ni lo tiene en su matriz', ((await s.GESTOR_C2.rpc('cap_matriz').eq('tema_id', c1.data)).data ?? []).length === 0)
comprobar('…ni puede editarlo ni lanzarlo', NO_AUTORIZADO(await s.GESTOR_C2.rpc('cap_cambiar_estado', { p_tema: c1.data, p_estado: 'inactivo' })))
const mzU = await s.USUGES_C1.rpc('cap_matriz').eq('tema_id', c1.data)
comprobar('El usuario gestor de la sede 1 ve los indicadores de su sede', !mzU.error && (mzU.data ?? []).some((x) => x.tema_id === c1.data), mzU.error?.message)
comprobar('…pero no crea temas', NO_AUTORIZADO(await s.USUGES_C1.rpc('cap_guardar_tema', { p_id: null, p_datos: tema({ grupo_id: grupoC, sede_id: S1, con_video: false, video_url: null }) })))
comprobar('…ni ve las respuestas correctas', ((await s.USUGES_C1.from('cap_preguntas').select('id').eq('tema_id', c1.data)).data ?? []).length === 0)
comprobar('El administrador general de C ve el tema de la sede 1', ((await s.ADMIN_C.from('cap_temas').select('id').eq('id', c1.data)).data ?? []).length === 1)

seccion('10. Editar, inactivar y nadie escribe directo')
const conIntentos = pregAdm.length ? (await s.ADMIN_A.from('cap_preguntas').select('tipo, enunciado, opciones, clave, puntaje, opcional').eq('tema_id', T1).order('orden')).data : []
const mismo = await s.ADMIN_A.rpc('cap_guardar_tema', { p_id: T1, p_datos: tema({ titulo: `Uso de extintores (editado) CAP ${SUF}`, preguntas: conIntentos }) })
comprobar('Con intentos, se puede cambiar el título si las preguntas son las mismas', !mismo.error, mismo.error?.message)
const cambia = await s.ADMIN_A.rpc('cap_guardar_tema', { p_id: T1, p_datos: tema({ preguntas: preguntas().slice(0, 2) }) })
comprobar('Con intentos, no se pueden quitar preguntas (sí corregirlas)', /no agregar, quitar/.test(cambia.error?.message ?? ''), cambia.error?.message)
await s.ADMIN_A.rpc('cap_cambiar_estado', { p_tema: T1, p_estado: 'inactivo' })
comprobar('Inactivo: ya no aparece en las capacitaciones del usuario', ((await s.USUARIO_A2.rpc('cap_mis_capacitaciones')).data ?? []).every((x) => x.tema_id !== T1))
comprobar('…ni se puede abrir su examen', NO_AUTORIZADO(await s.USUARIO_A2.rpc('cap_examen', { p_tema: T1 })))
comprobar('…pero sus intentos siguen guardados', ((await s.USUARIO_A2.from('cap_intentos').select('id').eq('tema_id', T1)).data ?? []).length === 2)
const directo = await s.ADMIN_A.from('cap_temas').update({ estado: 'lanzado' }).eq('id', T1).select()
comprobar('Nadie cambia un tema directo (solo por las acciones)', Boolean(directo.error) || (directo.data ?? []).length === 0, directo.error?.message)
const directoInt = await s.USUARIO_A2.from('cap_intentos').update({ nota: 20, estado: 'aprobado' }).eq('tema_id', T1).select()
comprobar('Nadie se pone nota directo', Boolean(directoInt.error) || (directoInt.data ?? []).length === 0, directoInt.error?.message)
comprobar('Sin sesión no se ve nada', Boolean((await cliente().rpc('cap_mis_capacitaciones')).error) && ((await cliente().from('cap_temas').select('id')).data ?? []).length === 0)

seccion('11. La evaluación debe sumar 20 puntos')
{
  const diez = preguntas().slice(0, 2) // 4 + 6 = 10 puntos
  const b1 = await s.ADMIN_A.rpc('cap_guardar_tema', { p_id: null, p_datos: tema({ titulo: `Suma 10 CAP ${SUF}`, con_video: false, video_url: null, preguntas: diez }) })
  comprobar('Un tema que suma 10 puntos se puede guardar (como borrador)', !b1.error, b1.error?.message)
  const l1 = await s.ADMIN_A.rpc('cap_cambiar_estado', { p_tema: b1.data, p_estado: 'lanzado' })
  comprobar('…pero no se puede lanzar: avisa cuánto suma', /suman 10 y deben sumar 20/.test(l1.error?.message ?? ''), l1.error?.message)
  const b2 = await s.ADMIN_A.rpc('cap_guardar_tema', { p_id: null, p_datos: tema({ titulo: `Suma 20 CAP ${SUF}`, con_video: false, video_url: null }) })
  const l2 = await s.ADMIN_A.rpc('cap_cambiar_estado', { p_tema: b2.data, p_estado: 'lanzado' })
  comprobar('Un tema que suma 20 se lanza', !l2.error, l2.error?.message)
  const e2 = await s.ADMIN_A.rpc('cap_guardar_tema', { p_id: b2.data, p_datos: tema({ titulo: `Suma 20 CAP ${SUF}`, con_video: false, video_url: null, preguntas: diez }) })
  const estado = (await s.ADMIN_A.from('cap_temas').select('estado').eq('id', b2.data).single()).data?.estado
  comprobar('Si un tema lanzado se edita y deja de sumar 20, vuelve a inactivo (borrador)', !e2.error && estado === 'inactivo', `${e2.error?.message ?? ''} ${estado}`)
  const op = await s.ADMIN_A.rpc('cap_guardar_tema', { p_id: null, p_datos: tema({ titulo: `Suma con opcional CAP ${SUF}`, con_video: false, video_url: null }) })
  comprobar('Las preguntas opcionales no cuentan en la suma (20 + opcional se lanza)', !(await s.ADMIN_A.rpc('cap_cambiar_estado', { p_tema: op.data, p_estado: 'lanzado' })).error)
}

seccion('12. El examen del administrador general lo califican gestores y administradores de sede')
{
  const idAdmin = propio.data?.intento_id
  const veG = ((await s.GESTOR_A.from('cap_intentos').select('id, estado').eq('id', idAdmin)).data ?? [])
  comprobar('El gestor ve el examen en revisión del administrador general', veG.length === 1 && veG[0].estado === 'en_revision')
  comprobar('Un usuario no lo ve', ((await s.USUARIO_A2.from('cap_intentos').select('id').eq('id', idAdmin)).data ?? []).length === 0)
  comprobar('Otra empresa no lo ve', ((await s.ADMIN_B.from('cap_intentos').select('id').eq('id', idAdmin)).data ?? []).length === 0)
  comprobar('Otra empresa no lo califica', NO_AUTORIZADO(await s.ADMIN_B.rpc('cap_calificar', { p_intento: idAdmin, p_puntajes: { [P[4]]: 4 } })))
  const cg = await s.GESTOR_A.rpc('cap_calificar', { p_intento: idAdmin, p_puntajes: { [P[4]]: 4 } })
  comprobar('El gestor lo califica', !cg.error && Boolean(cg.data?.estado), cg.error?.message)
  comprobar('Ya calificado, el gestor deja de ver ese examen del administrador general', ((await s.GESTOR_A.from('cap_intentos').select('id').eq('id', idAdmin)).data ?? []).length === 0)
  comprobar('El administrador general ve su nota', ((await s.ADMIN_A.from('cap_intentos').select('estado').eq('id', idAdmin).single()).data?.estado ?? 'en_revision') !== 'en_revision')
}

seccion('13. Corregir una evaluación que ya tiene intentos: se recalifica a todos')
{
  const actuales = async () => (await s.ADMIN_A.from('cap_preguntas').select('tipo, enunciado, opciones, clave, puntaje, opcional').eq('tema_id', T1).order('orden')).data
  const base = await actuales()
  const sinUna = await s.ADMIN_A.rpc('cap_guardar_tema', { p_id: T1, p_datos: tema({ preguntas: base.slice(0, 4) }) })
  comprobar('Con intentos no se puede quitar una pregunta', /no agregar, quitar/.test(sinUna.error?.message ?? ''), sinUna.error?.message)
  const otraOpcion = base.map((q, k) => (k === 1 ? { ...q, opciones: [...q.opciones, { id: 'z', texto: 'Casco (nueva)' }] } : q))
  comprobar('…ni agregar una opción', /no agregar, quitar/.test((await s.ADMIN_A.rpc('cap_guardar_tema', { p_id: T1, p_datos: tema({ preguntas: otraOpcion }) })).error?.message ?? ''))
  const intentosA2 = async () => (await s.USUARIO_A2.from('cap_intentos').select('id, nota, estado, recalificado_en, preguntas').eq('tema_id', T1).order('enviado_en')).data
  const [antes1, antes2] = await intentosA2()
  // Corrección: la respuesta correcta del verdadero/falso era «falso» y el enunciado tenía un error de tipeo.
  const corregidas = base.map((q, k) => (k === 0 ? { ...q, clave: false, enunciado: 'El extintor de agua sirve para fuego eléctrico (ficticio, corregido)' } : q))
  const g = await s.ADMIN_A.rpc('cap_guardar_tema', { p_id: T1, p_datos: tema({ titulo: `Uso de extintores (editado) CAP ${SUF}`, preguntas: corregidas }) })
  comprobar('Con intentos se puede corregir el texto y la respuesta correcta', !g.error, g.error?.message)
  const [d1, d2] = await intentosA2()
  comprobar('El intento que respondió «falso» sube: de 3 a 7 (4 + 0 + 3 + 0 de 20)', Number(antes1.nota) === 3 && Number(d1.nota) === 7 && d1.recalificado_en, `${antes1.nota} → ${d1.nota}`)
  comprobar('El que respondió «verdadero» baja: de 19 a 15 y sigue aprobado (mínima 14)', Number(antes2.nota) === 19 && Number(d2.nota) === 15 && d2.estado === 'aprobado', `${antes2.nota} → ${d2.nota} ${d2.estado}`)
  comprobar('El intento guarda el enunciado corregido (para su PDF)', d2.preguntas[0].enunciado.includes('corregido'))
  // Corrección de puntajes: la respuesta libre ya calificada (3 de 4) conserva su proporción (4,5 de 6).
  const puntajes = (await actuales()).map((q, k) => (k === 0 ? { ...q, puntaje: 2 } : k === 3 ? { ...q, puntaje: 6 } : q))
  const g2 = await s.ADMIN_A.rpc('cap_guardar_tema', { p_id: T1, p_datos: tema({ titulo: `Uso de extintores (editado) CAP ${SUF}`, preguntas: puntajes }) })
  comprobar('Con intentos se pueden corregir los puntajes', !g2.error, g2.error?.message)
  const [, e2] = await intentosA2()
  comprobar('La respuesta libre calificada 3 de 4 pasa a 4,5 de 6 y la nota a 16,5', Number(e2.nota) === 16.5, `${e2.nota}`)
  const g3 = await s.ADMIN_A.rpc('cap_guardar_tema', { p_id: T1, p_datos: tema({ titulo: `Uso de extintores (editado) CAP ${SUF}`, nota_minima: 17, preguntas: puntajes }) })
  const [, f2] = await intentosA2()
  comprobar('Si se sube la nota mínima a 17, ese intento pasa a desaprobado', !g3.error && f2.estado === 'desaprobado', `${g3.error?.message ?? ''} ${f2.estado}`)
  comprobar('Un usuario no puede corregir el tema', NO_AUTORIZADO(await s.USUARIO_A2.rpc('cap_guardar_tema', { p_id: T1, p_datos: tema({ preguntas: puntajes }) })))
}

const fallas = resumen()
const lineas = ['# Prueba de Capacitaciones · paso 1 (base de datos y seguridad)', '', `Fecha: ${new Date().toISOString()} · Base: crc-dev · Datos FICTICIOS · **${resultados.length - fallas} de ${resultados.length} correctas**`, '']
grupos.forEach((g, i) => {
  lineas.push(`## ${g.titulo}`, '')
  for (const r of resultados.slice(g.desde, grupos[i + 1]?.desde ?? resultados.length)) lineas.push(`- ${r.paso ? '✅' : '❌'} ${r.nombre}${r.detalle && !r.paso ? ` — ${r.detalle}` : ''}`)
  lineas.push('')
})
mkdirSync(new URL('./resultados/', import.meta.url), { recursive: true })
writeFileSync(new URL('./resultados/capacitaciones.md', import.meta.url), lineas.join('\n'))
console.log('Informe: pruebas/resultados/capacitaciones.md')
process.exit(fallas ? 1 : 0)
