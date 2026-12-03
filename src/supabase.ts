import { createClient } from '@supabase/supabase-js'
import { olvidarTodo } from './cache'

// Las claves vienen de variables de entorno (.env.local en el equipo, o Vercel al publicar).
// Solo se usa la clave PÚBLICA; los datos los protegen las reglas de seguridad por fila (RLS).
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined

export const supabase = url && key ? createClient(url, key) : null

// ───── Memoria corta de listas (ver cache.ts): se borra sola cuando algo cambia ─────
// Toda escritura pasa por una acción del servidor (rpc) o una función (functions.invoke); nadie escribe directo en las tablas.
// Por eso basta con borrar la memoria en cada acción que NO esté en esta lista de solo lectura. Ante la duda, se borra.
const SOLO_LECTURA = new Set([
  'avance_periodo',
  'buscar_trabajadores_epp',
  'cap_examen',
  'cap_matriz',
  'cap_mis_capacitaciones',
  'cap_preparar',
  'condiciones_abiertas_ipf',
  'contactos_equipo_sst',
  'contrasena_vencida',
  'equipo_sst_habilitado',
  'gestores_para_vincular',
  'est_gestores',
  'est_mi_acceso',
  'mi_perfil',
  'mis_avisos',
  'mis_actividades_passt',
  'mis_permisos',
  'numero_trabajadores',
  'passt_ejecucion',
  'passt_hallazgos',
  'passt_responsables',
  'passt_trabajadores',
  'personas_de_mi_empresa',
  'personas_de_sede',
  'preparar_condiciones',
  'trabajadores_para_administrador',
  'uso_almacenamiento',
])

type Respuesta = (r: unknown) => unknown
type Consulta = { then: (ok?: Respuesta, mal?: Respuesta) => unknown }

if (supabase) {
  const cliente = supabase
  const rpcOriginal = cliente.rpc.bind(cliente) as unknown as (nombre: string, ...resto: unknown[]) => Consulta
  ;(cliente as unknown as { rpc: unknown }).rpc = (nombre: string, ...resto: unknown[]) => {
    const consulta = rpcOriginal(nombre, ...resto)
    if (!SOLO_LECTURA.has(nombre)) {
      // Se borra al pedirla y otra vez al terminar: una lista leída mientras se guardaba no queda en memoria con el dato viejo.
      olvidarTodo()
      const thenOriginal = consulta.then.bind(consulta)
      consulta.then = (ok, mal) =>
        thenOriginal(
          (r) => {
            olvidarTodo()
            return ok ? ok(r) : r
          },
          (e) => {
            olvidarTodo()
            if (mal) return mal(e)
            throw e
          },
        )
    }
    return consulta
  }
  // «functions» se arma de nuevo cada vez que se pide, así que se envuelve al pedirlo (no una sola vez).
  const pedirFunciones = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(cliente), 'functions')?.get
  if (pedirFunciones) {
    Object.defineProperty(cliente, 'functions', {
      configurable: true,
      get() {
        const funciones = pedirFunciones.call(cliente) as { invoke: (nombre: string, opciones?: unknown) => Promise<unknown> }
        const invocarOriginal = funciones.invoke.bind(funciones)
        funciones.invoke = (nombre, opciones) => {
          olvidarTodo()
          return invocarOriginal(nombre, opciones).finally(olvidarTodo)
        }
        return funciones
      },
    })
  }
  // Al ingresar, salir o cambiar de cuenta no queda nada de la sesión anterior.
  cliente.auth.onAuthStateChange((evento) => {
    if (evento !== 'TOKEN_REFRESHED') olvidarTodo()
  })
}
