import { ArrowLeft, MessageSquareReply, Send } from 'lucide-react'
import { type FormEvent, useCallback, useEffect, useState } from 'react'
import { Esqueleto } from '../Esqueleto'
import { Aviso, Seccion } from '../empresas/campos'
import { atras } from '../ruta'
import type { Perfil } from '../sesion'
import { ESTADOS, type Reclamo, type RespuestaReclamo, TIPOS, type TipoReclamo, enviarReclamo, listarReclamos, responderReclamo } from './datos'

const cuando = (iso: string) => new Date(iso).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' })
const dia = (iso: string) => new Date(iso).toLocaleDateString('es-PE', { dateStyle: 'medium' })

/**
 * Reclamos y consultas (21/12/2026). Cualquier persona con cuenta escribe al dueño de la plataforma (reclamo, consulta o pedido sobre sus datos),
 * recibe un número de seguimiento y ve aquí la respuesta. El dueño ve todos, los marca «en atención» y los responde.
 */
export function Reclamos({ perfil, online }: { perfil: Perfil; online: boolean }) {
  const [datos, setDatos] = useState<Awaited<ReturnType<typeof listarReclamos>> | null>(null)
  const [error, setError] = useState<string | null>(null)
  const cargar = useCallback(() => {
    listarReclamos().then(setDatos, (e) => setError((e as Error).message))
  }, [])
  useEffect(() => {
    if (online) cargar() // eslint-disable-line react-hooks/set-state-in-effect
  }, [online, cargar])

  return (
    <div className="detalle">
      <button className="btn-link volver" type="button" onClick={() => atras('/')}>
        <ArrowLeft size={18} aria-hidden="true" /> Atrás
      </button>
      <header className="detalle-cab">
        <h1>Reclamos y consultas</h1>
        <p>
          {perfil.esDueno
            ? 'Lo que las personas te escriben como reclamo, consulta o pedido sobre sus datos. Responde dentro del plazo indicado.'
            : 'Escríbele al dueño de la plataforma si tienes un reclamo, una consulta o quieres ver, corregir o eliminar tus datos personales. Recibirás un número de seguimiento y verás aquí la respuesta.'}
        </p>
      </header>
      {!perfil.esDueno && !perfil.soloLectura && <Formulario perfil={perfil} online={online} onEnviado={cargar} />}
      <Aviso>{error}</Aviso>
      {!online ? (
        <p className="nota">Los reclamos se ven con señal.</p>
      ) : !datos ? (
        !error && <Esqueleto forma="lista" />
      ) : (
        <Seccion titulo={perfil.esDueno ? `Recibidos (${datos.reclamos.length})` : `Mis mensajes (${datos.reclamos.length})`}>
          {!datos.reclamos.length ? (
            <p className="nota">{perfil.esDueno ? 'Todavía no llegó ninguno.' : 'Todavía no has enviado ninguno.'}</p>
          ) : (
            <ul className="lista">
              {datos.reclamos.map((r) => (
                <Fila key={r.id} r={r} dueno={perfil.esDueno && !perfil.soloLectura} empresa={r.empresa_id ? datos.empresas.get(r.empresa_id) : undefined} respuestas={datos.respuestas.filter((x) => x.reclamo_id === r.id)} onCambio={cargar} />
              ))}
            </ul>
          )}
        </Seccion>
      )}
    </div>
  )
}

function Formulario({ perfil, online, onEnviado }: { perfil: Perfil; online: boolean; onEnviado: () => void }) {
  const [tipo, setTipo] = useState<TipoReclamo>('reclamo')
  const [nombre, setNombre] = useState(perfil.apellidosNombres)
  const [detalle, setDetalle] = useState('')
  const [pedido, setPedido] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [numero, setNumero] = useState<string | null>(null)

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (nombre.trim().length < 2) return setError('Escribe tu nombre.')
    if (detalle.trim().length < 5) return setError('Cuéntanos qué pasó (al menos unas palabras).')
    setEnviando(true)
    try {
      setNumero(await enviarReclamo(tipo, nombre.trim(), detalle.trim(), pedido.trim()))
      setDetalle('')
      setPedido('')
      onEnviado()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setEnviando(false)
    }
  }

  return (
    <Seccion titulo="Escribir un mensaje nuevo">
      {numero && <p className="aviso-ok" role="status">Recibimos tu mensaje. Tu número de seguimiento es <b>{numero}</b>. Verás la respuesta más abajo.</p>}
      <form className="subform" onSubmit={(e) => void enviar(e)}>
        <label className="field">
          <span>¿Qué quieres enviar?</span>
          <select value={tipo} onChange={(e) => setTipo(e.target.value as TipoReclamo)}>
            {(Object.keys(TIPOS) as TipoReclamo[]).map((t) => (
              <option key={t} value={t}>{TIPOS[t]}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Tu nombre</span>
          <input type="text" value={nombre} maxLength={120} autoComplete="name" onChange={(e) => setNombre(e.target.value)} />
        </label>
        <label className="field">
          <span>Cuéntanos qué pasó</span>
          <textarea rows={5} value={detalle} maxLength={3000} onChange={(e) => setDetalle(e.target.value)} />
        </label>
        <label className="field">
          <span>¿Qué esperas que hagamos? (opcional)</span>
          <textarea rows={2} value={pedido} maxLength={1000} onChange={(e) => setPedido(e.target.value)} />
        </label>
        {!online && <p className="aviso-suave">Para enviar necesitas señal.</p>}
        <Aviso>{error}</Aviso>
        <div className="acciones">
          <button className="btn" type="submit" disabled={enviando || !online}>
            <Send size={18} aria-hidden="true" /> {enviando ? 'Enviando…' : 'Enviar'}
          </button>
        </div>
      </form>
    </Seccion>
  )
}

function Fila({ r, dueno, empresa, respuestas, onCambio }: { r: Reclamo; dueno: boolean; empresa?: string; respuestas: RespuestaReclamo[]; onCambio: () => void }) {
  const [texto, setTexto] = useState('')
  const [estado, setEstado] = useState<'en_atencion' | 'respondido'>('respondido')
  const [error, setError] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)

  async function responder(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (!texto.trim()) return setError('Escribe tu respuesta.')
    setOcupado(true)
    try {
      await responderReclamo(r.id, texto.trim(), estado)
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
        <b>{r.numero} · {TIPOS[r.tipo]}</b>
        <small>
          {ESTADOS[r.estado]} · {cuando(r.creada_en)}
          {dueno ? ` · ${r.nombre}${r.documento_numero ? ` (${(r.documento_tipo ?? '').toUpperCase()} ${r.documento_numero})` : ''}${empresa ? ` · ${empresa}` : ''}` : ''}
          {r.estado !== 'respondido' ? ` · responder antes del ${dia(r.limite_en)}` : r.respondida_en ? ` · respondido el ${dia(r.respondida_en)}` : ''}
        </small>
        <p className="idea-texto">{r.detalle}</p>
        {r.pedido && <p className="idea-texto"><small>Lo que esperas:</small> {r.pedido}</p>}
        {respuestas.map((x) => (
          <p key={x.id} className="idea-respuesta">
            <small>Respuesta · {cuando(x.creada_en)}</small>
            {x.texto}
          </p>
        ))}
        {dueno && (
          <form className="subform" onSubmit={(e) => void responder(e)}>
            <label className="field">
              <span>Responder</span>
              <textarea rows={3} maxLength={3000} value={texto} onChange={(e) => setTexto(e.target.value)} />
            </label>
            <label className="field">
              <span>Dejar como</span>
              <select value={estado} onChange={(e) => setEstado(e.target.value as 'en_atencion' | 'respondido')}>
                <option value="respondido">Respondido</option>
                <option value="en_atencion">En atención (aún sigo con esto)</option>
              </select>
            </label>
            <Aviso>{error}</Aviso>
            <div className="acciones">
              <button className="btn-sec" type="submit" disabled={ocupado}>
                <MessageSquareReply size={18} aria-hidden="true" /> {ocupado ? 'Guardando…' : 'Enviar respuesta'}
              </button>
            </div>
          </form>
        )}
      </div>
    </li>
  )
}
