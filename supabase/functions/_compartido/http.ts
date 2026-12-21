// Piezas comunes de las funciones del servidor de CRC.
// La clave privada solo existe aquí, dentro de Supabase; nunca llega al navegador.
import { createClient, type SupabaseClient, type User } from 'npm:@supabase/supabase-js@2.118.0'

export const URL_SUPABASE = Deno.env.get('SUPABASE_URL')!

// Claves nuevas (sb_publishable_ / sb_secret_). Las antiguas (anon / service_role) dejan de funcionar
// a fines de 2026 según Supabase; se usan solo si las nuevas no estuvieran disponibles.
function claveNueva(variable: string): string | undefined {
  try {
    return JSON.parse(Deno.env.get(variable) ?? '{}').default
  } catch {
    return undefined
  }
}
export const CLAVE_PUBLICA = claveNueva('SUPABASE_PUBLISHABLE_KEYS') ?? Deno.env.get('SUPABASE_ANON_KEY')!
const CLAVE_PRIVADA = claveNueva('SUPABASE_SECRET_KEYS') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

export const DOMINIO_INTERNO = 'usuarios.crc.invalid'

/** Identificador interno con forma de correo. La terminación .invalid nunca recibe mensajes. */
export function correoInterno(tipo: string, numero: string): string {
  return `${tipo}-${numero.toLowerCase()}@${DOMINIO_INTERNO}`
}

export function normalizarDocumento(numero: unknown): string {
  return String(numero ?? '').toUpperCase().replace(/[\s.-]/g, '')
}

// Desde dónde puede llamar un navegador: la app publicada o una copia de desarrollo en este equipo.
const APP_PUBLICADA = 'https://crc-app-phi.vercel.app'
const permitido = (origen: string) => origen === APP_PUBLICADA || /^http:\/\/localhost:\d{2,5}$/.test(origen)

function cabeceras(origen: string | null): HeadersInit {
  return {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': origen && permitido(origen) ? origen : APP_PUBLICADA,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  }
}

export function responder(req: Request, estado: number, cuerpo: unknown): Response {
  return new Response(estado === 204 ? null : JSON.stringify(cuerpo), { status: estado, headers: cabeceras(req.headers.get('Origin')) })
}

/**
 * ¿El texto es una de las claves privadas del proyecto? Solo lo usa la herramienta de rescate (tarea 3.3),
 * que se corre desde la computadora del dueño, nunca desde la app. Compara sin revelar cuánto coincide.
 */
export function esClavePrivada(texto: string): boolean {
  let todas: string[] = []
  try {
    todas = Object.values(JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}')).map(String)
  } catch { /* sin claves nuevas */ }
  const antigua = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (antigua) todas.push(antigua)
  const a = new TextEncoder().encode(texto)
  return texto.length > 20 && todas.some((clave) => {
    const b = new TextEncoder().encode(clave)
    if (a.length !== b.length) return false
    let diferencia = 0
    for (let i = 0; i < a.length; i++) diferencia |= a[i] ^ b[i]
    return diferencia === 0
  })
}

export function clienteAdmin(): SupabaseClient {
  return createClient(URL_SUPABASE, CLAVE_PRIVADA, { auth: { persistSession: false, autoRefreshToken: false } })
}

/**
 * Cliente para verificar contraseñas. Pasa a Supabase la dirección de internet de la persona,
 * para que su límite de intentos sea por persona y no por servidor (requiere "IP Address Forwarding"
 * activado en el panel; si no lo está, Supabase ignora el dato).
 */
export function clienteIngreso(ip: string | null): SupabaseClient {
  return createClient(URL_SUPABASE, CLAVE_PRIVADA, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: ip ? { 'sb-forwarded-for': ip } : {} },
  })
}

/** Cliente que actúa COMO la persona que llama: RLS y permisos aplican igual que en la app. */
export function clienteComo(token: string): SupabaseClient {
  return createClient(URL_SUPABASE, CLAVE_PUBLICA, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  })
}

/** Verifica la sesión de quien llama con Supabase. Devuelve null si no es válida. */
export async function quienLlama(req: Request): Promise<{ usuario: User; token: string } | null> {
  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') ?? ''
  if (!token) return null
  const admin = clienteAdmin()
  const { data, error } = await admin.auth.getUser(token)
  if (error || !data.user) return null
  // «Ver como» (20/12/2026): una sesión abierta por el dueño para mirar como otra persona es de solo lectura.
  // Estas funciones escriben con la clave privada y no pasan por el seguro de las tablas, así que aquí se rechaza la sesión entera.
  const sesionId = idDeSesion(token)
  if (sesionId) {
    const { data: viendo } = await admin.from('ver_como_sesiones').select('session_id').eq('session_id', sesionId).maybeSingle()
    if (viendo) return null
  }
  return { usuario: data.user, token }
}

/** Identificador de la sesión de Supabase que va dentro del token (ya verificado por quien llama a esto). */
export function idDeSesion(token: string): string | null {
  try {
    const carga = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    const id = JSON.parse(atob(carga.padEnd(Math.ceil(carga.length / 4) * 4, '='))).session_id
    return typeof id === 'string' && /^[0-9a-f-]{36}$/i.test(id) ? id : null
  } catch {
    return null
  }
}

/**
 * Tope de pedidos por persona y función (revisión de seguridad, punto 9; 01/12/2026). Cuenta en la base de datos los usos de
 * la última hora (public.consumir_cupo, donde están los topes). Devuelve la respuesta «demasiados pedidos» o null si puede seguir.
 * Si el contador fallara, no se frena el trabajo: queda anotado en los registros del servidor.
 */
export async function topeDePedidos(req: Request, personaId: string, accion: string): Promise<Response | null> {
  const { data, error } = await clienteAdmin().rpc('consumir_cupo', { p_persona: personaId, p_accion: accion })
  if (error) {
    console.error('consumir_cupo', accion, error.message)
    return null
  }
  if (data?.permitido) return null
  return responder(req, 429, {
    error: `Hiciste demasiados pedidos seguidos (el tope es ${data?.tope} por hora). Espera unos ${data?.minutos} minutos e intenta de nuevo.`,
  })
}

/** Lee el cuerpo JSON. Por defecto hasta 10 000 caracteres; la carga de personal permite más (hasta 300 filas). */
export async function leerJson(req: Request, maximo = 10_000): Promise<Record<string, unknown> | null> {
  try {
    const texto = await req.text()
    if (texto.length > maximo) return null
    const datos = JSON.parse(texto)
    return datos && typeof datos === 'object' && !Array.isArray(datos) ? datos : null
  } catch {
    return null
  }
}
