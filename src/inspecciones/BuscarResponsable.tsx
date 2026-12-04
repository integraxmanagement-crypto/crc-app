import { useId, useState } from 'react'
import './botiquines.css'

/**
 * Responsable de un plan de acción con buscador (pedido del dueño, 03/12/2026): en vez de una lista larga con todos los trabajadores,
 * se escribe parte del nombre o apellido y salen las coincidencias (hasta 8); al elegir una persona queda su nombre y «Cambiar».
 */
type Persona = { persona_id: string; apellidos_nombres: string }
const sinTildes = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

export function BuscarResponsable({ personas, valor, onCambio, etiqueta = 'Responsable' }: {
  personas: Persona[]; valor: string | null; onCambio: (id: string | null) => void; etiqueta?: string
}) {
  const [texto, setTexto] = useState('')
  const [abierto, setAbierto] = useState(false)
  const lista = useId()
  const elegido = valor ? personas.find((p) => p.persona_id === valor) : null
  if (elegido) {
    return (
      <div className="bq-resp-elegido">
        <span>{elegido.apellidos_nombres}</span>
        <button className="btn-link" type="button" onClick={() => (onCambio(null), setTexto(''))}>Cambiar</button>
      </div>
    )
  }
  // Todas las palabras escritas deben estar en el nombre (sin importar tildes, mayúsculas ni el orden).
  const palabras = sinTildes(texto).split(/\s+/).filter(Boolean)
  const coinciden = palabras.length ? personas.filter((p) => palabras.every((w) => sinTildes(p.apellidos_nombres).includes(w))) : []
  return (
    <div className="bq-resp">
      <input type="search" role="combobox" aria-expanded={abierto && palabras.length > 0} aria-controls={lista} aria-autocomplete="list" aria-label={etiqueta}
        placeholder={`${etiqueta}: escribe su nombre…`} autoComplete="off" value={texto}
        onChange={(e) => (setTexto(e.target.value), setAbierto(true))} onFocus={() => setAbierto(true)} onBlur={() => setAbierto(false)} />
      {abierto && palabras.length > 0 && (
        <ul id={lista} className="bq-resp-lista">
          {coinciden.length ? coinciden.slice(0, 8).map((p) => (
            <li key={p.persona_id}>
              {/* mouseDown evita que el campo pierda el foco antes de elegir */}
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => (onCambio(p.persona_id), setTexto(''), setAbierto(false))}>{p.apellidos_nombres}</button>
            </li>
          )) : <li className="bq-resp-vacio">Nadie coincide con lo escrito.</li>}
          {coinciden.length > 8 && <li className="bq-resp-vacio">Hay más: escribe más letras para acotar.</li>}
        </ul>
      )}
    </div>
  )
}
