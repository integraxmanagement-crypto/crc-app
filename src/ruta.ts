import { useEffect, useRef, useState } from 'react'

/**
 * Navegación mínima con la parte de la dirección que va después de "#" (por ejemplo #/empresas/123).
 * No necesita librerías y funciona igual instalada en el celular.
 */
export function useRuta(): string[] {
  const leer = () => window.location.hash.replace(/^#\/?/, '').split('/').filter(Boolean)
  const [partes, setPartes] = useState(leer)
  useEffect(() => {
    const cambio = () => {
      setPartes(leer())
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', cambio)
    return () => window.removeEventListener('hashchange', cambio)
  }, [])
  return partes
}

/*
 * Botón «atrás» (pedido del dueño, 17/11/2026): retrocede un solo paso, a la pantalla o ventana anterior, y no hasta el
 * menú principal. Solo la casa (Inicio) o el logo llevan al inicio. Para eso cada entrada del historial lleva su número
 * (crc) dentro de la app, y lo que se abre encima de una pantalla (menú lateral, ventanas, subpantallas) toma su propia
 * entrada: así el botón «atrás» del celular o del navegador lo cierra primero, sin sacar a la persona de la pantalla.
 */
type Estado = { crc: number; capa?: boolean }
type Capa = { pos: number; cerrar: () => void; soloAtras: boolean; plazo?: ReturnType<typeof setTimeout> }
type Destino = { ruta: string; reemplazo: boolean }

let posicion = 0 // número de la entrada actual dentro de la app (0 = la primera que se abrió)
let retirando = 0 // retrocesos pedidos por la app que aún no terminan
let pendiente: Destino | null = null // pantalla a la que ir cuando termine el retroceso
const capas: Capa[] = [] // lo abierto encima de la pantalla; la última es la de arriba
// Aviso de salida (inspección sin terminar): si hay uno, ir() y atras() le preguntan a la persona antes de salir.
let guardia: ((continuar: () => void) => void) | null = null
let saltando = false

const leerEstado = () => {
  const s = window.history.state as Partial<Estado> | null
  return typeof s?.crc === 'number' ? s.crc : null
}

const urlDe = (ruta: string) => `${window.location.pathname}${window.location.search}#${ruta.startsWith('/') ? '' : '/'}${ruta}`

function irAhora(destino: Destino) {
  if (destino.reemplazo) {
    window.history.replaceState({ ...(window.history.state ?? {}), crc: posicion }, '', urlDe(destino.ruta))
    window.dispatchEvent(new HashChangeEvent('hashchange'))
  } else window.location.hash = destino.ruta
}

function iniciarHistorial() {
  if (typeof window === 'undefined') return
  const inicial = leerEstado()
  if (inicial === null) window.history.replaceState({ ...(window.history.state ?? {}), crc: 0 }, '')
  posicion = inicial ?? 0

  window.addEventListener('popstate', () => {
    const n = leerEstado()
    if (retirando > 0) {
      retirando -= 1
      if (n !== null) posicion = n
      if (retirando === 0 && pendiente !== null) {
        const destino = pendiente
        pendiente = null
        irAhora(destino)
      }
      return
    }
    // «Atrás» sobre una entrada de lo abierto encima de la pantalla: se cierra eso y la pantalla se queda donde está.
    const arriba = capas[capas.length - 1]
    if (n !== null && arriba && arriba.pos === posicion && n < posicion) {
      capas.pop()
      posicion = n
      arriba.cerrar()
      return
    }
    if (n !== null) posicion = n
  })

  // Entrada nueva por cambio de dirección (#/…): se le pone su número. Al ir atrás o adelante ya lo trae.
  window.addEventListener('hashchange', () => {
    const n = leerEstado()
    if (n === null) {
      posicion += 1
      window.history.replaceState({ ...(window.history.state ?? {}), crc: posicion }, '')
    } else {
      posicion = n
    }
  })
}
iniciarHistorial()

/** Si hay un aviso de salida activo, pregunta antes; devuelve true cuando la salida quedó en manos de la pregunta. */
function interceptar(accion: () => void): boolean {
  if (!guardia || saltando) return false
  guardia(() => {
    saltando = true
    try {
      accion()
    } finally {
      saltando = false
    }
  })
  return true
}

/** Retira lo abierto encima de la pantalla y va a `destino` cuando termine el retroceso. `extra` = entradas más que se quieren retroceder. */
function retirarCapas(destino: Destino | null, extra: number) {
  const abiertas = capas.splice(0)
  retirando += 1
  pendiente = destino
  abiertas.forEach((c) => !c.soloAtras && c.cerrar())
  window.history.go(-(abiertas.length + extra))
}

/** Va a otra pantalla (queda en el historial, así «atrás» regresa a la actual). */
export function ir(ruta: string) {
  if (interceptar(() => ir(ruta))) return
  if (retirando > 0) {
    pendiente = { ruta, reemplazo: false }
    return
  }
  // Si hay algo abierto encima (menú, ventana…), se retira primero para que «atrás» no tenga entradas sobrantes.
  if (capas.length) return retirarCapas({ ruta, reemplazo: false }, 0)
  window.location.hash = ruta
}

/** Va a otra pantalla sin dejar la actual en el historial (por ejemplo, después de guardar un formulario). */
export function reemplazar(ruta: string) {
  if (retirando > 0) {
    pendiente = { ruta, reemplazo: true }
    return
  }
  if (capas.length) return retirarCapas({ ruta, reemplazo: true }, 0)
  irAhora({ ruta, reemplazo: true })
}

/**
 * Botón «Atrás» de una pantalla: regresa un paso, a la pantalla de la que se vino. Si no hay pantalla anterior dentro de
 * la app (se abrió directo desde un aviso o un enlace), va a `respaldo`, la pantalla de la que cuelga ésta.
 */
export function atras(respaldo: string) {
  if (interceptar(() => atras(respaldo))) return
  if (retirando > 0) return
  if (posicion - capas.length > 0) {
    if (capas.length) retirarCapas(null, 1)
    else window.history.back()
  } else ir(respaldo)
}

/**
 * Lo que se abre encima de una pantalla (menú lateral, ventana, subpantalla) toma una entrada del historial mientras está
 * abierto: el botón «atrás» del celular lo cierra y deja la pantalla como estaba. `cerrar` debe poner `activa` en false.
 * `soloAtras`: `cerrar` se llama únicamente cuando la persona toca «atrás», no cuando la app cambia de pantalla.
 * `ronda`: al cambiar, la entrada se pone de nuevo (para cuando la persona toca «atrás» y decide quedarse).
 */
export function useCapaAtras(activa: boolean, cerrar: () => void, opciones: { soloAtras?: boolean; ronda?: number } = {}) {
  const cierre = useRef(cerrar)
  const propia = useRef<Capa | null>(null)
  const { soloAtras = false, ronda = 0 } = opciones
  useEffect(() => {
    cierre.current = cerrar
  })
  useEffect(() => {
    if (!activa) return
    // El retiro se hace un instante después: así el doble montaje del modo de desarrollo no deja entradas de más.
    let capa = propia.current
    if (capa && capa.plazo !== undefined && capas.includes(capa)) {
      clearTimeout(capa.plazo)
      capa.plazo = undefined
    } else {
      posicion += 1
      capa = { pos: posicion, cerrar: () => cierre.current(), soloAtras }
      window.history.pushState({ crc: capa.pos, capa: true } satisfies Estado, '')
      capas.push(capa)
      propia.current = capa
    }
    const mia = capa
    return () => {
      mia.plazo = setTimeout(() => {
        mia.plazo = undefined
        if (propia.current === mia) propia.current = null
        const i = capas.indexOf(mia)
        if (i === -1) return // ya la retiró el botón «atrás» o un cambio de pantalla
        capas.splice(i, 1)
        // Se cerró con su propio botón: se quita su entrada, si sigue siendo la actual.
        if (leerEstado() === mia.pos && (window.history.state as Partial<Estado> | null)?.capa) {
          retirando += 1
          window.history.back()
        }
      }, 0)
    }
  }, [activa, ronda, soloAtras])
}

/**
 * Aviso de salida (pedido del dueño, 17/11/2026): mientras `activo` (una inspección sin terminar), cualquier salida de la pantalla
 * (el botón «Atrás», el menú, la casa o el «atrás» del celular) pregunta primero. Aceptar sale; Cancelar se queda donde estaba.
 */
export function useAvisoSalida(activo: boolean, mensaje: string, respaldo: string) {
  const [ronda, setRonda] = useState(0)
  const texto = useRef(mensaje)
  useEffect(() => {
    texto.current = mensaje
  })
  useEffect(() => {
    if (!activo) return
    const g = (continuar: () => void) => {
      if (window.confirm(texto.current)) continuar()
    }
    guardia = g
    return () => {
      if (guardia === g) guardia = null
    }
  }, [activo])
  // «Atrás» del celular: la entrada ya se quitó; si la persona acepta salir, se da el paso atrás; si no, se pone de nuevo la entrada.
  useCapaAtras(
    activo,
    () => {
      if (window.confirm(texto.current)) {
        saltando = true
        try {
          atras(respaldo)
        } finally {
          saltando = false
        }
      } else setRonda((r) => r + 1)
    },
    { soloAtras: true, ronda },
  )
}
