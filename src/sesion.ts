import { useCallback, useEffect, useState } from 'react'
import { FunctionsHttpError } from '@supabase/supabase-js'
import { supabase } from './supabase'

export const TIPOS_DOCUMENTO = [
  { codigo: 'dni', nombre: 'DNI', patron: /^[0-9]{8}$/, ayuda: '8 dígitos' },
  { codigo: 'ce', nombre: 'Carnet de extranjería', patron: /^[A-Z0-9]{6,12}$/, ayuda: '6 a 12 letras o números' },
  { codigo: 'pas', nombre: 'Pasaporte', patron: /^[A-Z0-9]{6,12}$/, ayuda: '6 a 12 letras o números' },
] as const

export type TipoDocumento = (typeof TIPOS_DOCUMENTO)[number]['codigo']

export function normalizarDocumento(numero: string) {
  return numero.toUpperCase().replace(/[\s.-]/g, '')
}

export type Perfil = {
  id: string
  apellidosNombres: string
  numeroDocumento: string | null // no se guarda en el equipo; solo se conoce con señal
  debeCambiarContrasena: boolean
  esDueno: boolean
  empresa: string | null
  empresaId: string | null
  rol: string | null
  rolCodigo: string | null // p. ej. 'admin_empresa'; decide qué pantallas se muestran (los permisos reales los da la base de datos)
  puesto: string | null
  area: string | null
  // Sedes de la cuenta (etapa 1 del punto 2). El administrador general ve todas las sedes de la empresa; las demás cuentas, las suyas.
  sedes: { id: string; nombre: string }[]
  // Permisos reales de la cuenta (los de su rol más las facultades que le marcó el administrador). La base de datos decide; esto solo ordena las pantallas.
  permisos: string[]
  // Términos y política de privacidad (punto 5): versión vigente según el servidor y si esta persona ya la aceptó.
  terminosVersion: string | null
  terminosAceptados: boolean
  // «Ver como» (20/12/2026): la sesión la abrió el dueño de la plataforma para mirar como esta persona. Solo se puede mirar, no cambiar nada.
  soloLectura: boolean
}

/** ¿La cuenta tiene este permiso (por su rol o por una facultad marcada)? El dueño de la plataforma no pasa por aquí. */
export const puede = (perfil: Perfil, permiso: string) => perfil.permisos.includes(permiso)

/** Administrador general (ve todas las sedes) o de una sede: ambos manejan personas y programas, cada uno en su alcance. */
export const esAdminDeEmpresa = (perfil: Perfil) => perfil.rolCodigo === 'admin_empresa' || perfil.rolCodigo === 'admin_sede'

export type Sesion =
  | { fase: 'cargando' }
  | { fase: 'fuera'; aviso?: string }
  | { fase: 'dentro'; perfil: Perfil }

const CLAVE_PERFIL = 'crc.perfil'

function guardarPerfil(perfil: Perfil | null) {
  try {
    if (perfil) localStorage.setItem(CLAVE_PERFIL, JSON.stringify({ ...perfil, numeroDocumento: null }))
    else localStorage.removeItem(CLAVE_PERFIL)
  } catch {
    // Sin almacenamiento disponible: la app sigue funcionando con señal.
  }
}

function perfilGuardado(id: string): Perfil | null {
  try {
    const p = JSON.parse(localStorage.getItem(CLAVE_PERFIL) ?? 'null') as Perfil | null
    return p?.id === id ? { ...p, sedes: p.sedes ?? [], permisos: p.permisos ?? [], terminosVersion: p.terminosVersion ?? null, terminosAceptados: p.terminosAceptados ?? false, soloLectura: p.soloLectura ?? false } : null
  } catch {
    return null
  }
}

/** Una sola llamada al servidor trae todo el perfil (antes eran 6 o 7 consultas). Corre con las reglas de quien consulta. */
type PerfilServidor = {
  apellidos_nombres: string
  numero_documento: string | null
  debe_cambiar_contrasena: boolean
  contrasena_vencida: boolean
  es_dueno: boolean
  vinculo: { puesto: string | null; area: string | null; empresa_id: string; rol: string; empresa: string | null; rol_nombre: string | null } | null
  sedes: { id: string; nombre: string }[]
  permisos: string[]
  terminos_version: string | null
  terminos_aceptados_en: string | null
}

async function leerPerfil(id: string): Promise<Perfil | null> {
  if (!supabase) return null
  const { data, error } = await supabase.rpc('mi_perfil')
  if (error) throw new Error('sin respuesta')
  const p = data as PerfilServidor | null
  if (!p) return null
  const v = p.vinculo
  if (!v && !p.es_dueno) return null
  // Si no se puede saber, se trata como sesión normal: el seguro de verdad está en la base de datos, esto solo ordena las pantallas.
  const { data: soloLectura } = await supabase.rpc('ver_como_activo')
  return {
    id,
    apellidosNombres: p.apellidos_nombres,
    numeroDocumento: p.numero_documento,
    // Clave vencida (administradores, 90 días, si la empresa lo tiene encendido) se trata igual que «debe cambiarla».
    debeCambiarContrasena: p.debe_cambiar_contrasena || p.contrasena_vencida === true,
    esDueno: p.es_dueno,
    empresa: v?.empresa ?? null,
    empresaId: v?.empresa_id ?? null,
    rol: v?.rol_nombre ?? null,
    rolCodigo: v?.rol ?? null,
    puesto: v?.puesto ?? null,
    area: v?.area ?? null,
    sedes: [...(p.sedes ?? [])].sort((x, y) => x.nombre.localeCompare(y.nombre, 'es')),
    permisos: p.permisos ?? [],
    terminosVersion: p.terminos_version ?? null,
    terminosAceptados: Boolean(p.terminos_aceptados_en),
    soloLectura: soloLectura === true,
  }
}

const AVISO_INHABILITADA = 'Tu cuenta está inhabilitada. Consulta con el administrador de tu empresa.'

/** Estado de la sesión. Con señal, revisa en el servidor que la cuenta siga habilitada. */
export function useSesion(online: boolean) {
  const [sesion, setSesion] = useState<Sesion>(() => (supabase ? { fase: 'cargando' } : { fase: 'fuera' }))

  const cargar = useCallback(async (id: string) => {
    try {
      const perfil = await leerPerfil(id)
      if (!perfil) {
        await supabase?.auth.signOut({ scope: 'local' })
        guardarPerfil(null)
        setSesion({ fase: 'fuera', aviso: AVISO_INHABILITADA })
        return
      }
      guardarPerfil(perfil)
      setSesion({ fase: 'dentro', perfil })
    } catch {
      // Sin respuesta (p. ej. sin señal): se usa lo último que se supo de esta persona.
      const guardado = perfilGuardado(id)
      setSesion(guardado ? { fase: 'dentro', perfil: guardado } : { fase: 'fuera', aviso: 'Necesitas señal para ingresar.' })
    }
  }, [])

  useEffect(() => {
    if (!supabase) return
    const { data } = supabase.auth.onAuthStateChange((evento, s) => {
      // Se deja correr aparte: Supabase recomienda no esperar otras consultas dentro de este aviso.
      setTimeout(() => {
        if (!s) {
          guardarPerfil(null)
          setSesion((antes) => (antes.fase === 'fuera' ? antes : { fase: 'fuera' }))
        } else if (evento === 'INITIAL_SESSION' || evento === 'SIGNED_IN') {
          void cargar(s.user.id)
        }
      }, 0)
    })
    return () => data.subscription.unsubscribe()
  }, [cargar])

  // Al volver la señal: renueva el permiso. Si la persona fue cesada, el servidor lo niega y se cierra la sesión.
  const idDentro = sesion.fase === 'dentro' ? sesion.perfil.id : null
  useEffect(() => {
    if (!supabase || !online || !idDentro) return
    const id = idDentro
    let activo = true
    supabase.auth.refreshSession().then(async ({ error }) => {
      if (!activo) return
      if (!error) {
        void cargar(id)
        return
      }
      if (error.name === 'AuthRetryableFetchError') return // sin respuesta: se vuelve a revisar cuando regrese la señal
      const cesada = error.message.includes('inhabilitada')
      if (!cesada) {
        // Con la app abierta en dos pestañas, la otra pudo renovar el permiso al mismo tiempo (el anterior deja de servir)
        // o cerrar la sesión. Si sigue habiendo una sesión guardada, se continúa con ella; si no, ya se pasó a «fuera».
        // Antes esto cerraba la sesión en todas las pestañas apenas se ingresaba (corregido el 30/11/2026).
        const { data } = await supabase!.auth.getSession()
        if (!activo) return
        if (data.session) {
          void cargar(id)
          return
        }
        if (error.name === 'AuthSessionMissingError') return
      }
      await supabase?.auth.signOut({ scope: 'local' })
      guardarPerfil(null)
      setSesion({ fase: 'fuera', aviso: cesada ? AVISO_INHABILITADA : 'Tu sesión terminó. Vuelve a ingresar.' })
    })
    return () => {
      activo = false
    }
  }, [online, idDentro, cargar])

  const recargar = useCallback(() => {
    if (sesion.fase === 'dentro') void cargar(sesion.perfil.id)
  }, [sesion, cargar])

  return { sesion, recargar }
}

/**
 * Ingresa con documento y contraseña a través de la función "ingresar" del servidor, que anota cada intento
 * y bloquea por un rato tras varios fallos. Devuelve un mensaje de error en lenguaje simple, o null si entró.
 * El servidor responde lo mismo si el documento no existe o si la contraseña está mal.
 */
export async function ingresar(tipo: TipoDocumento, numero: string, clave: string): Promise<string | null> {
  if (!supabase) return 'La app aún no está conectada a la base de datos.'
  if (!navigator.onLine) return 'Sin conexión. Necesitas señal para ingresar.'
  const { data, error } = await supabase.functions.invoke('ingresar', {
    body: { tipo_documento: tipo, numero_documento: normalizarDocumento(numero), contrasena: clave },
  })
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const cuerpo = await error.context.json().catch(() => null)
      if (cuerpo?.error) return String(cuerpo.error)
    }
    return navigator.onLine ? 'No se pudo ingresar. Intenta de nuevo en unos minutos.' : 'Sin conexión. Necesitas señal para ingresar.'
  }
  const { error: errorSesion } = await supabase.auth.setSession({ access_token: data.access_token, refresh_token: data.refresh_token })
  return errorSesion ? 'No se pudo abrir la sesión. Intenta de nuevo.' : null
}

/** Registra en el servidor que la persona acepta esta versión de los términos y la política de privacidad. Devuelve un error en lenguaje simple, o null. */
export async function aceptarTerminos(version: string): Promise<string | null> {
  if (!supabase) return 'La app aún no está conectada a la base de datos.'
  if (!navigator.onLine) return 'Necesitas señal para registrar tu aceptación.'
  const { error } = await supabase.rpc('aceptar_terminos', { p_version: version })
  if (!error) return null
  return /cambiaron/.test(error.message) ? error.message : 'No se pudo registrar tu aceptación. Revisa tu señal e intenta de nuevo.'
}

export async function salir() {
  guardarPerfil(null)
  localStorage.removeItem(CLAVE_DUENO_VER_COMO)
  await supabase?.auth.signOut({ scope: 'local' })
}

// ───── «Ver como» (20/12/2026) ─────
// El dueño de la plataforma abre una sesión de SOLO LECTURA como otra persona. Su propia sesión se guarda aquí mientras tanto
// para volver a ella con un botón. La sesión de la otra persona no sirve para escribir: lo impide la base de datos.
const CLAVE_DUENO_VER_COMO = 'crc.ver-como.dueno'

export type PersonaVerComo = { persona_id: string; apellidos_nombres: string; documento: string; empresa: string; rol_codigo: string; rol: string | null }

/** Busca personas para mirar como ellas (solo el dueño). Devuelve las coincidencias o un mensaje de error en lenguaje simple. */
export async function buscarVerComo(texto: string): Promise<{ lista: PersonaVerComo[] } | { error: string }> {
  if (!supabase) return { error: 'La app aún no está conectada a la base de datos.' }
  if (!navigator.onLine) return { error: 'Sin conexión. Necesitas señal.' }
  const { data, error } = await supabase.rpc('ver_como_lista', { p_buscar: texto })
  if (error) return { error: error.code === '42501' ? 'No tienes permiso para esto.' : 'No se pudo buscar. Intenta de nuevo.' }
  return { lista: (data ?? []) as PersonaVerComo[] }
}

/** Abre la app como esa persona, en solo lectura. Devuelve un mensaje de error en lenguaje simple, o null si se abrió. */
export async function abrirVerComo(personaId: string): Promise<string | null> {
  if (!supabase) return 'La app aún no está conectada a la base de datos.'
  if (!navigator.onLine) return 'Sin conexión. Necesitas señal.'
  const { data: mia } = await supabase.auth.getSession()
  if (!mia.session) return 'Tu sesión terminó. Vuelve a ingresar.'
  const { data, error } = await supabase.functions.invoke('ver-como', { body: { persona_id: personaId } })
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const cuerpo = await error.context.json().catch(() => null)
      if (cuerpo?.error) return String(cuerpo.error)
    }
    return 'No se pudo abrir la vista. Intenta de nuevo.'
  }
  localStorage.setItem(CLAVE_DUENO_VER_COMO, JSON.stringify({ access_token: mia.session.access_token, refresh_token: mia.session.refresh_token }))
  guardarPerfil(null)
  const { error: errorSesion } = await supabase.auth.setSession({ access_token: data.access_token, refresh_token: data.refresh_token })
  if (errorSesion) {
    localStorage.removeItem(CLAVE_DUENO_VER_COMO)
    await supabase.auth.setSession({ access_token: mia.session.access_token, refresh_token: mia.session.refresh_token })
    return 'No se pudo abrir la vista. Intenta de nuevo.'
  }
  return null
}

/** Vuelve a la cuenta del dueño. Si su sesión guardada ya no sirve, se pide ingresar de nuevo. */
export async function salirDeVerComo(): Promise<string | null> {
  if (!supabase) return null
  let guardada: { access_token: string; refresh_token: string } | null = null
  try {
    guardada = JSON.parse(localStorage.getItem(CLAVE_DUENO_VER_COMO) ?? 'null')
  } catch { /* se pide ingresar */ }
  localStorage.removeItem(CLAVE_DUENO_VER_COMO)
  guardarPerfil(null)
  // Se pasa directo a la sesión del dueño (sin cerrar antes la otra) para no mostrar la pantalla de ingreso un instante.
  // La sesión de la otra persona ya no tiene dónde guardarse y de todos modos solo sirve para mirar.
  const { error } = guardada ? await supabase.auth.setSession(guardada) : { error: true }
  if (!error) return null
  await supabase.auth.signOut({ scope: 'local' })
  return 'Terminó la vista. Ingresa con tu cuenta.'
}

/** Cambia la contraseña en el servidor, que aplica las reglas de CRC. Devuelve un error en lenguaje simple, o null. */
export async function cambiarContrasena(actual: string, nueva: string): Promise<string | null> {
  if (!supabase) return 'La app aún no está conectada a la base de datos.'
  if (!navigator.onLine) return 'Sin conexión. Necesitas señal para cambiar tu contraseña.'
  const { data, error } = await supabase.functions.invoke('cambiar-contrasena', {
    body: { contrasena_actual: actual, contrasena_nueva: nueva },
  })
  if (!error) {
    // El cambio cierra todas las sesiones; el servidor entrega una nueva para este equipo.
    if (data?.access_token) await supabase.auth.setSession({ access_token: data.access_token, refresh_token: data.refresh_token })
    return null
  }
  if (error instanceof FunctionsHttpError) {
    const cuerpo = await error.context.json().catch(() => null)
    if (cuerpo?.error) return String(cuerpo.error)
  }
  return 'No se pudo cambiar la contraseña. Intenta de nuevo.'
}

/** Revisión rápida en el equipo (la definitiva la hace el servidor). */
export function revisarContrasena(nueva: string, repetida: string, numeroDocumento: string | null): string | null {
  if (nueva.length < 8) return 'Debe tener al menos 8 caracteres.'
  if (nueva.length > 64) return 'Debe tener como máximo 64 caracteres.'
  const faltan = [
    [/[a-z]/.test(nueva), 'una minúscula'],
    [/[A-Z]/.test(nueva), 'una mayúscula'],
    [/[0-9]/.test(nueva), 'un número'],
    [/[!@#$%^&*()_+\-=[\]{};'\\:"|<>?,./`~]/.test(nueva), 'un símbolo (por ejemplo - ! # ?)'],
  ]
    .filter(([cumple]) => !cumple)
    .map(([, texto]) => texto)
  if (faltan.length) return `Le falta: ${faltan.join(', ')}.`
  if (numeroDocumento && nueva.toUpperCase().includes(numeroDocumento)) return 'No puede contener tu número de documento.'
  if (nueva !== repetida) return 'Las dos contraseñas no coinciden.'
  return null
}
