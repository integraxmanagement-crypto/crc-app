// Memoria corta para las listas que casi no cambian (sedes, áreas, formatos, tipos de activo, catálogo de EPP,
// columnas de las matrices, personas). Decisión del dueño, 16/11/2026.
//  · Solo vive en la memoria de esta pestaña: no se guarda en el equipo y se borra al cerrar sesión o cambiar de cuenta.
//  · Lo guardado sirve hasta 5 minutos. Pasados 30 segundos se entrega igual, pero se refresca por detrás para la próxima vez.
//  · Cualquier acción que guarda algo en el servidor borra toda la memoria (ver supabase.ts): tras un cambio propio, todo se lee de nuevo.
//  · No guarda permisos ni datos que cambian seguido (inspecciones, hallazgos, planes, PASST): esos se leen siempre en vivo.
type Entrada = { valor?: unknown; cuando: number; enCurso?: Promise<unknown> }

const FRESCO_MS = 30_000
const MAXIMO_MS = 5 * 60_000
const memoria = new Map<string, Entrada>()
// Sube cada vez que se borra la memoria: una respuesta pedida antes del borrado ya no se guarda.
let generacion = 0

function pedir<T>(clave: string, traer: () => Promise<T>): Promise<T> {
  const previa = memoria.get(clave)
  if (previa?.enCurso) return previa.enCurso as Promise<T>
  const g = generacion
  const enCurso: Promise<T> = traer().then(
    (valor) => {
      if (g === generacion) memoria.set(clave, { valor, cuando: Date.now() })
      return valor
    },
    (error: unknown) => {
      // Un fallo no se guarda: si había un valor anterior, se conserva hasta que venza.
      const e = memoria.get(clave)
      if (g === generacion && e?.enCurso === enCurso) {
        if ('valor' in e) memoria.set(clave, { valor: e.valor, cuando: e.cuando })
        else memoria.delete(clave)
      }
      throw error
    },
  )
  memoria.set(clave, { ...(previa ?? { cuando: 0 }), enCurso })
  return enCurso
}

/** Entrega lo guardado si tiene menos de 5 minutos (y lo refresca por detrás si pasó de 30 segundos); si no, lo pide. */
export function conMemoria<T>(clave: string, traer: () => Promise<T>): Promise<T> {
  const e = memoria.get(clave)
  if (e && 'valor' in e) {
    const edad = Date.now() - e.cuando
    if (edad < MAXIMO_MS) {
      if (edad > FRESCO_MS) pedir(clave, traer).catch(() => {})
      // Se entrega una copia: quien la reciba puede ordenarla o cambiarla sin tocar lo guardado.
      return Promise.resolve(structuredClone(e.valor) as T)
    }
  }
  return pedir(clave, traer).then((v) => structuredClone(v))
}

/** Borra toda la memoria (al guardar algo en el servidor, al cerrar sesión o al cambiar de cuenta). */
export function olvidarTodo() {
  generacion += 1
  memoria.clear()
}
