import { Lightbulb, Send } from 'lucide-react'
import { type FormEvent, useState } from 'react'
import { Aviso } from '../empresas/campos'
import { Ventana } from '../inspecciones/Ventana'
import type { Perfil } from '../sesion'
import { enviarIdea } from './datos'

/**
 * «¿Cómo podemos mejorar?» (pedido del dueño, 17/11/2026): botón de la barra superior. Abre una ventana que pide el nombre y,
 * debajo, la idea. Solo el dueño de la plataforma la ve después.
 */
export function BotonIdea({ perfil, online }: { perfil: Perfil; online: boolean }) {
  const [abierta, setAbierta] = useState(false)
  return (
    <>
      <button type="button" className="boton-idea" aria-label="¿Cómo podemos mejorar? Envíanos tu idea" title="¿Cómo podemos mejorar? Envíanos tu idea" onClick={() => setAbierta(true)}>
        <Lightbulb size={18} aria-hidden="true" />
        <span className="boton-idea-texto">
          <small>¿Cómo podemos mejorar?</small>
          <b>Envíanos tu idea</b>
        </span>
      </button>
      {abierta && <VentanaIdea perfil={perfil} online={online} onCerrar={() => setAbierta(false)} />}
    </>
  )
}

function VentanaIdea({ perfil, online, onCerrar }: { perfil: Perfil; online: boolean; onCerrar: () => void }) {
  const [nombre, setNombre] = useState(perfil.apellidosNombres)
  const [idea, setIdea] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [listo, setListo] = useState(false)

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (nombre.trim().length < 2) return setError('Escribe tu nombre.')
    if (idea.trim().length < 5) return setError('Cuéntanos tu idea (al menos unas palabras).')
    setEnviando(true)
    try {
      await enviarIdea(nombre.trim(), idea.trim())
      setListo(true)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setEnviando(false)
    }
  }

  return (
    <Ventana titulo="¿Cómo podemos mejorar?" onCerrar={onCerrar}>
      {listo ? (
        <div className="subform">
          <p className="aviso-ok" role="status">¡Gracias! Recibimos tu idea.</p>
          <div className="acciones">
            <button className="btn" type="button" onClick={onCerrar}>Cerrar</button>
          </div>
        </div>
      ) : (
        <form className="subform" onSubmit={(e) => void enviar(e)}>
          <label className="field">
            <span>Tu nombre</span>
            <input type="text" value={nombre} maxLength={120} autoComplete="name" onChange={(e) => setNombre(e.target.value)} />
          </label>
          <label className="field">
            <span>Tu idea</span>
            <textarea rows={5} value={idea} maxLength={2000} placeholder="Cuéntanos qué podemos mejorar o qué te gustaría que tuviera la plataforma." onChange={(e) => setIdea(e.target.value)} />
          </label>
          {!online && <p className="aviso-suave">Para enviar tu idea necesitas señal.</p>}
          <Aviso>{error}</Aviso>
          <div className="acciones">
            <button className="btn" type="submit" disabled={enviando || !online}>
              <Send size={18} aria-hidden="true" /> {enviando ? 'Enviando…' : 'Enviar idea'}
            </button>
          </div>
        </form>
      )}
    </Ventana>
  )
}
