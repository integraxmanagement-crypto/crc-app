import { useEffect, useState } from 'react'
import { hoyLocal } from '../inspecciones/ayudas'
import { semanaIso } from '../inspecciones/periodos'
import './fecha-hoy.css'

/**
 * Día, fecha y número de semana debajo del saludo del inicio (pedido del dueño, 04/12/2026). La semana es la ISO (lunes a domingo),
 * la misma del programa anual y de las inspecciones semanales. Se actualiza sola al cambiar el día.
 */
export function FechaHoy() {
  const [hoy, setHoy] = useState(() => hoyLocal())
  useEffect(() => {
    const t = setInterval(() => setHoy((h) => { const n = hoyLocal(); return n === h ? h : n }), 60_000)
    return () => clearInterval(t)
  }, [])
  const [a, m, d] = hoy.split('-').map(Number)
  const texto = new Date(a, m - 1, d).toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  const { semana } = semanaIso(hoy)
  return (
    <p className="fecha-hoy">
      <span>{texto.charAt(0).toLocaleUpperCase('es') + texto.slice(1)}</span>
      <span aria-hidden="true"> · </span>
      <span>Semana {semana}</span>
    </p>
  )
}
