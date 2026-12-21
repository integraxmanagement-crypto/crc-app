import { Eye, Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Ventana } from '../inspecciones/Ventana'
import { ir } from '../ruta'
import { type Perfil, type PersonaVerComo, abrirVerComo, buscarVerComo, salirDeVerComo } from '../sesion'

/**
 * «Ver como» (pedido del dueño, 20/12/2026). Solo el dueño de la plataforma: elige a una persona y recorre la app tal como ella la ve,
 * en SOLO LECTURA (la base de datos rechaza cualquier cambio de esa sesión). Cada uso queda anotado en el servidor.
 */
export function DialogoVerComo({ onCerrar }: { onCerrar: () => void }) {
  const [texto, setTexto] = useState('')
  const [lista, setLista] = useState<PersonaVerComo[] | null>(null)
  const [error, setError] = useState('')
  const [abriendo, setAbriendo] = useState<string | null>(null)
  const consulta = texto.trim()

  useEffect(() => {
    if (consulta.length < 2) return
    let vigente = true
    const espera = setTimeout(() => {
      void buscarVerComo(consulta).then((r) => {
        if (!vigente) return
        if ('error' in r) setError(r.error)
        else {
          setError('')
          setLista(r.lista)
        }
      })
    }, 300)
    return () => {
      vigente = false
      clearTimeout(espera)
    }
  }, [consulta])

  const elegir = async (p: PersonaVerComo) => {
    setAbriendo(p.persona_id)
    setError('')
    const e = await abrirVerComo(p.persona_id)
    if (e) {
      setAbriendo(null)
      setError(e)
      return
    }
    onCerrar()
    ir('/')
  }

  return (
    <Ventana titulo="Ver como" onCerrar={onCerrar} angosta>
      <div className="vc">
        <p className="vc-ayuda">
          Elige a una persona y recorre la app tal como ella la ve. <b>Solo puedes mirar:</b> no se guarda ni se cambia nada desde esa vista.
        </p>
        <label className="buscador">
          <Search aria-hidden="true" />
          <input type="search" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Nombre, documento o empresa" aria-label="Buscar persona" autoComplete="off" />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        {consulta.length < 2 ? (
          <p className="vc-vacio">Escribe al menos 2 letras.</p>
        ) : lista && lista.length === 0 ? (
          <p className="vc-vacio">No hay coincidencias.</p>
        ) : (
          lista && (
            <ul className="vc-lista" aria-label="Personas">
              {lista.map((p) => (
                <li key={p.persona_id}>
                  <button type="button" disabled={abriendo !== null} onClick={() => void elegir(p)}>
                    <span className="vc-nombre">{p.apellidos_nombres}</span>
                    <span className="vc-sub">{[p.rol ?? p.rol_codigo, p.empresa].filter(Boolean).join(' · ')}</span>
                    <span className="vc-doc">{abriendo === p.persona_id ? 'Abriendo…' : p.documento}</span>
                  </button>
                </li>
              ))}
            </ul>
          )
        )}
        {lista && lista.length >= 30 && <p className="vc-vacio">Se muestran las primeras 30. Escribe más para afinar.</p>}
      </div>
    </Ventana>
  )
}

/** Franja fija mientras se mira como otra persona, con el botón para volver a la cuenta del dueño. */
export function AvisoVerComo({ perfil }: { perfil: Perfil }) {
  const [volviendo, setVolviendo] = useState(false)
  const [mensaje, setMensaje] = useState('')
  return (
    <div className="vc-franja no-imprimir" role="status">
      <Eye size={18} aria-hidden="true" />
      <p>
        <b>Estás viendo como {perfil.apellidosNombres}</b>
        <span>{[perfil.rol, perfil.empresa].filter(Boolean).join(' · ')} · Solo lectura: no se puede cambiar nada</span>
        {mensaje && <span>{mensaje}</span>}
      </p>
      <button
        type="button"
        disabled={volviendo}
        onClick={() => {
          setVolviendo(true)
          void salirDeVerComo().then((e) => {
            if (e) setMensaje(e)
            else ir('/')
            setVolviendo(false)
          })
        }}
      >
        Volver a mi cuenta
      </button>
    </div>
  )
}
