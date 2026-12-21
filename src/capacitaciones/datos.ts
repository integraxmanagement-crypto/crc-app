// Capacitaciones (pedido del dueño, 30/11/2026): datos de la app. La base de datos decide quién ve y hace qué
// (migración 20261130230117_capacitaciones): aquí solo se llaman sus acciones y se leen sus tablas.
import { conLimite, db, mensaje, rpc } from '../empresas/datos'

export type TipoPregunta = 'libre' | 'multiple' | 'vf' | 'unir'
export type Opcion = { id: string; texto: string }
export type Pregunta = {
  tipo: TipoPregunta
  enunciado: string
  puntaje: number
  opcional: boolean
  opciones: Opcion[] | { izquierda: Opcion[]; derecha: Opcion[] } | null
  clave: boolean | string[] | Record<string, string> | null
}
export type RolAdicional = 'miembro_comite' | 'brigadista' | 'monitor_seguridad'
export type Alcance = { tipo: 'todos' } | { tipo: 'roles'; roles: RolAdicional[] } | { tipo: 'areas'; areas: string[] }
export type DatosTema = {
  titulo: string
  descripcion: string
  grupo_id: string
  sede_id: string | null
  con_video: boolean
  video_url: string
  obligatorio: boolean
  nota_minima: number
  vigencia_meses: number | null
  alcance: Alcance
  anio?: number
  preguntas: Pregunta[]
}
export type Grupo = { id: string; nombre: string; orden: number; vigente: boolean }
export type Tema = {
  id: string
  anio: number
  sede_id: string | null
  grupo_id: string
  titulo: string
  descripcion: string | null
  con_video: boolean
  video_url: string | null
  obligatorio: boolean
  nota_minima: number
  vigencia_meses: number | null
  alcance_tipo: 'todos' | 'roles' | 'areas'
  alcance_roles: RolAdicional[]
  alcance_areas: string[]
  estado: 'lanzado' | 'inactivo'
  lanzado_en: string | null
  actualizado_en: string
  sedes: { nombre: string } | null
  cap_grupos: { nombre: string } | null
  cap_preguntas: { count: number }[]
  // Puntajes de las preguntas: solo llegan a quien puede editar el tema (a los demás, lista vacía).
  puntos?: { puntaje: number; opcional: boolean }[]
}

export const ROL_ADICIONAL: Record<RolAdicional, string> = { miembro_comite: 'Miembros de comité de SST', brigadista: 'Brigadistas', monitor_seguridad: 'Monitores de seguridad' }
export const TIPO_PREGUNTA: Record<TipoPregunta, string> = { multiple: 'Opción múltiple', vf: 'Verdadero o falso', unir: 'Unir', libre: 'Respuesta libre' }

async function leer<T>(consulta: PromiseLike<{ data: unknown; error: { message?: string; code?: string } | null }>): Promise<T> {
  const { data, error } = await conLimite(consulta)
  if (error) throw new Error(mensaje(error))
  return data as T
}

/** Grupos de la empresa. La primera vez que alguien que gestiona entra, se crean los de partida. */
export async function leerGrupos(): Promise<Grupo[]> {
  await rpc<void>('cap_preparar', {})
  return leer<Grupo[]>(db().from('cap_grupos').select('id, nombre, orden, vigente').order('orden').order('nombre'))
}
export const guardarGrupo = (id: string | null, nombre: string, vigente = true) => rpc<string>('cap_guardar_grupo', { p_id: id, p_nombre: nombre, p_vigente: vigente })

/** Temas que veo (los de toda la empresa y los de mis sedes), con su grupo, su sede y cuántas preguntas tienen. */
export const listarTemas = () =>
  leer<Tema[]>(
    db()
      .from('cap_temas')
      .select('*, sedes(nombre), cap_grupos(nombre), cap_preguntas(count), puntos:cap_preguntas(puntaje, opcional)')
      .order('estado')
      .order('titulo'),
  )

/** Un tema con sus preguntas (y respuestas correctas): solo para quien puede editarlo. */
export async function leerTema(id: string): Promise<{ tema: Tema; preguntas: Pregunta[]; conIntentos: boolean }> {
  const [tema, preguntas, intentos] = await Promise.all([
    leer<Tema | null>(db().from('cap_temas').select('*, sedes(nombre), cap_grupos(nombre), cap_preguntas(count)').eq('id', id).maybeSingle()),
    leer<(Pregunta & { orden: number })[]>(db().from('cap_preguntas').select('tipo, enunciado, puntaje, opcional, opciones, clave, orden').eq('tema_id', id).order('orden')),
    conLimite(db().from('cap_intentos').select('id', { count: 'exact', head: true }).eq('tema_id', id)),
  ])
  if (!tema) throw new Error('No encontramos ese tema o no tienes acceso.')
  return { tema, preguntas: preguntas.map((p) => ({ ...p, puntaje: Number(p.puntaje) })), conIntentos: (intentos.count ?? 0) > 0 }
}

export const guardarTema = (id: string | null, datos: DatosTema) => rpc<string>('cap_guardar_tema', { p_id: id, p_datos: datos })
/** Copia un tema (con sus preguntas y respuestas) al año indicado; la copia queda inactiva. */
export const copiarTema = (id: string, anio: number) => rpc<string>('cap_copiar_tema', { p_tema: id, p_anio: anio })
export const cambiarEstado = (id: string, estado: 'lanzado' | 'inactivo') => rpc<void>('cap_cambiar_estado', { p_tema: id, p_estado: estado })

/** Texto corto de a quién aplica un tema. */
export function textoAlcance(t: Pick<Tema, 'alcance_tipo' | 'alcance_roles' | 'alcance_areas'>, nombreArea: (id: string) => string) {
  if (t.alcance_tipo === 'roles') return t.alcance_roles.map((r) => ROL_ADICIONAL[r]).join(', ')
  if (t.alcance_tipo === 'areas') return t.alcance_areas.map(nombreArea).join(', ')
  return 'Todos los trabajadores'
}

// ───────────────────────── Dar el examen (paso 3) ─────────────────────────
export type OpcionesExamen = Opcion[] | { izquierda: Opcion[]; derecha: Opcion[] } | null
export type PreguntaExamen = { id: string; tipo: TipoPregunta; enunciado: string; puntaje: number; opcional: boolean; opciones: OpcionesExamen }
export type EstadoTema = 'pendiente' | 'aprobado' | 'en_revision' | 'desaprobado' | 'vencido'
export type Examen = {
  tema: { id: string; titulo: string; descripcion: string | null; con_video: boolean; video_url: string | null; nota_minima: number; obligatorio: boolean; vigencia_meses: number | null }
  video_abierto_en: string | null
  estado: EstadoTema
  nota: number | null
  puede_dar: boolean
  preguntas: PreguntaExamen[]
}
export type Respuesta = boolean | string[] | Record<string, string> | string
export type DetalleRespuesta = { id: string; correcta: boolean | null; obtenido: number | null; puntaje: number; opcional: boolean; pendiente: boolean; parcial: boolean }
export type Resultado = { intento_id: string; estado: 'aprobado' | 'desaprobado' | 'en_revision'; nota: number | null; nota_minima: number; puntaje_obtenido: number; puntaje_maximo: number; detalle: DetalleRespuesta[] }
export type Intento = {
  id: string
  enviado_en: string
  estado: 'aprobado' | 'desaprobado' | 'en_revision'
  nota: number | null
  nota_minima: number
  puntaje_obtenido: number | null
  puntaje_maximo: number
  detalle: DetalleRespuesta[]
  preguntas: PreguntaExamen[]
  respuestas: Record<string, Respuesta>
}

/** El examen tal como lo ve quien lo da: sin las respuestas correctas (la base de datos nunca las envía). */
export const leerExamen = (tema: string) => rpc<Examen>('cap_examen', { p_tema: tema })
export const abrirVideo = (tema: string) => rpc<string>('cap_abrir_video', { p_tema: tema })
/** El servidor califica y devuelve qué salió bien o mal, sin decir cuál era la respuesta correcta. */
export const enviarExamen = (tema: string, respuestas: Record<string, Respuesta>) => rpc<Resultado>('cap_enviar_examen', { p_tema: tema, p_respuestas: respuestas })

/** Mis intentos en un tema, del más reciente al más antiguo. */
export const misIntentos = (tema: string, persona: string) =>
  leer<Intento[]>(
    db()
      .from('cap_intentos')
      .select('id, enviado_en, estado, nota, nota_minima, puntaje_obtenido, puntaje_maximo, detalle, preguntas, respuestas')
      .eq('tema_id', tema)
      .eq('persona_id', persona)
      .order('enviado_en', { ascending: false }),
  )

export const ESTADO_TEMA: Record<EstadoTema, string> = {
  pendiente: 'Pendiente',
  aprobado: 'Aprobado',
  en_revision: 'En revisión',
  desaprobado: 'Desaprobado',
  vencido: 'Vencido: toca renovarlo',
}
/** Nota en escala de 20, con coma decimal (p. ej. 14,5). */
export const nota = (n: number | null | undefined) => (n === null || n === undefined ? '—' : Number(n).toLocaleString('es-PE', { maximumFractionDigits: 1 }))

// ───────────────────────── Indicadores y detalle por trabajador (paso 5) ─────────────────────────
/** Una fila por persona y tema lanzado que le toca (lo que no le toca es «NA»). La base de datos decide a quién veo. */
export type FilaMatriz = {
  vinculo_id: string
  persona_id: string
  apellidos_nombres: string
  unidad_id: string | null
  area: string | null
  sedes: string[] | null // null: administrador general (todas las sedes)
  tema_id: string
  estado: EstadoTema
  nota: number | null
  intento_id: string | null
  enviado_en: string | null
}
/**
 * La matriz se lee por páginas de 1000 filas: el servidor entrega como máximo 1000 por pedido, y con muchas personas y temas
 * (100 personas × 12 temas = 1200 filas) se cortaría sin avisar (encontrado en la prueba, 01/12/2026).
 */
export async function leerMatriz(): Promise<FilaMatriz[]> {
  const PAGINA = 1000
  const todas: FilaMatriz[] = []
  for (let desde = 0; ; desde += PAGINA) {
    const pagina = await leer<FilaMatriz[]>(db().rpc('cap_matriz').order('vinculo_id').order('tema_id').range(desde, desde + PAGINA - 1))
    todas.push(...pagina)
    if (pagina.length < PAGINA) return todas
  }
}

/** Un intento completo (para el PDF de otra persona: lo ve quien gestiona y puede ver a esa persona). */
export const leerIntento = (id: string) =>
  leer<Intento & { tema_id: string; persona_id: string }>(
    db()
      .from('cap_intentos')
      .select('id, tema_id, persona_id, enviado_en, estado, nota, nota_minima, puntaje_obtenido, puntaje_maximo, detalle, preguntas, respuestas')
      .eq('id', id)
      .single(),
  )
/** Cuántos intentos tiene una persona en un tema hasta este (para el «intento n.°» del PDF). */
export async function numeroDeIntento(temaId: string, personaId: string, enviadoEn: string): Promise<number> {
  const { count } = await conLimite(
    db().from('cap_intentos').select('id', { count: 'exact', head: true }).eq('tema_id', temaId).eq('persona_id', personaId).lte('enviado_en', enviadoEn),
  )
  return count ?? 1
}
/** Enlace del examen de un tema, para copiarlo y enviarlo al trabajador. */
export const enlaceExamen = (temaId: string) => `${window.location.origin}${window.location.pathname}#/capacitaciones/tema/${temaId}`

// ───────────────────────── Mis capacitaciones y calificar (paso 6) ─────────────────────────
export type MiCapacitacion = {
  tema_id: string
  titulo: string
  grupo: string
  obligatorio: boolean
  con_video: boolean
  nota_minima: number
  vigencia_meses: number | null
  estado: EstadoTema
  nota: number | null
  intento_id: string | null
  enviado_en: string | null
}
/** Los temas lanzados que me tocan, con mi estado en cada uno. */
export const misCapacitaciones = () => rpc<MiCapacitacion[]>('cap_mis_capacitaciones', {})

export type PorCalificar = Intento & { tema_id: string; persona_id: string; cap_temas: { titulo: string } | null; personas: { apellidos_nombres: string } | null }
/**
 * Exámenes con respuestas libres por calificar de las personas que puedo ver (nunca el mío). Incluye los del administrador
 * general (decisión del dueño, 01/12/2026): su nombre no llega por la ficha de personas, así que se toma de la lista de la empresa.
 */
export async function listarPorCalificar(yo: string): Promise<PorCalificar[]> {
  const lista = await traerPorCalificar(yo)
  if (lista.every((i) => i.personas)) return lista
  const nombres = new Map((await rpc<{ persona_id: string; apellidos_nombres: string }[]>('personas_de_mi_empresa', {})).map((p) => [p.persona_id, p.apellidos_nombres]))
  return lista.map((i) => (i.personas ? i : { ...i, personas: nombres.has(i.persona_id) ? { apellidos_nombres: nombres.get(i.persona_id)! } : null }))
}
const traerPorCalificar = (yo: string) =>
  leer<PorCalificar[]>(
    db()
      .from('cap_intentos')
      .select('id, tema_id, persona_id, enviado_en, estado, nota, nota_minima, puntaje_obtenido, puntaje_maximo, detalle, preguntas, respuestas, cap_temas(titulo), personas!cap_intentos_persona_id_fkey(apellidos_nombres)')
      .eq('estado', 'en_revision')
      .neq('persona_id', yo)
      .order('enviado_en'),
  )
export const calificar = (intento: string, puntajes: Record<string, number>) =>
  rpc<{ estado: 'aprobado' | 'desaprobado'; nota: number }>('cap_calificar', { p_intento: intento, p_puntajes: puntajes })
