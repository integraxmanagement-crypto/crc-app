import { ArrowLeft, MessageSquareReply } from 'lucide-react'
import { type FormEvent, useCallback, useEffect, useState } from 'react'
import { Esqueleto } from '../Esqueleto'
import { Aviso, Seccion } from '../empresas/campos'
import { nombresDe } from '../solicitudes/datos'
import { atras } from '../ruta'
import { type Idea, type RespuestaIdea, listarIdeas, responderIdea } from './datos'

const cuando = (iso: string) => new Date(iso).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' })

/** Ideas y comentarios: lo que la gente propone desde «¿Cómo podemos mejorar?». Solo la ve el dueño de la plataforma, que puede responder cada idea. */
export function Ideas({ online }: { online: boolean }) {
  const [datos, setDatos] = useState<Awaited<ReturnType<typeof listarIdeas>> | null>(null)
  const [nombres, setNombres] = useState<Map<string, string>>(new Map())
  const [error, setError] = useState<string | null>(null)

  const cargar = useCallback(() => {
    listarIdeas().then(async (d) => {
      setDatos(d)
      setNombres(await nombresDe(d.respuestas.map((r) => r.persona_id)))
    }, (e) => setError((e as Error).message))
  }, [])
  useEffect(() => {
    if (online) cargar()
  }, [online, cargar])

  return (
    <div className="detalle">
      <button className="btn-link volver" type="button" onClick={() => atras('/')}>
        <ArrowLeft size={18} aria-hidden="true" /> Atrás
      </button>
      <header className="detalle-cab">
        <h1>Ideas y comentarios</h1>
        <p>Lo que las personas proponen desde «¿Cómo podemos mejorar?». Solo tú ves esta lista; puedes responder o comentar cada idea.</p>
      </header>
      <Aviso>{error}</Aviso>
      {!online ? (
        <p className="nota">Las ideas se ven con señal.</p>
      ) : !datos ? (
        !error && <Esqueleto forma="lista" />
      ) : (
        <Seccion titulo={`Ideas recibidas (${datos.ideas.length})`}>
          {!datos.ideas.length ? (
            <p className="nota">Todavía no llegó ninguna idea.</p>
          ) : (
            <ul className="lista">
              {datos.ideas.map((i) => (
                <FilaIdea key={i.id} idea={i} empresa={i.empresa_id ? datos.empresas.get(i.empresa_id) : undefined} respuestas={datos.respuestas.filter((r) => r.idea_id === i.id)} nombre={(id) => nombres.get(id) ?? 'Dueño de la plataforma'} onCambio={cargar} />
              ))}
            </ul>
          )}
        </Seccion>
      )}
    </div>
  )
}

function FilaIdea({ idea, empresa, respuestas, nombre, onCambio }: { idea: Idea; empresa?: string; respuestas: RespuestaIdea[]; nombre: (id: string) => string; onCambio: () => void }) {
  const [texto, setTexto] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)

  async function responder(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (!texto.trim()) return setError('Escribe tu respuesta.')
    setOcupado(true)
    try {
      await responderIdea(idea.id, texto.trim())
      setTexto('')
      onCambio()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setOcupado(false)
    }
  }

  return (
    <li>
      <div>
        <b>{idea.nombre}</b>
        <small>{cuando(idea.creada_en)}{empresa ? ` · ${empresa}` : ''}</small>
        <p className="idea-texto">{idea.descripcion}</p>
        {respuestas.map((r) => (
          <p key={r.id} className="idea-respuesta">
            <small>{nombre(r.persona_id)} · {cuando(r.creada_en)}</small>
            {r.texto}
          </p>
        ))}
        <form className="subform" onSubmit={(e) => void responder(e)}>
          <label className="field">
            <span>Responder o comentar</span>
            <textarea rows={2} maxLength={2000} value={texto} onChange={(e) => setTexto(e.target.value)} />
          </label>
          <Aviso>{error}</Aviso>
          <div className="acciones">
            <button className="btn-sec" type="submit" disabled={ocupado}>
              <MessageSquareReply size={18} aria-hidden="true" /> {ocupado ? 'Guardando…' : 'Responder'}
            </button>
          </div>
        </form>
      </div>
    </li>
  )
}
