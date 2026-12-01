import { CheckCircle2, CircleDashed, ExternalLink, FileDown, Hourglass, PlayCircle, RotateCcw, Send, XCircle } from 'lucide-react'
import { type FormEvent, useCallback, useEffect, useMemo, useState } from 'react'
import { Aviso } from '../empresas/campos'
import { ir } from '../ruta'
import type { Perfil } from '../sesion'
import './capacitaciones.css'
import {
  type DetalleRespuesta, ESTADO_TEMA, type Examen as DatosExamen, type Intento, type Opcion, type PreguntaExamen, type Respuesta,
  abrirVideo, enviarExamen, leerExamen, misIntentos, nota,
} from './datos'
import { pdfDeIntento } from './pdfExamen'

const fechaHora = (iso: string) =>
  new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso))

/** ¿La persona respondió algo en esta pregunta? */
function respondida(p: PreguntaExamen, r: Respuesta | undefined) {
  if (r === undefined) return false
  if (p.tipo === 'vf') return typeof r === 'boolean'
  if (p.tipo === 'multiple') return Array.isArray(r) && r.length > 0
  if (p.tipo === 'unir') return typeof r === 'object' && !Array.isArray(r) && Object.values(r).some(Boolean)
  return typeof r === 'string' && r.trim().length > 0
}

/**
 * Dar el examen de un tema (pedido del dueño, 30/11/2026). Ruta #/capacitaciones/tema/<id>: es el enlace que se copia y se
 * envía al trabajador. Si el tema tiene video, primero hay que abrirlo; recién entonces aparecen las preguntas.
 * La nota la pone el servidor; aquí nunca están las respuestas correctas.
 */
export function Examen({ temaId, perfil, online }: { temaId: string; perfil: Perfil; online: boolean }) {
  const [examen, setExamen] = useState<DatosExamen | null>(null)
  const [intentos, setIntentos] = useState<Intento[]>([])
  const [error, setError] = useState<string | null>(null)
  const [noDisponible, setNoDisponible] = useState(false)
  const [respuestas, setRespuestas] = useState<Record<string, Respuesta>>({})
  const [dando, setDando] = useState(false)
  const [confirmar, setConfirmar] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [abriendo, setAbriendo] = useState(false)

  const cargar = useCallback(async () => {
    try {
      const [e, i] = await Promise.all([leerExamen(temaId), misIntentos(temaId, perfil.id)])
      setExamen(e)
      setIntentos(i)
      setError(null)
    } catch (e) {
      const m = (e as Error).message
      if (/no está disponible|No tienes permiso/.test(m)) setNoDisponible(true)
      else setError(m)
    }
  }, [temaId, perfil.id])
  useEffect(() => {
    if (online) void cargar() // eslint-disable-line react-hooks/set-state-in-effect
  }, [online, cargar])

  const preguntas = examen?.preguntas ?? []
  const sinResponder = useMemo(() => preguntas.filter((p) => !p.opcional && !respondida(p, respuestas[p.id])).length, [preguntas, respuestas])
  const total = preguntas.reduce((s, p) => s + (p.opcional ? 0 : Number(p.puntaje)), 0)

  async function verVideo() {
    if (!examen?.tema.video_url) return
    // Se abre la pestaña en el mismo clic (si no, el navegador la bloquea) y después se anota en el servidor.
    window.open(examen.tema.video_url, '_blank', 'noopener,noreferrer')
    setAbriendo(true)
    try {
      await abrirVideo(temaId)
      await cargar()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setAbriendo(false)
    }
  }

  async function enviar(ev?: FormEvent) {
    ev?.preventDefault()
    if (sinResponder > 0 && !confirmar) {
      setConfirmar(true)
      return
    }
    setEnviando(true)
    setError(null)
    try {
      await enviarExamen(temaId, respuestas)
      setRespuestas({})
      setDando(false)
      setConfirmar(false)
      await cargar()
      window.scrollTo(0, 0)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setEnviando(false)
    }
  }

  const volver = (
    <button className="btn-link" type="button" onClick={() => ir('/capacitaciones/mias')}>
      ← Capacitaciones
    </button>
  )
  if (!online) return <p className="nota">Para dar el examen necesitas señal.</p>
  if (noDisponible)
    return (
      <div className="detalle capacitaciones">
        <header className="detalle-cab">
          {volver}
          <h1>Este tema no está disponible para ti</h1>
          <p>Puede que esté inactivo o que no te corresponda. Si crees que es un error, consulta con el área de Seguridad y Salud en el Trabajo.</p>
        </header>
      </div>
    )
  if (!examen) return error ? <Aviso>{error}</Aviso> : <p className="nota">Cargando…</p>

  const t = examen.tema
  const ultimo = intentos[0]
  const necesitaVideo = t.con_video && !examen.video_abierto_en
  const mostrarFormulario = dando && examen.puede_dar && !necesitaVideo

  return (
    <div className="detalle capacitaciones cap-examen">
      <header className="detalle-cab">
        {volver}
        <h1>{t.titulo}</h1>
        {t.descripcion && <p>{t.descripcion}</p>}
        <p className="cap-sub">
          {t.obligatorio ? 'Obligatorio' : 'Opcional'} · Nota mínima {nota(t.nota_minima)} de 20
          {t.vigencia_meses ? ` · Se renueva cada ${t.vigencia_meses} meses` : ''} · Intentos libres: cuenta tu mejor nota
        </p>
      </header>

      <EstadoActual estado={examen.estado} notaActual={examen.nota} />
      <Aviso>{error}</Aviso>

      {t.con_video && (
        <section className={`cap-paso${necesitaVideo ? '' : ' cap-paso-hecho'}`}>
          <h2>
            {necesitaVideo ? <PlayCircle size={20} aria-hidden="true" /> : <CheckCircle2 size={20} aria-hidden="true" />} Paso 1 · Mira la capacitación
          </h2>
          {necesitaVideo ? (
            <p>Abre el video antes de dar el examen. Al abrirlo se habilitan las preguntas.</p>
          ) : (
            <p>Abriste el video el {fechaHora(examen.video_abierto_en!)}; puedes volver a verlo cuando quieras.</p>
          )}
          <button className={necesitaVideo ? 'btn' : 'btn-sec'} type="button" disabled={abriendo} onClick={() => void verVideo()}>
            <ExternalLink size={18} aria-hidden="true" /> {abriendo ? 'Abriendo…' : necesitaVideo ? 'Abrir el video' : 'Ver el video otra vez'}
          </button>
        </section>
      )}

      {!necesitaVideo && !mostrarFormulario && examen.puede_dar && (
        <section className="cap-paso">
          <h2>
            <Send size={20} aria-hidden="true" /> {t.con_video ? 'Paso 2 · ' : ''}Da el examen
          </h2>
          <p>
            {preguntas.length} {preguntas.length === 1 ? 'pregunta' : 'preguntas'} · {total} puntos. Necesitas {nota(t.nota_minima)} de 20 para aprobar.
          </p>
          <button className="btn" type="button" onClick={() => setDando(true)}>
            {ultimo ? <RotateCcw size={18} aria-hidden="true" /> : <Send size={18} aria-hidden="true" />} {ultimo ? 'Volver a darlo' : 'Empezar el examen'}
          </button>
        </section>
      )}

      {mostrarFormulario && (
        <form className="cap-paso cap-formulario" onSubmit={(e) => void enviar(e)} noValidate>
          <ol className="cap-preguntas">
            {preguntas.map((p, i) => (
              <li key={p.id} className="cap-pregunta-examen">
                <PreguntaParaDar numero={i + 1} pregunta={p} valor={respuestas[p.id]} onCambio={(v) => setRespuestas((r) => ({ ...r, [p.id]: v }))} />
              </li>
            ))}
          </ol>
          {confirmar && sinResponder > 0 && (
            <p className="cap-aviso" role="alert">
              {sinResponder === 1 ? 'Te falta 1 pregunta por responder: cuenta como incorrecta.' : `Te faltan ${sinResponder} preguntas por responder: cuentan como incorrectas.`} ¿Enviar igual?
            </p>
          )}
          <div className="acciones">
            <button className="btn" type="submit" disabled={enviando}>
              <Send size={18} aria-hidden="true" /> {enviando ? 'Enviando…' : confirmar && sinResponder > 0 ? 'Sí, enviar igual' : 'Enviar examen'}
            </button>
            <button className="btn-link" type="button" onClick={() => (setDando(false), setConfirmar(false))}>
              Cancelar
            </button>
          </div>
        </form>
      )}

      {ultimo && !mostrarFormulario && (
        <ResultadoIntento intento={ultimo} numero={intentos.length} onPdf={() => pdfDeIntento(ultimo, intentos.length, perfil.id, temaId, t.titulo)} />
      )}
      {intentos.length > 1 && !mostrarFormulario && (
        <details className="cap-historial">
          <summary>Intentos anteriores ({intentos.length - 1})</summary>
          <ul>
            {intentos.slice(1).map((x) => (
              <li key={x.id}>
                {fechaHora(x.enviado_en)} · {x.estado === 'en_revision' ? 'En revisión' : `Nota ${nota(x.nota)} · ${x.estado === 'aprobado' ? 'Aprobado' : 'Desaprobado'}`}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}

function EstadoActual({ estado, notaActual }: { estado: DatosExamen['estado']; notaActual: number | null }) {
  const icono =
    estado === 'aprobado' ? <CheckCircle2 size={20} aria-hidden="true" /> : estado === 'en_revision' ? <Hourglass size={20} aria-hidden="true" /> : estado === 'pendiente' ? <CircleDashed size={20} aria-hidden="true" /> : <XCircle size={20} aria-hidden="true" />
  const texto =
    estado === 'aprobado'
      ? `Aprobaste este tema con ${nota(notaActual)} de 20.`
      : estado === 'en_revision'
        ? 'Tu examen está en revisión: un administrador o gestor calificará tus respuestas libres.'
        : estado === 'desaprobado'
          ? `Tu mejor nota hasta ahora es ${nota(notaActual)} de 20. Puedes volver a darlo.`
          : estado === 'vencido'
            ? 'Tu aprobación venció: toca renovar este tema.'
            : 'Todavía no das este examen.'
  return (
    <p className={`cap-estado-actual cap-ea-${estado}`} role="status">
      {icono} <b>{ESTADO_TEMA[estado]}.</b> {texto}
    </p>
  )
}

function PreguntaParaDar({ numero, pregunta: p, valor, onCambio }: { numero: number; pregunta: PreguntaExamen; valor: Respuesta | undefined; onCambio: (v: Respuesta) => void }) {
  const nombre = `p-${p.id}`
  return (
    <fieldset>
      <legend>
        <span className="cap-num">{numero}.</span> {p.enunciado}
        <small className="cap-puntos">{p.opcional ? 'Opcional · no suma nota' : `${nota(p.puntaje)} ${Number(p.puntaje) === 1 ? 'punto' : 'puntos'}`}</small>
      </legend>
      {p.tipo === 'vf' && (
        <div className="cap-fila">
          <label className="check-linea">
            <input type="radio" name={nombre} checked={valor === true} onChange={() => onCambio(true)} /> Verdadero
          </label>
          <label className="check-linea">
            <input type="radio" name={nombre} checked={valor === false} onChange={() => onCambio(false)} /> Falso
          </label>
        </div>
      )}
      {p.tipo === 'multiple' && Array.isArray(p.opciones) && (
        <div>
          <small className="ayuda">Marca todas las que sean correctas (puede haber más de una).</small>
          {p.opciones.map((o: Opcion) => {
            const marcadas = Array.isArray(valor) ? valor : []
            return (
              <label key={o.id} className="check-linea">
                <input type="checkbox" checked={marcadas.includes(o.id)} onChange={(e) => onCambio(e.target.checked ? [...marcadas, o.id] : marcadas.filter((x) => x !== o.id))} /> {o.texto}
              </label>
            )
          })}
        </div>
      )}
      {p.tipo === 'unir' && p.opciones && !Array.isArray(p.opciones) && (
        <div className="cap-unir">
          <small className="ayuda">
            Elige con qué va cada elemento de la izquierda.
            {!p.opcional && ` Cada par bien unido vale ${nota(Number(p.puntaje) / p.opciones.izquierda.length)} ${Number(p.puntaje) / p.opciones.izquierda.length === 1 ? 'punto' : 'puntos'}.`}
          </small>
          {p.opciones.izquierda.map((iz) => {
            const actual = valor && typeof valor === 'object' && !Array.isArray(valor) ? (valor as Record<string, string>) : {}
            const der = (p.opciones as { derecha: Opcion[] }).derecha
            return (
              <label key={iz.id} className="cap-unir-fila">
                <span>{iz.texto}</span>
                <select value={actual[iz.id] ?? ''} onChange={(e) => onCambio({ ...actual, [iz.id]: e.target.value })}>
                  <option value="">Elige…</option>
                  {der.map((d) => (
                    <option key={d.id} value={d.id}>{d.texto}</option>
                  ))}
                </select>
              </label>
            )
          })}
        </div>
      )}
      {p.tipo === 'libre' && (
        <label className="field">
          <span className="solo-lectores">Tu respuesta</span>
          <textarea rows={4} maxLength={4000} value={typeof valor === 'string' ? valor : ''} placeholder="Escribe tu respuesta" onChange={(e) => onCambio(e.target.value)} />
        </label>
      )}
    </fieldset>
  )
}

/** Resultado de un intento: qué salió bien o mal, sin mostrar cuál era la respuesta correcta. */
function ResultadoIntento({ intento, numero, onPdf }: { intento: Intento; numero: number; onPdf: () => Promise<void> }) {
  const [armando, setArmando] = useState(false)
  const [falla, setFalla] = useState<string | null>(null)
  async function pdf() {
    setArmando(true)
    setFalla(null)
    try {
      await onPdf()
    } catch (e) {
      setFalla((e as Error).message || 'No se pudo armar el PDF.')
    } finally {
      setArmando(false)
    }
  }
  const porId = new Map<string, DetalleRespuesta>(intento.detalle.map((d) => [d.id, d]))
  return (
    <section className="cap-paso cap-resultado">
      <h2>{numero > 1 ? `Resultado de tu intento n.° ${numero}` : 'Resultado de tu intento'}</h2>
      <p className="cap-sub">Enviado el {fechaHora(intento.enviado_en)}</p>
      <div className={`cap-nota cap-nota-${intento.estado}`}>
        <span className="cap-nota-valor">{intento.estado === 'en_revision' ? '…' : nota(intento.nota)}</span>
        <span>
          <b>{intento.estado === 'aprobado' ? 'Aprobado' : intento.estado === 'desaprobado' ? 'Desaprobado' : 'En revisión'}</b>
          <small>
            {intento.estado === 'en_revision'
              ? 'Falta calificar tus respuestas libres.'
              : `${nota(intento.puntaje_obtenido)} de ${nota(intento.puntaje_maximo)} puntos · nota mínima ${nota(intento.nota_minima)}`}
          </small>
        </span>
      </div>
      <ol className="cap-revision">
        {intento.preguntas.map((p, i) => {
          const d = porId.get(p.id)
          const clase = !d || d.opcional ? 'opcional' : d.pendiente ? 'pendiente' : d.correcta ? 'bien' : d.parcial ? 'parcial' : 'mal'
          const texto = { opcional: 'Opcional · no suma', pendiente: 'En revisión', bien: 'Correcta', parcial: 'Parcialmente correcta', mal: 'Incorrecta' }[clase]
          return (
            <li key={p.id} className={`cap-rev-${clase}`}>
              <span className="cap-rev-icono" aria-hidden="true">
                {clase === 'bien' ? <CheckCircle2 size={18} /> : clase === 'mal' ? <XCircle size={18} /> : clase === 'pendiente' ? <Hourglass size={18} /> : <CircleDashed size={18} />}
              </span>
              <span>
                {i + 1}. {p.enunciado}
                <small>
                  {texto}
                  {d && !d.opcional && d.obtenido !== null ? ` · ${nota(d.obtenido)} de ${nota(d.puntaje)}` : ''}
                </small>
              </span>
            </li>
          )
        })}
      </ol>
      <Aviso>{falla}</Aviso>
      <button className="btn-sec" type="button" disabled={armando} onClick={() => void pdf()}>
        <FileDown size={18} aria-hidden="true" /> {armando ? 'Armando el PDF…' : 'Descargar la evaluación en PDF'}
      </button>
      <small className="ayuda">El PDF lleva tus datos, tus respuestas, el resultado y qué preguntas fueron correctas o incorrectas, sin indicar cuál era la respuesta correcta.</small>
    </section>
  )
}
