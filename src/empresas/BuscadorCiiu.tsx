import { Search, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { type Ciiu, buscarCiiu } from './datos'

export const MAX_CIIU = 10

/** Elegir una o varias actividades del catálogo oficial CIIU, buscando por código o por palabras. La primera es la principal. */
export function BuscadorCiiu({ elegidos, onAgregar, onQuitar }: { elegidos: Ciiu[]; onAgregar: (c: Ciiu) => void; onQuitar: (codigo: string) => void }) {
  const [texto, setTexto] = useState('')
  const [resultados, setResultados] = useState<Ciiu[]>([])
  const [buscando, setBuscando] = useState(false)
  const lleno = elegidos.length >= MAX_CIIU

  useEffect(() => {
    if (texto.trim().length < 2) return
    let vigente = true
    const t = setTimeout(() => {
      setBuscando(true)
      buscarCiiu(texto)
        .then((r) => vigente && setResultados(r))
        .catch(() => vigente && setResultados([]))
        .finally(() => vigente && setBuscando(false))
    }, 250)
    return () => {
      vigente = false
      clearTimeout(t)
    }
  }, [texto])

  return (
    <div className="field">
      <span>Actividades económicas (CIIU Rev. 4 de SUNAT)</span>
      {elegidos.length > 0 && (
        <ul className="ciiu-elegidos">
          {elegidos.map((c, i) => (
            <li key={c.codigo} className="ciiu-elegido">
              <span>
                <b>{c.codigo}</b> · {c.descripcion} {i === 0 && <em>(principal)</em>}
              </span>
              <button type="button" className="btn-link" onClick={() => onQuitar(c.codigo)} aria-label={`Quitar CIIU ${c.codigo}`}>
                <X size={16} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <span className="buscador">
        <Search aria-hidden="true" />
        <input
          type="search"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          disabled={lleno}
          placeholder={lleno ? `Máximo ${MAX_CIIU} códigos` : elegidos.length ? 'Agregar otro código o palabra…' : 'Escribe un código o una palabra (p. ej. minería)'}
          aria-label="Buscar actividad CIIU"
        />
      </span>
      {texto.trim().length >= 2 && !lleno && (
        <ul className="ciiu-resultados" role="listbox" aria-label="Resultados del catálogo CIIU">
          {buscando && !resultados.length && <li className="vacio">Buscando…</li>}
          {!buscando && !resultados.length && <li className="vacio">Sin resultados. Prueba con otra palabra.</li>}
          {resultados.map((c) => {
            const ya = elegidos.some((e) => e.codigo === c.codigo)
            return (
              <li key={c.codigo}>
                <button
                  type="button"
                  role="option"
                  aria-selected={ya}
                  disabled={ya}
                  onClick={() => {
                    onAgregar(c)
                    setTexto('')
                  }}
                >
                  <b>{c.codigo}</b> {c.descripcion} {ya && '✓'}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
