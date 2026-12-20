// Prueba: Comité de SST → Elecciones (pedido del dueño, 17/12/2026; RM 245-2021-TR). Solo cuentas y datos FICTICIOS de crc-dev:
// empresa D de separacion-sedes.mjs (ADMIN_C, ADMSEDE_C1, GESTOR_C2, USUARIO_C1) y la empresa A como «otra empresa».
// Recorre un proceso completo (padrón, Junta, cronograma, candidatos, tachas, votación por cuenta y por enlace, resultados,
// impugnación e instalación) y revisa lo que pidió el dueño: la alta dirección no vota, nadie vota dos veces y nadie ve los votos.
// Uso: node pruebas/comite-sst.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import { randomInt } from 'node:crypto'
import { cliente, comprobar, cuentas, ingresarComo, llamarFuncion, PNG_FICTICIO, resultados, resumen } from './comun.mjs'

const SUF = String(randomInt(1000, 9999))
const s = {}
for (const n of ['ADMIN_C', 'ADMSEDE_C1', 'GESTOR_C2', 'USUARIO_C1', 'ADMIN_A']) {
  const { c, error } = await ingresarComo(n)
  if (error) throw new Error(`${n} no pudo ingresar: ${error.message}`)
  s[n] = c
}
const ID = {}
for (const n of Object.keys(s)) ID[n] = (await s[n].auth.getUser()).data.user.id
const DOC = Object.fromEntries(Object.keys(s).map((n) => [n, String(cuentas[`${n}_DOC`]).split(':').pop()]))
const D = (await s.ADMIN_C.rpc('mi_perfil')).data.vinculo.empresa_id
const NEGADO = (r) => r.error?.code === '42501'
const FALLA = (r, texto) => !!r.error && (!texto || r.error.message.includes(texto))
const hoy = new Date(Date.now() - 5 * 3600_000).toISOString().slice(0, 10)
const mas = (n) => { const d = new Date(`${hoy}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
const grupos = []
const grupo = (titulo) => (grupos.push({ titulo, desde: resultados.length }), console.log(`\n── ${titulo}`))

grupo('0. Preparación y permisos')
// Si quedó un proceso en curso de una corrida anterior, se anula (solo puede haber uno en curso por empresa).
for (const p of (await s.ADMIN_C.from('csst_procesos').select('id').eq('empresa_id', D).eq('anulado', false).lt('paso', 9)).data ?? [])
  await s.ADMIN_C.rpc('csst_anular', { p_id: p.id, p_motivo: 'Limpieza de la prueba automática' })
comprobar('El usuario no lee la configuración', (await s.USUARIO_C1.rpc('csst_leer_config')).data === null)
comprobar('El gestor lee la configuración, con los plazos de la norma como base', (await s.GESTOR_C2.rpc('csst_leer_config')).data?.plazos?.inscritos_a_eleccion_dias_habiles === 15)
comprobar('Los feriados vienen cargados (28 de julio de 2027)', ((await s.ADMIN_C.rpc('csst_leer_config')).data?.feriados ?? []).includes('2027-07-28'))
comprobar('El usuario no puede crear un proceso', NEGADO(await s.USUARIO_C1.rpc('csst_crear_proceso', { p: { organo: 'comite', anios: 1 } })))
comprobar('El usuario no puede marcar alta dirección', NEGADO(await s.USUARIO_C1.rpc('csst_marcar_documentos', { p_etiqueta: 'alta_direccion', p_documentos: [DOC.ADMSEDE_C1] })))
const marca = await s.ADMIN_C.rpc('csst_marcar_documentos', { p_etiqueta: 'alta_direccion', p_documentos: [DOC.ADMSEDE_C1, '00000001'] })
comprobar('Marcar alta dirección por lista de documentos (y avisa los que no encuentra)', marca.data?.marcados === 1 && marca.data?.no_encontrados?.includes('00000001'), JSON.stringify(marca.error ?? marca.data))
const personas = (await s.ADMIN_C.rpc('csst_personas')).data ?? []
comprobar('La marca se ve en la lista de personas', personas.find((p) => p.persona_id === ID.ADMSEDE_C1)?.alta_direccion === true)
comprobar('Otra empresa no puede marcar personas de la empresa D', NEGADO(await s.ADMIN_A.rpc('csst_marcar', { p_vinculo: personas[0]?.vinculo_id, p_etiqueta: 'alta_direccion', p_marcar: true })))

grupo('1. Proceso, padrón y Junta Electoral')
const cr = await s.ADMIN_C.rpc('csst_crear_proceso', { p: { organo: 'comite', anios: 1, anio_inicio: 2027, titulares: 2, suplentes: 1 } })
const P = cr.data
comprobar('El administrador crea el proceso (comité, 1 año)', !cr.error && !!P, cr.error?.message)
comprobar('No se puede crear un segundo proceso mientras hay uno en curso', FALLA(await s.ADMIN_C.rpc('csst_crear_proceso', { p: { organo: 'comite', anios: 2 } }), 'en curso'))
comprobar('Un comité necesita de 2 a 6 titulares', FALLA(await s.ADMIN_C.rpc('csst_guardar_proceso', { p_id: P, p: { titulares: 1 } })))
comprobar('Se activa el voto por enlace', !(await s.ADMIN_C.rpc('csst_guardar_proceso', { p_id: P, p: { voto_enlace: true, ciudad: 'Callao', lugar: 'Sede principal (ficticia)' } })).error)
const ficticio = (i) => ({ tipo_documento: 'dni', numero_documento: `9${SUF}${String(i).padStart(3, '0')}`, apellidos_nombres: `PRUEBA FICTICIA ${i}, Persona`, puesto: 'Operario', area: 'Almacén' })
const filas = [
  ...['ADMIN_C', 'ADMSEDE_C1', 'GESTOR_C2', 'USUARIO_C1'].map((n) => ({ numero_documento: DOC[n], apellidos_nombres: `CUENTA ${n}`, puesto: 'Cuenta de prueba' })),
  ...[1, 2, 3, 4, 5, 6, 7].map(ficticio),
  { ...ficticio(8), excluido: 'personal_confianza' },
]
comprobar('Otra empresa no puede cargar el padrón', NEGADO(await s.ADMIN_A.rpc('csst_guardar_padron', { p_id: P, p_filas: filas, p_depurado: true })))
const pad = await s.ADMIN_C.rpc('csst_guardar_padron', { p_id: P, p_filas: filas, p_depurado: false })
comprobar('Se carga el padrón (12 personas, 2 fuera)', pad.data?.total === 12 && pad.data?.excluidos === 2, JSON.stringify(pad.error ?? pad.data))
const padron = (await s.ADMIN_C.from('csst_padron').select('*').eq('proceso_id', P)).data ?? []
const pid = (doc) => padron.find((x) => x.numero_documento === doc)?.id
comprobar('La alta dirección marcada en CRC queda fuera del padrón sola', padron.find((x) => x.numero_documento === DOC.ADMSEDE_C1)?.excluido === 'alta_direccion')
comprobar('El padrón no guarda ni la hora ni a quién votó cada uno', padron.length > 0 && Object.keys(padron[0]).every((k) => !/opcion|candidato|votado_en|hora/.test(k)), Object.keys(padron[0] ?? {}).join(','))
comprobar('El usuario no ve el padrón', ((await s.USUARIO_C1.from('csst_padron').select('id').eq('proceso_id', P)).data ?? []).length === 0)
comprobar('Otra empresa no ve el proceso', ((await s.ADMIN_A.from('csst_procesos').select('id').eq('id', P)).data ?? []).length === 0)
comprobar('No se avanza sin Junta Electoral', FALLA(await s.ADMIN_C.rpc('csst_avanzar', { p_id: P, p_paso: 2 }), 'Junta'))
comprobar('La alta dirección no puede ser de la Junta', FALLA(await s.ADMIN_C.rpc('csst_guardar_junta', { p_id: P, p_junta: { presidente: pid(DOC.ADMSEDE_C1) } })))
const F = (i) => pid(ficticio(i).numero_documento)
comprobar('El gestor guarda la Junta Electoral', !(await s.GESTOR_C2.rpc('csst_guardar_junta', { p_id: P, p_junta: { presidente: F(1), secretario: F(2), vocal1: F(3), vocal2: F(4) } })).error)
comprobar('Pasa al paso 2', !(await s.ADMIN_C.rpc('csst_avanzar', { p_id: P, p_paso: 2 })).error)

grupo('2. Convocatoria y cronograma')
const crono = { convocatoria: mas(1), inscripcion_desde: mas(2), inscripcion_hasta: mas(9), publicacion_inscritos: mas(10), tachas_hasta: mas(12), publicacion_aptos: mas(13), personeros_hasta: mas(15), eleccion: mas(18), impugnacion_hasta: mas(20), instalacion: mas(22), hora_inicio: '08:00', hora_fin: '12:00' }
comprobar('Rechaza una elección a menos de 15 días hábiles de los inscritos', FALLA(await s.ADMIN_C.rpc('csst_guardar_proceso', { p_id: P, p: { cronograma: crono } }), '15 días hábiles'))
crono.eleccion = mas(40); crono.impugnacion_hasta = mas(42); crono.instalacion = mas(75)
comprobar('Rechaza una instalación fuera de los 10 días hábiles', FALLA(await s.ADMIN_C.rpc('csst_guardar_proceso', { p_id: P, p: { cronograma: crono } }), 'instalación'))
crono.instalacion = mas(45)
comprobar('Guarda un cronograma que cumple la norma', !(await s.ADMIN_C.rpc('csst_guardar_proceso', { p_id: P, p: { cronograma: crono } })).error)
comprobar('Con la votación en línea no se designan personeros', FALLA(await s.ADMIN_C.rpc('csst_personero', { p_id: P, p_padron: F(6), p_candidato: null, p_quitar: false }), 'personeros'))
// Calendario del proceso: contando solo lunes a viernes, 12 días corridos alcanzan para instalar; con sábado y domingo laborables, no.
const largo = { ...crono, eleccion: mas(40), impugnacion_hasta: mas(42), instalacion: mas(52) }
comprobar('Solo lunes a viernes: una instalación a 12 días corridos se acepta', !(await s.ADMIN_C.rpc('csst_guardar_proceso', { p_id: P, p: { cronograma: largo } })).error)
comprobar('Con sábado y domingo laborables, esa misma instalación pasa de los 10 días hábiles y se rechaza', FALLA(await s.ADMIN_C.rpc('csst_guardar_proceso', { p_id: P, p: { cronograma: { ...largo, sabado_laborable: true, domingo_laborable: true } } }), 'instalación'))
comprobar('Guarda el cronograma con sábado y domingo laborables y un feriado propio', !(await s.ADMIN_C.rpc('csst_guardar_proceso', { p_id: P, p: { cronograma: { ...crono, sabado_laborable: true, domingo_laborable: true, feriados_extra: [mas(41)] } } })).error)
comprobar('Pasa al paso 3', !(await s.ADMIN_C.rpc('csst_avanzar', { p_id: P, p_paso: 3 })).error)

grupo('3. Candidatos')
comprobar('La alta dirección no puede postular', FALLA(await s.ADMIN_C.rpc('csst_inscribir', { p_id: P, p_padron: pid(DOC.ADMSEDE_C1), p_fecha: mas(4) }), 'alta dirección'))
comprobar('Un miembro de la Junta no puede postular', FALLA(await s.ADMIN_C.rpc('csst_inscribir', { p_id: P, p_padron: F(1), p_fecha: mas(4) }), 'Junta'))
const C = {}
comprobar('La fecha de la carta fuera del periodo de inscripción se rechaza', FALLA(await s.ADMIN_C.rpc('csst_inscribir', { p_id: P, p_padron: pid(DOC.GESTOR_C2), p_fecha: hoy }), 'periodo de inscripción'))
comprobar('La fecha de la carta después del periodo también se rechaza', FALLA(await s.ADMIN_C.rpc('csst_inscribir', { p_id: P, p_padron: pid(DOC.GESTOR_C2), p_fecha: mas(30) }), 'periodo de inscripción'))
for (const [k, padronId] of [['gestor', pid(DOC.GESTOR_C2)], ['usuario', pid(DOC.USUARIO_C1)], ['f5', F(5)]]) C[k] = (await s.ADMIN_C.rpc('csst_inscribir', { p_id: P, p_padron: padronId, p_fecha: mas(4) })).data
comprobar('Se inscriben 3 candidatos', Object.values(C).every(Boolean))
comprobar('Pasa al paso 4', !(await s.ADMIN_C.rpc('csst_avanzar', { p_id: P, p_paso: 4 })).error)

grupo('4. Tachas, requisitos y fotos')
const t = await s.ADMIN_C.rpc('csst_guardar_reclamo', { p_id: P, p: { tipo: 'tacha', candidato_id: C.f5, presentado_por: 'PRUEBA FICTICIA 6', motivo: 'No cumple los requisitos (ficticio)', presentado_el: hoy } })
comprobar('Se registra una tacha', !t.error, t.error?.message)
comprobar('No se avanza con tachas sin resolver', FALLA(await s.ADMIN_C.rpc('csst_avanzar', { p_id: P, p_paso: 5 }), 'tachas'))
await s.ADMIN_C.rpc('csst_resolver_reclamo', { p_reclamo: t.data, p_decision: 'aceptada', p_argumentos: 'Fundada (ficticio)' })
comprobar('La tacha fundada saca al candidato', (await s.ADMIN_C.from('csst_candidatos').select('estado').eq('id', C.f5).single()).data?.estado === 'tachado')
comprobar('No se avanza sin «requisitos verificados»', FALLA(await s.ADMIN_C.rpc('csst_avanzar', { p_id: P, p_paso: 5 }), 'requisitos'))
for (const k of ['gestor', 'usuario']) await s.ADMIN_C.rpc('csst_candidato', { p_candidato: C[k], p: { requisitos: true } })
const ruta = `${D}/${P}/${C.gestor}-prueba.png`
comprobar('El usuario no puede subir fotos de candidatos', !!(await s.USUARIO_C1.storage.from('csst').upload(`${D}/${P}/intruso.png`, PNG_FICTICIO, { contentType: 'image/png' })).error)
const sub = await s.ADMIN_C.storage.from('csst').upload(ruta, PNG_FICTICIO, { contentType: 'image/png', upsert: true })
comprobar('El administrador sube la foto del candidato', !sub.error, sub.error?.message)
comprobar('La foto queda en la ficha del candidato', !(await s.ADMIN_C.rpc('csst_candidato', { p_candidato: C.gestor, p: { foto: ruta } })).error)
comprobar('Un trabajador de la empresa ve la foto', !!(await s.USUARIO_C1.storage.from('csst').createSignedUrl(ruta, 60)).data?.signedUrl)
comprobar('Otra empresa no ve la foto', !(await s.ADMIN_A.storage.from('csst').createSignedUrl(ruta, 60)).data?.signedUrl)
comprobar('Pasa al paso 5 y al 6', !(await s.ADMIN_C.rpc('csst_avanzar', { p_id: P, p_paso: 5 })).error && !(await s.ADMIN_C.rpc('csst_avanzar', { p_id: P, p_paso: 6 })).error)

const anon = cliente()
grupo('5. Votación desde la cuenta')
comprobar('Antes de abrir, nadie tiene cédula', ((await s.USUARIO_C1.rpc('csst_mi_votacion')).data ?? []).length === 0)
comprobar('El usuario no puede abrir la votación', NEGADO(await s.USUARIO_C1.rpc('csst_votacion', { p_id: P, p_accion: 'abrir' })))
const antes = (await s.ADMIN_C.from('csst_procesos').select('enlace_token').eq('id', P).single()).data?.enlace_token
const previa = antes ? await llamarFuncion(anon, 'votar-enlace', { token: antes }) : null
comprobar('El enlace ya existe antes de abrir y dice cuándo se abre (día y horas)', /^[0-9a-f]{64}$/.test(antes ?? '') && previa?.datos?.estado === 'no_abierta' && !!previa.datos.fecha && !!previa.datos.hora_inicio && !!previa.datos.hora_fin && !('candidatos' in previa.datos), JSON.stringify(previa?.datos))
comprobar('Antes de abrir no se puede votar por el enlace', (await llamarFuncion(anon, 'votar-enlace', { token: antes, documento: '12345678', votar: true, opciones: [] })).datos?.estado === 'no_abierta')
const ab = await s.ADMIN_C.rpc('csst_votacion', { p_id: P, p_accion: 'abrir' })
const TOKEN = ab.data
comprobar('Se abre la votación y se crea el enlace', !ab.error && /^[0-9a-f]{64}$/.test(TOKEN ?? ''), ab.error?.message)
comprobar('Con la votación abierta ya no cambian los candidatos', FALLA(await s.ADMIN_C.rpc('csst_candidato', { p_candidato: C.usuario, p: { requisitos: false } })))
const mia = (await s.USUARIO_C1.rpc('csst_mi_votacion')).data ?? []
comprobar('El trabajador ve su cédula con los 2 candidatos aptos (sin el tachado)', mia.length === 1 && mia[0].candidatos.length === 2 && !mia[0].ya_vote)
comprobar('La alta dirección no ve cédula', ((await s.ADMSEDE_C1.rpc('csst_mi_votacion')).data ?? []).length === 0)
comprobar('La alta dirección NO puede votar', NEGADO(await s.ADMSEDE_C1.rpc('csst_votar', { p_id: P, p_opciones: [C.gestor] })))
comprobar('No se puede marcar más candidatos que el máximo (2)', FALLA(await s.GESTOR_C2.rpc('csst_votar', { p_id: P, p_opciones: [C.gestor, C.usuario, C.f5] }), 'máximo'))
comprobar('No se puede votar por un candidato tachado', FALLA(await s.GESTOR_C2.rpc('csst_votar', { p_id: P, p_opciones: [C.f5] }), 'no es válido'))
comprobar('El trabajador vota', !(await s.USUARIO_C1.rpc('csst_votar', { p_id: P, p_opciones: [C.gestor] })).error)
comprobar('NADIE vota dos veces (cuenta)', FALLA(await s.USUARIO_C1.rpc('csst_votar', { p_id: P, p_opciones: [C.usuario] }), 'Ya votaste'))
comprobar('Después de votar, su cédula dice «ya votaste»', (await s.USUARIO_C1.rpc('csst_mi_votacion')).data?.[0]?.ya_vote === true)
comprobar('El gestor vota nulo', !(await s.GESTOR_C2.rpc('csst_votar', { p_id: P, p_opciones: [] })).error)
comprobar('Otra empresa no puede votar en esta elección', NEGADO(await s.ADMIN_A.rpc('csst_votar', { p_id: P, p_opciones: [C.gestor] })))

grupo('6. Votación por enlace (sin cuenta, con el documento)')
const L = (cuerpo) => llamarFuncion(anon, 'votar-enlace', { token: TOKEN, ...cuerpo })
const ini = await L({})
comprobar('El enlace muestra la empresa y los candidatos', ini.datos?.estado === 'abierto' && ini.datos.candidatos?.length === 2 && !('empresa_id' in ini.datos), JSON.stringify(ini.datos).slice(0, 200))
comprobar('La foto del candidato llega como enlace temporal', ini.datos?.candidatos?.some((c) => typeof c.foto === 'string' && c.foto.startsWith('http')))
comprobar('Un documento que no está en el padrón no puede votar', (await L({ documento: '00000001' })).datos?.estado === 'no_esta')
comprobar('La alta dirección NO puede votar por enlace', (await L({ documento: DOC.ADMSEDE_C1 })).datos?.estado === 'excluido')
comprobar('El personal de confianza NO puede votar por enlace', (await L({ documento: ficticio(8).numero_documento })).datos?.estado === 'excluido')
comprobar('Quien ya votó en su cuenta no vuelve a votar por enlace', (await L({ documento: DOC.USUARIO_C1 })).datos?.estado === 'ya_voto')
const f6 = ficticio(6).numero_documento
const puede = await L({ documento: f6 })
comprobar('Un trabajador del padrón puede votar (solo se muestra su primer nombre)', puede.datos?.estado === 'puede' && puede.datos.nombre === 'Persona', JSON.stringify(puede.datos))
comprobar('Vota por enlace', (await L({ documento: f6, opciones: [C.usuario], votar: true })).datos?.estado === 'votado')
const otra = await L({ documento: f6, opciones: [C.gestor], votar: true })
comprobar('NADIE vota dos veces (enlace, mismo DNI)', otra.datos?.estado === 'ya_voto' || otra.estado === 400, JSON.stringify(otra))
comprobar('Un enlace inventado no abre nada', (await llamarFuncion(anon, 'votar-enlace', { token: 'f'.repeat(64) })).datos?.estado === 'cerrado')
comprobar('Nadie puede llamar directo a la función del enlace (sin pasar por el servidor)', !!(await anon.rpc('csst_enlace', { p_token: TOKEN, p_documento: f6, p_opciones: [], p_votar: false })).error && !!(await s.USUARIO_C1.rpc('csst_enlace', { p_token: TOKEN, p_documento: f6, p_opciones: [], p_votar: false })).error)

grupo('7. Secreto del voto')
comprobar('El trabajador no ve el conteo', ((await s.USUARIO_C1.from('csst_conteo').select('*').eq('proceso_id', P)).data ?? []).length === 0)
comprobar('El trabajador no puede leer quién votó en el padrón', ((await s.USUARIO_C1.from('csst_padron').select('voto').eq('proceso_id', P)).data ?? []).length === 0)
comprobar('Otra empresa no ve el conteo', ((await s.ADMIN_A.from('csst_conteo').select('*').eq('proceso_id', P)).data ?? []).length === 0)
const conteo = Object.fromEntries(((await s.ADMIN_C.from('csst_conteo').select('opcion, votos').eq('proceso_id', P)).data ?? []).map((x) => [x.opcion, x.votos]))
comprobar('El administrador solo ve totales por candidato: 1, 1 y 1 nulo', conteo[C.gestor] === 1 && conteo[C.usuario] === 1 && conteo.nulo === 1, JSON.stringify(conteo))
const columnas = Object.keys((await s.ADMIN_C.from('csst_conteo').select('*').eq('proceso_id', P).limit(1)).data?.[0] ?? {})
comprobar('El conteo no dice quién votó', columnas.every((k) => ['proceso_id', 'opcion', 'votos'].includes(k)), columnas.join(','))
const votaron = ((await s.ADMIN_C.from('csst_padron').select('voto').eq('proceso_id', P).eq('voto', true)).data ?? []).length
comprobar('El padrón marca 3 que votaron (sin decir por quién)', votaron === 3)
comprobar('No se vuelve atrás con la votación abierta', FALLA(await s.ADMIN_C.rpc('csst_avanzar', { p_id: P, p_paso: 5 })))

grupo('8. Resultados, impugnación e instalación')
comprobar('No se ven resultados sin cerrar la votación', FALLA(await s.ADMIN_C.rpc('csst_avanzar', { p_id: P, p_paso: 7 }), 'Cierra'))
comprobar('Se cierra la votación', !(await s.ADMIN_C.rpc('csst_votacion', { p_id: P, p_accion: 'cerrar' })).error)
comprobar('Con la votación cerrada, el enlace ya no sirve', (await L({ documento: ficticio(7).numero_documento })).datos?.estado === 'cerrado')
comprobar('Con la votación cerrada, ya nadie vota desde su cuenta', FALLA(await s.ADMIN_C.rpc('csst_votar', { p_id: P, p_opciones: [] })))
await s.ADMIN_C.rpc('csst_avanzar', { p_id: P, p_paso: 7 })
const pr = await s.ADMIN_C.rpc('csst_proclamar', { p_id: P, p_desempate: null })
const res = (await s.ADMIN_C.from('csst_procesos').select('resultados').eq('id', P).single()).data?.resultados
comprobar('Se proclaman los 2 titulares', !pr.error && pr.data?.empate === false && res?.titulares?.length === 2 && res.votantes === 3 && res.nulos === 1, JSON.stringify(pr.error ?? res))
const imp = await s.ADMIN_C.rpc('csst_guardar_reclamo', { p_id: P, p: { tipo: 'impugnacion', presentado_por: 'PRUEBA FICTICIA 7', motivo: 'Impugnación ficticia', sustento: 'Sustento ficticio', presentado_el: hoy } })
comprobar('Se registra y resuelve una impugnación', !imp.error && !(await s.ADMIN_C.rpc('csst_resolver_reclamo', { p_reclamo: imp.data, p_decision: 'rechazada', p_argumentos: 'Infundada (ficticio)' })).error)
await s.ADMIN_C.rpc('csst_avanzar', { p_id: P, p_paso: 8 })
comprobar('La instalación fuera de plazo se rechaza', FALLA(await s.ADMIN_C.rpc('csst_guardar_instalacion', { p_id: P, p: { fecha: mas(90) } }), 'días hábiles'))
comprobar('Se guarda la instalación', !(await s.ADMIN_C.rpc('csst_guardar_instalacion', { p_id: P, p: { fecha: mas(44), presidente: 'CUENTA GESTOR_C2', secretario: 'CUENTA USUARIO_C1', empleador_titulares: [], empleador_suplentes: [] } })).error)
comprobar('Se termina el proceso', !(await s.ADMIN_C.rpc('csst_avanzar', { p_id: P, p_paso: 9 })).error)

grupo('9. Limpieza')
comprobar('Se quita la marca de alta dirección de la cuenta de prueba', !(await s.ADMIN_C.rpc('csst_marcar', { p_vinculo: personas.find((p) => p.persona_id === ID.ADMSEDE_C1).vinculo_id, p_etiqueta: 'alta_direccion', p_marcar: false })).error)
await s.ADMIN_C.storage.from('csst').remove([ruta])

const fallas = resumen()
const lineas = ['# Prueba del Comité de SST · Elecciones', '', `Fecha: ${new Date().toISOString()} · Base: crc-dev · Datos FICTICIOS · **${resultados.length - fallas} de ${resultados.length} correctas**`, '']
grupos.forEach((g, i) => {
  lineas.push(`## ${g.titulo}`, '')
  for (const r of resultados.slice(g.desde, grupos[i + 1]?.desde ?? resultados.length)) lineas.push(`- ${r.paso ? '✅' : '❌'} ${r.nombre}${r.detalle && !r.paso ? ` — ${r.detalle}` : ''}`)
  lineas.push('')
})
mkdirSync(new URL('./resultados/', import.meta.url), { recursive: true })
writeFileSync(new URL('./resultados/comite-sst.md', import.meta.url), lineas.join('\n'))
console.log('Informe: pruebas/resultados/comite-sst.md')
process.exit(fallas ? 1 : 0)
