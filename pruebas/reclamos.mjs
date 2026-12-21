// Prueba de «Reclamos y consultas» (21/12/2026). Solo cuentas FICTICIAS de crc-dev (empresa A). El dueño real no se usa aquí:
// su respuesta se prueba aparte, con una consulta a la base. Comprueba: cualquiera con cuenta envía; cada persona ve solo lo suyo;
// nadie escribe directo en las tablas; solo el dueño responde; validaciones y tope por hora. Al terminar borra sus propios mensajes.
// Uso: node pruebas/reclamos.mjs
import { comprobar, ingresarComo, resumen } from './comun.mjs'

const s = {}
for (const n of ['ADMIN_A', 'USUARIO_A2']) {
  const { c, error } = await ingresarComo(n)
  if (error) throw new Error(`${n} no pudo ingresar: ${error.message}`)
  s[n] = c
}
const MARCA = 'Prueba reclamos (ficticio)'

console.log('\n── Enviar')
const a = await s.USUARIO_A2.rpc('enviar_reclamo', { p_tipo: 'reclamo', p_nombre: MARCA, p_detalle: 'Mensaje de prueba del usuario.', p_pedido: 'Que respondan' })
comprobar('Un usuario (trabajador) puede enviar un reclamo y recibe número', !a.error && /^R-\d{4}-\d{4}$/.test(a.data), a.error?.message ?? a.data)
const b = await s.ADMIN_A.rpc('enviar_reclamo', { p_tipo: 'datos', p_nombre: MARCA, p_detalle: 'Quiero ver mis datos.', p_pedido: '' })
comprobar('Un administrador también puede enviar', !b.error && b.data !== a.data, b.error?.message ?? b.data)
const malTipo = await s.USUARIO_A2.rpc('enviar_reclamo', { p_tipo: 'otro', p_nombre: MARCA, p_detalle: 'Mensaje de prueba.', p_pedido: '' })
comprobar('Un tipo inventado se rechaza', !!malTipo.error)
const corto = await s.USUARIO_A2.rpc('enviar_reclamo', { p_tipo: 'consulta', p_nombre: MARCA, p_detalle: 'ab', p_pedido: '' })
comprobar('Un detalle demasiado corto se rechaza', !!corto.error)
const largo = await s.USUARIO_A2.rpc('enviar_reclamo', { p_tipo: 'consulta', p_nombre: MARCA, p_detalle: 'x'.repeat(3001), p_pedido: '' })
comprobar('Un detalle demasiado largo se rechaza', !!largo.error)

console.log('\n── Quién ve qué')
const mios = await s.USUARIO_A2.from('reclamos').select('numero, persona_id, estado, limite_en')
comprobar('El usuario ve su mensaje', !mios.error && mios.data.some((r) => r.numero === a.data), mios.error?.message)
comprobar('El usuario NO ve el mensaje de otra persona', !mios.data.some((r) => r.numero === b.data))
comprobar('Todo lo que ve el usuario es suyo', new Set(mios.data.map((r) => r.persona_id)).size === 1)
const delAdmin = await s.ADMIN_A.from('reclamos').select('numero')
comprobar('El administrador de empresa NO ve el mensaje de un trabajador', !delAdmin.data.some((r) => r.numero === a.data))
comprobar('Queda «recibido» y con fecha límite', mios.data.find((r) => r.numero === a.data)?.estado === 'recibido' && !!mios.data[0].limite_en)

console.log('\n── Nadie escribe directo ni responde')
const directo = await s.USUARIO_A2.from('reclamos').insert({ numero: 'R-0000-0000', persona_id: '00000000-0000-0000-0000-000000000000', nombre: MARCA, tipo: 'reclamo', detalle: 'Escritura directa' })
comprobar('No se puede insertar directo en la tabla', !!directo.error, directo.error?.message)
const cambiar = await s.USUARIO_A2.from('reclamos').update({ estado: 'respondido' }).eq('numero', a.data)
const sigue = await s.USUARIO_A2.from('reclamos').select('estado').eq('numero', a.data)
comprobar('No se puede cambiar el estado directo', sigue.data?.[0]?.estado === 'recibido', cambiar.error?.message ?? 'sin cambio')
const id = (await s.USUARIO_A2.from('reclamos').select('id').eq('numero', a.data)).data[0].id
const resp1 = await s.USUARIO_A2.rpc('responder_reclamo', { p_reclamo: id, p_texto: 'Me respondo solo', p_estado: 'respondido' })
comprobar('Quien reclamó NO puede responderse', !!resp1.error && resp1.error.code === '42501', resp1.error?.message)
const resp2 = await s.ADMIN_A.rpc('responder_reclamo', { p_reclamo: id, p_texto: 'Soy administrador', p_estado: 'respondido' })
comprobar('Un administrador de empresa NO puede responder', !!resp2.error && resp2.error.code === '42501', resp2.error?.message)
const resp3 = await s.USUARIO_A2.from('reclamos_respuestas').insert({ reclamo_id: id, persona_id: '00000000-0000-0000-0000-000000000000', texto: 'directo' })
comprobar('No se puede insertar una respuesta directo', !!resp3.error)

console.log('\n── Tope por hora')
let rechazado = false
for (let i = 0; i < 6 && !rechazado; i++) {
  const r = await s.ADMIN_A.rpc('enviar_reclamo', { p_tipo: 'consulta', p_nombre: MARCA, p_detalle: `Tope de prueba ${i}`, p_pedido: '' })
  rechazado = !!r.error
}
comprobar('Más de 5 mensajes en una hora se rechazan', rechazado)

console.log('\nLos mensajes de prueba (nombre «' + MARCA + '») se borran con una consulta a la base.')
resumen()
