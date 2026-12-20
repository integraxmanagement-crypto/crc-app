// Comité de SST → Elecciones (pedido del dueño, 17/12/2026; RM 245-2021-TR). Se lee con las reglas RLS de cada persona y se
// escribe solo con las funciones de la base de datos, que revisan el permiso csst.gestionar, los plazos y el voto secreto.
import { db, mensaje, rpc } from '../empresas/datos'

export type Organo = 'comite' | 'supervisor'

export const PASOS = [
  'Padrón y Junta Electoral',
  'Convocatoria',
  'Inscripción de candidatos',
  'Inscritos y tachas',
  'Aptos y personeros',
  'Votación',
  'Resultados',
  'Instalación',
]
export type Modalidad = 'en_linea' | 'presencial'

export type Plazos = {
  aviso_sindicato_dias: number
  convocatoria_sindicato_dias: number
  convocatoria_empleador_dias_habiles: number
  inscripcion_dias_habiles: number
  tachas_dias_habiles: number
  tachas_resolucion_horas: number
  inscritos_a_eleccion_dias_habiles: number
  personeros_dias_habiles: number
  impugnacion_dias_habiles: number
  impugnacion_resolucion_dias_habiles: number
  instalacion_dias_habiles: number
}
export type Config = { plazos: Plazos; plazos_base: Plazos; feriados: string[]; modalidad: Modalidad; max_marcas: number | null }

export const TEXTO_PLAZOS: { clave: keyof Plazos; texto: string; unidad: string; norma: boolean }[] = [
  { clave: 'aviso_sindicato_dias', texto: 'Aviso al sindicato antes de que venza el mandato', unidad: 'días calendario', norma: true },
  { clave: 'convocatoria_sindicato_dias', texto: 'Plazo del sindicato para convocar', unidad: 'días calendario', norma: true },
  { clave: 'convocatoria_empleador_dias_habiles', texto: 'Si el sindicato no convoca, el empleador convoca en', unidad: 'días hábiles', norma: true },
  { clave: 'inscripcion_dias_habiles', texto: 'Duración de la inscripción de candidatos', unidad: 'días hábiles', norma: false },
  { clave: 'tachas_dias_habiles', texto: 'Plazo para presentar tachas (desde la lista de inscritos)', unidad: 'días hábiles', norma: false },
  { clave: 'tachas_resolucion_horas', texto: 'La Junta resuelve cada tacha en', unidad: 'horas', norma: true },
  { clave: 'inscritos_a_eleccion_dias_habiles', texto: 'Mínimo entre la lista de inscritos y la elección', unidad: 'días hábiles', norma: true },
  { clave: 'personeros_dias_habiles', texto: 'Designación de personeros (después de los aptos), hasta', unidad: 'días hábiles', norma: true },
  { clave: 'impugnacion_dias_habiles', texto: 'Plazo para impugnar el acta (lo fija la Junta)', unidad: 'días hábiles', norma: false },
  { clave: 'impugnacion_resolucion_dias_habiles', texto: 'La Junta resuelve la impugnación en', unidad: 'días hábiles', norma: true },
  { clave: 'instalacion_dias_habiles', texto: 'Instalación del comité, como máximo, desde la elección', unidad: 'días hábiles', norma: true },
]

export type Cronograma = Partial<{
  convocatoria: string
  inscripcion_desde: string
  inscripcion_hasta: string
  publicacion_inscritos: string
  tachas_hasta: string
  publicacion_aptos: string
  personeros_hasta: string
  eleccion: string
  hora_inicio: string
  hora_fin: string
  impugnacion_hasta: string
  instalacion: string
  sabado_laborable: boolean
  domingo_laborable: boolean
  feriados_extra: string[]
  con_personeros: boolean
}>

/** Hay designación de personeros solo si se vota presencial y no se desmarcó «¿Habrá personeros?». */
export const hayPersoneros = (p: { modalidad: string; cronograma: Cronograma }) => p.modalidad === 'presencial' && p.cronograma.con_personeros !== false

export type Proceso = {
  id: string
  empresa_id: string
  organo: Organo
  anios: 1 | 2
  anio_inicio: number
  titulares: number
  suplentes: number
  modalidad: Modalidad
  voto_enlace: boolean
  max_marcas: number
  hay_sindicato: boolean
  sindicato: string | null
  ciudad: string | null
  lugar: string | null
  cronograma: Cronograma
  padron_depurado: boolean | null
  paso: number
  hechos: Record<string, string>
  votacion: 'cerrada' | 'abierta' | 'terminada'
  votacion_abierta_en: string | null
  votacion_cerrada_en: string | null
  enlace_token: string | null
  resultados: Resultados | null
  instalacion: Instalacion | null
  anulado: boolean
  motivo_anulacion: string | null
  creado_en: string
}

export type FilaPadron = {
  id: string
  tipo_documento: string
  numero_documento: string
  apellidos_nombres: string
  puesto: string | null
  area: string | null
  persona_id: string | null
  excluido: 'alta_direccion' | 'personal_confianza' | null
  voto: boolean
}
export type Cargo = 'presidente' | 'secretario' | 'vocal1' | 'vocal2'
export const CARGOS: { clave: Cargo; titulo: string }[] = [
  { clave: 'presidente', titulo: 'Presidente' },
  { clave: 'secretario', titulo: 'Secretario' },
  { clave: 'vocal1', titulo: 'Vocal 1' },
  { clave: 'vocal2', titulo: 'Vocal 2' },
]
export type Candidato = { id: string; padron_id: string; inscrito_el: string; requisitos: boolean; estado: 'inscrito' | 'tachado' | 'retirado'; foto: string | null; orden: number }
export type Reclamo = {
  id: string
  tipo: 'tacha' | 'impugnacion'
  candidato_id: string | null
  presentado_por: string
  puesto: string | null
  unidad: string | null
  motivo: string
  sustento: string | null
  documentos: string | null
  presentado_el: string
  decision: 'aceptada' | 'rechazada' | null
  argumentos: string | null
  resuelto_el: string | null
}
export type Personero = { padron_id: string; candidato_id: string | null; designado_el: string }
export type Elegido = { id: string; nombre: string; documento: string; tipo_documento: string; puesto: string | null; area: string | null; votos: number }
export type Resultados = {
  candidatos: Elegido[]
  titulares: Elegido[]
  suplentes: Elegido[]
  nulos: number
  marcaciones: number
  votantes: number
  padron: number
  desempate: string[] | null
  proclamado_el: string
}
export type Miembro = { nombre: string; documento: string; puesto: string }
export type Instalacion = {
  fecha: string
  hora_inicio: string
  hora_fin: string
  modalidad: string
  titular_empresa: Miembro
  empleador_titulares: Miembro[]
  empleador_suplentes: Miembro[]
  presidente: string
  secretario: string
  observador: string
  proxima_reunion: string
  acta_numero: string
}

/** Todo lo de un proceso, junto. */
export type Expediente = {
  proceso: Proceso
  padron: FilaPadron[]
  junta: Partial<Record<Cargo, string>> // cargo → id del padrón
  candidatos: Candidato[]
  reclamos: Reclamo[]
  personeros: Personero[]
  conteo: Record<string, number>
}

export type PersonaCrc = {
  vinculo_id: string
  persona_id: string
  nombre: string
  tipo_documento: string
  numero_documento: string
  puesto: string | null
  area: string | null
  alta_direccion: boolean
  personal_confianza: boolean
}

export type Empresa = { razon_social: string; nombre_comercial: string | null; ruc: string; direccion: string | null; distrito: string | null; provincia: string | null; logo: string | null }

// ───── Lecturas ─────
export const leerConfig = () => rpc<Config | null>('csst_leer_config', {})
export const guardarConfig = (c: { plazos: Partial<Plazos>; feriados: string[]; modalidad: Modalidad; max_marcas: number | null }) => rpc<void>('csst_guardar_config', { p: c })

export async function leerProcesos(empresaId: string): Promise<Proceso[]> {
  const { data, error } = await db().from('csst_procesos').select('*').eq('empresa_id', empresaId).order('creado_en', { ascending: false })
  if (error) throw new Error(mensaje(error))
  return (data ?? []) as Proceso[]
}

export async function leerExpediente(id: string): Promise<Expediente> {
  const c = db()
  const [p, pa, ju, ca, re, pe, co] = await Promise.all([
    c.from('csst_procesos').select('*').eq('id', id).single(),
    c.from('csst_padron').select('id, tipo_documento, numero_documento, apellidos_nombres, puesto, area, persona_id, excluido, voto').eq('proceso_id', id).order('apellidos_nombres').range(0, 4999),
    c.from('csst_junta').select('cargo, padron_id').eq('proceso_id', id),
    c.from('csst_candidatos').select('id, padron_id, inscrito_el, requisitos, estado, foto, orden').eq('proceso_id', id).order('orden'),
    c.from('csst_reclamos').select('*').eq('proceso_id', id).order('creado_en'),
    c.from('csst_personeros').select('padron_id, candidato_id, designado_el').eq('proceso_id', id),
    c.from('csst_conteo').select('opcion, votos').eq('proceso_id', id),
  ])
  for (const r of [p, pa, ju, ca, re, pe, co]) if (r.error) throw new Error(mensaje(r.error))
  return {
    proceso: p.data as Proceso,
    padron: (pa.data ?? []) as FilaPadron[],
    junta: Object.fromEntries((ju.data ?? []).map((j) => [j.cargo, j.padron_id])),
    candidatos: (ca.data ?? []) as Candidato[],
    reclamos: (re.data ?? []) as Reclamo[],
    personeros: (pe.data ?? []) as Personero[],
    conteo: Object.fromEntries((co.data ?? []).map((x) => [x.opcion, x.votos])),
  }
}

export async function leerEmpresa(empresaId: string): Promise<Empresa> {
  const { data, error } = await db().from('empresas').select('razon_social, nombre_comercial, ruc, domicilio_direccion, domicilio_distrito, domicilio_provincia, logo_positivo').eq('id', empresaId).single()
  if (error) throw new Error(mensaje(error))
  return {
    razon_social: data.razon_social, nombre_comercial: data.nombre_comercial, ruc: data.ruc, direccion: data.domicilio_direccion,
    distrito: data.domicilio_distrito, provincia: data.domicilio_provincia, logo: data.logo_positivo,
  }
}

/** Logo de la empresa como bytes (para el PDF y el Word). */
export async function bytesLogo(ruta: string | null): Promise<{ bytes: Uint8Array; tipo: 'png' | 'jpeg'; ancho: number; alto: number } | null> {
  if (!ruta) return null
  const r = await db().storage.from('logos').download(ruta)
  if (r.error || !r.data) return null
  // Se pasa a PNG con un lienzo: así sirve igual si el logo es WEBP.
  const url = URL.createObjectURL(r.data)
  try {
    const img = await new Promise<HTMLImageElement>((ok, mal) => {
      const i = new Image()
      i.onload = () => ok(i)
      i.onerror = () => mal(new Error('logo'))
      i.src = url
    })
    const lienzo = document.createElement('canvas')
    const k = Math.min(1, 600 / Math.max(img.naturalWidth, img.naturalHeight))
    lienzo.width = Math.max(1, Math.round(img.naturalWidth * k))
    lienzo.height = Math.max(1, Math.round(img.naturalHeight * k))
    lienzo.getContext('2d')!.drawImage(img, 0, 0, lienzo.width, lienzo.height)
    const blob = await new Promise<Blob | null>((ok) => lienzo.toBlob(ok, 'image/png'))
    if (!blob) return null
    return { bytes: new Uint8Array(await blob.arrayBuffer()), tipo: 'png', ancho: lienzo.width, alto: lienzo.height }
  } catch {
    return null
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function urlFoto(ruta: string | null): Promise<string | null> {
  if (!ruta) return null
  const r = await db().storage.from('csst').createSignedUrl(ruta, 3600)
  return r.data?.signedUrl ?? null
}

/** Sube la foto del candidato (reducida a 600 px, JPG) y la guarda en su ficha. */
export async function subirFoto(proceso: Proceso, candidatoId: string, archivo: File) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(archivo.type)) throw new Error('La foto debe ser JPG, PNG o WEBP.')
  const url = URL.createObjectURL(archivo)
  let blob: Blob | null
  try {
    const img = await new Promise<HTMLImageElement>((ok, mal) => {
      const i = new Image()
      i.onload = () => ok(i)
      i.onerror = () => mal(new Error('No se pudo leer la foto.'))
      i.src = url
    })
    const k = Math.min(1, 600 / Math.max(img.naturalWidth, img.naturalHeight))
    const c = document.createElement('canvas')
    c.width = Math.round(img.naturalWidth * k)
    c.height = Math.round(img.naturalHeight * k)
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
    blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', 0.85))
  } finally {
    URL.revokeObjectURL(url)
  }
  if (!blob) throw new Error('No se pudo preparar la foto.')
  const ruta = `${proceso.empresa_id}/${proceso.id}/${candidatoId}-${Date.now()}.jpg`
  const s = await db().storage.from('csst').upload(ruta, blob, { contentType: 'image/jpeg', upsert: false })
  if (s.error) throw new Error(mensaje(s.error))
  await rpc<void>('csst_candidato', { p_candidato: candidatoId, p: { foto: ruta } })
}

// ───── Escrituras ─────
export const crearProceso = (p: { organo: Organo; anios: number; anio_inicio: number; titulares: number; suplentes: number }) => rpc<string>('csst_crear_proceso', { p })
export const guardarProceso = (id: string, p: Record<string, unknown>) => rpc<void>('csst_guardar_proceso', { p_id: id, p })
export const guardarPadron = (id: string, filas: { tipo_documento: string; numero_documento: string; apellidos_nombres: string; puesto: string | null; area: string | null; excluido: string | null }[], depurado: boolean) =>
  rpc<{ total: number; excluidos: number }>('csst_guardar_padron', { p_id: id, p_filas: filas, p_depurado: depurado })
export const excluir = (padronId: string, excluido: string | null) => rpc<void>('csst_excluir', { p_padron: padronId, p_excluido: excluido })
export const guardarJunta = (id: string, junta: Partial<Record<Cargo, string>>) => rpc<void>('csst_guardar_junta', { p_id: id, p_junta: junta })
export const inscribir = (id: string, padronId: string, fecha: string | null) => rpc<string>('csst_inscribir', { p_id: id, p_padron: padronId, p_fecha: fecha })
export const cambiarCandidato = (candidatoId: string, p: Record<string, unknown>) => rpc<void>('csst_candidato', { p_candidato: candidatoId, p })
export const guardarReclamo = (id: string, p: Record<string, unknown>) => rpc<string>('csst_guardar_reclamo', { p_id: id, p })
export const resolverReclamo = (reclamoId: string, decision: 'aceptada' | 'rechazada', argumentos: string) =>
  rpc<void>('csst_resolver_reclamo', { p_reclamo: reclamoId, p_decision: decision, p_argumentos: argumentos })
export const personero = (id: string, padronId: string, candidatoId: string | null, quitar: boolean) =>
  rpc<void>('csst_personero', { p_id: id, p_padron: padronId, p_candidato: candidatoId, p_quitar: quitar })
export const avanzar = (id: string, paso: number) => rpc<void>('csst_avanzar', { p_id: id, p_paso: paso })
export const votacion = (id: string, accion: 'abrir' | 'cerrar') => rpc<string | null>('csst_votacion', { p_id: id, p_accion: accion })
export const resultadosPresenciales = (id: string, votaron: string[], conteo: Record<string, number>) =>
  rpc<void>('csst_resultados_presenciales', { p_id: id, p_votaron: votaron, p_conteo: conteo })
export const proclamar = (id: string, desempate: string[] | null) =>
  rpc<{ empate: boolean; votos?: number; candidatos?: Elegido[] }>('csst_proclamar', { p_id: id, p_desempate: desempate })
export const guardarInstalacion = (id: string, p: Instalacion) => rpc<void>('csst_guardar_instalacion', { p_id: id, p })
export const anular = (id: string, motivo: string) => rpc<void>('csst_anular', { p_id: id, p_motivo: motivo })

export const leerPersonas = () => rpc<PersonaCrc[] | null>('csst_personas', {})
export const marcar = (vinculo: string, etiqueta: 'alta_direccion' | 'personal_confianza', poner: boolean) =>
  rpc<void>('csst_marcar', { p_vinculo: vinculo, p_etiqueta: etiqueta, p_marcar: poner })
export const marcarDocumentos = (etiqueta: 'alta_direccion' | 'personal_confianza', documentos: string[]) =>
  rpc<{ marcados: number; no_encontrados: string[] }>('csst_marcar_documentos', { p_etiqueta: etiqueta, p_documentos: documentos })

// ───── Votación desde la cuenta ─────
export type CandidatoVoto = { id: string; nombre: string; puesto: string | null; area: string | null; foto: string | null }
export type MiVotacion = { proceso_id: string; organo: Organo; anio_inicio: number; anios: number; max_marcas: number; cierre: string | null; ya_vote: boolean; candidatos: CandidatoVoto[] }
export const miVotacion = () => rpc<MiVotacion[]>('csst_mi_votacion', {})
export const votar = (id: string, opciones: string[]) => rpc<void>('csst_votar', { p_id: id, p_opciones: opciones })

// ───── Voto por enlace (sin cuenta) ─────
export async function pedirEnlace(cuerpo: Record<string, unknown>): Promise<Record<string, unknown>> {
  const { data, error } = await db().functions.invoke('votar-enlace', { body: cuerpo })
  if (!error) return data as Record<string, unknown>
  const d = await (error as { context?: Response }).context?.json?.().catch(() => null)
  throw new Error(d?.error ?? 'No hubo respuesta del servidor. Revisa tu señal y reintenta.')
}
export const direccionVoto = (token: string) => `${location.origin}${location.pathname}#/votar/${token}`

// ───── Fechas y días hábiles (la base de datos revisa lo mismo) ─────
export const hoyLima = () => new Date(Date.now() - 5 * 3600_000).toISOString().slice(0, 10)
const aFecha = (iso: string) => new Date(`${iso}T12:00:00Z`)
const aIso = (d: Date) => d.toISOString().slice(0, 10)
/** Calendario laboral del proceso: feriados (de la empresa y propios del proceso) y si se trabaja el sábado o el domingo. */
export type Dias = { feriados: string[]; sab: boolean; dom: boolean }
export const diasDe = (feriados: string[], c: Cronograma): Dias => ({
  feriados: [...feriados, ...(c.feriados_extra ?? [])], sab: !!c.sabado_laborable, dom: !!c.domingo_laborable,
})
export const esHabil = (iso: string, d: Dias) => {
  const w = aFecha(iso).getUTCDay()
  if (d.feriados.includes(iso)) return false
  return w === 6 ? d.sab : w === 0 ? d.dom : true
}
export function masDias(iso: string, n: number) {
  const d = aFecha(iso)
  d.setUTCDate(d.getUTCDate() + n)
  return aIso(d)
}
export function masHabiles(iso: string, n: number, dias: Dias) {
  let d = iso
  let k = 0
  for (let v = 0; k < n && v < 4000; v++) {
    d = masDias(d, 1)
    if (esHabil(d, dias)) k++
  }
  return d
}
/** Primer día hábil desde iso (incluido). */
export function habilDesde(iso: string, dias: Dias) {
  let d = iso
  for (let v = 0; !esHabil(d, dias) && v < 4000; v++) d = masDias(d, 1)
  return d
}
export function habilesEntre(a: string, b: string, dias: Dias) {
  let n = 0
  for (let d = masDias(a, 1); d <= b; d = masDias(d, 1)) if (esHabil(d, dias)) n++
  return n
}

/**
 * Cronograma desde la fecha de la convocatoria con los plazos configurados. Respeta lo que ya está escrito: solo se calculan las
 * fechas que están vacías, encadenadas a la fecha anterior (la que escribió el usuario o la calculada). Sin personeros si se vota en línea.
 */
export function cronogramaSugerido(actual: Cronograma, pl: Plazos, dias: Dias, presencial: boolean): Cronograma {
  const c: Cronograma = { ...actual }
  const conv = c.convocatoria!
  c.inscripcion_desde ||= habilDesde(masDias(conv, 1), dias)
  c.inscripcion_hasta ||= masHabiles(c.inscripcion_desde, Math.max(0, pl.inscripcion_dias_habiles - 1), dias)
  c.publicacion_inscritos ||= masHabiles(c.inscripcion_hasta, 1, dias)
  c.tachas_hasta ||= masHabiles(c.publicacion_inscritos, Math.max(0, pl.tachas_dias_habiles - 1), dias)
  c.publicacion_aptos ||= masHabiles(c.tachas_hasta, 1, dias)
  if (presencial) c.personeros_hasta ||= masHabiles(c.publicacion_aptos, pl.personeros_dias_habiles, dias)
  else delete c.personeros_hasta
  if (!c.eleccion) {
    // Al menos los días hábiles mínimos desde los inscritos y después de los aptos (y de los personeros, si hay).
    let elec = masHabiles(c.publicacion_inscritos, pl.inscritos_a_eleccion_dias_habiles, dias)
    const despues = presencial ? c.personeros_hasta! : c.publicacion_aptos
    if (elec <= despues) elec = masHabiles(despues, 1, dias)
    c.eleccion = elec
  }
  c.hora_inicio ||= '08:00'
  c.hora_fin ||= '12:00'
  c.impugnacion_hasta ||= masHabiles(c.eleccion, Math.max(0, pl.impugnacion_dias_habiles - 1), dias)
  c.instalacion ||= masHabiles(c.eleccion, Math.min(pl.instalacion_dias_habiles, pl.impugnacion_dias_habiles + pl.impugnacion_resolucion_dias_habiles + 1), dias)
  return c
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
export const fechaCorta = (iso?: string | null) => (iso ? iso.split('-').reverse().join('/') : '—')
export function fechaLarga(iso?: string | null, conDia = false) {
  if (!iso) return '____'
  const d = aFecha(iso)
  const t = `${String(d.getUTCDate()).padStart(2, '0')} de ${MESES[d.getUTCMonth()]} de ${d.getUTCFullYear()}`
  return conDia ? `${DIAS[d.getUTCDay()]} ${t}` : t
}

export const periodoTexto = (p: Pick<Proceso, 'anio_inicio' | 'anios'>) => `${p.anio_inicio} - ${p.anio_inicio + p.anios}`
export const nombreOrgano = (o: Organo) => (o === 'comite' ? 'Comité de Seguridad y Salud en el Trabajo' : 'Supervisor de Seguridad y Salud en el Trabajo')
export const TIPO_DOC: Record<string, string> = { dni: 'DNI', ce: 'CE', pas: 'Pasaporte' }

export const NUMEROS = ['cero', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce']
export const enLetras = (n: number) => `${NUMEROS[n] ?? n} (${String(n).padStart(2, '0')})`
