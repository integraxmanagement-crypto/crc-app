import { CheckCircle2, ChevronRight, ClipboardCheck, Hourglass, PenLine, Video, XCircle } from 'lucide-react'
import { type FormEvent, useCallback, useEffect, useState } from 'react'
import { Aviso, Seccion } from '../empresas/campos'
import { ir } from '../ruta'
import { type MiCapacitacion, type PorCalificar, ESTADO_TEMA, calificar, listarPorCalificar, misCapacitaciones, nota } from './datos'

const ORDEN: Record<MiCapacitacion['estado'], number> = { pendiente: 0, vencido: 1, desaprobado: 2, en_revision: 3, aprobado: 4 }
const fecha = (iso: string) => new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso))

/**
 * Mis capacitaciones (pedido del dueño, 30/11/2026): mi propio avance en los temas que me tocan y la lista de lo que tengo
 * pendiente. La ven todos; un usuario ve solo esto (sin los indicadores de la empresa).
 */
export function MisCapacitaciones({ conAvance }: { conAvance: boolean }) {
  const [mias, setMias] = useState<MiCapacitacion[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let vivo = true
    misCapacitaciones().then(
      (m) => vivo && setMias(m),
      (e) => vivo && setError((e as Error).message),
    )
    return () => {
      vivo = false
    }
  }, [])

  if (error) return <Aviso>{error}</Aviso>
  if (!mias) return <p className="nota">Cargando tus capacitaciones…</p>
  const obligatorias = mias.filter((m) => m.obligatorio)
  const aprobadas = obligatorias.filter((m) => m.estado === 'aprobado').length
  const p = obligatorias.length ? Math.round((100 * aprobadas) / obligatorias.length) : null
  const lista = [...mias].sort((a, b) => ORDEN[a.estado] - ORDEN[b.estado] || Number(b.obligatorio) - Number(a.obligatorio) || a.titulo.localeCompare(b.titulo, 'es'))
  const pendientes = mias.filter((m) => m.estado !== 'aprobado' && m.estado !== 'en_revision').length

  return (
    <Seccion titulo="Mis capacitaciones">
      {conAvance && (
        <div className="cap-general">
          <span className={`cap-medidor cap-medidor-grande ${p === null ? 'cap-sin' : p >= 90 ? 'cap-alto' : p >= 60 ? 'cap-medio' : 'cap-bajo'}`} style={{ ['--p' as string]: p ?? 0 }}>
            <span>{p === null ? '—' : `${p}%`}</span>
          </span>
          <div>
            <b>Mi avance</b>
            <p>
              {obligatorias.length
                ? `${aprobadas} de ${obligatorias.length} capacitaciones obligatorias aprobadas.`
                : 'Todavía no tienes capacitaciones obligatorias asignadas.'}
              {pendientes ? ` Te ${pendientes === 1 ? 'falta 1' : `faltan ${pendientes}`}.` : ''}
            </p>
          </div>
        </div>
      )}
      {!lista.length ? (
        <p className="nota">No tienes capacitaciones asignadas por ahora.</p>
      ) : (
        <ul className="cap-mis">
          {lista.map((m) => (
            <li key={m.tema_id}>
              <button type="button" className={`cap-mi cap-mi-${m.estado}`} onClick={() => ir(`/capacitaciones/tema/${m.tema_id}`)}>
                <span className="cap-mi-icono" aria-hidden="true">
                  {m.estado === 'aprobado' ? <CheckCircle2 size={20} /> : m.estado === 'en_revision' ? <Hourglass size={20} /> : m.estado === 'pendiente' ? <ClipboardCheck size={20} /> : <XCircle size={20} />}
                </span>
                <span className="cap-mi-texto">
                  <b>{m.titulo}</b>
                  <small>
                    {m.grupo} · {m.obligatorio ? 'Obligatorio' : 'Opcional'}
                    {m.con_video && (
                      <>
                        {' · '}
                        <Video size={12} aria-hidden="true" /> con video
                      </>
                    )}
                  </small>
                  <small className="cap-mi-estado">
                    {ESTADO_TEMA[m.estado]}
                    {m.nota !== null && m.estado !== 'en_revision' ? ` · nota ${nota(m.nota)}` : ''}
                  </small>
                </span>
                <span className="cap-mi-accion">
                  {m.estado === 'aprobado' || m.estado === 'en_revision' ? 'Ver' : m.estado === 'pendiente' ? 'Dar el examen' : 'Volver a darlo'}
                  <ChevronRight size={16} aria-hidden="true" />
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Seccion>
  )
}

/** Exámenes con respuestas libres esperando nota (administradores y gestores; nadie califica su propio examen). */
export function PorCalificarLista({ yo, onCambio }: { yo: string; onCambio: () => void }) {
  const [lista, setLista] = useState<PorCalificar[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [abierto, setAbierto] = useState<string | null>(null)
  const cargar = useCallback(() => {
    listarPorCalificar(yo).then(
      (l) => (setLista(l), setError(null)),
      (e) => setError((e as Error).message),
    )
  }, [yo])
  useEffect(cargar, [cargar])

  if (error) return <Aviso>{error}</Aviso>
  if (!lista || !lista.length) return null
  return (
    <Seccion titulo={`Por calificar · ${lista.length}`}>
      <p className="nota">Exámenes con respuestas libres que esperan tu nota. Al calificarlos, la nota final de la persona se actualiza sola.</p>
      <ul className="cap-ficha">
        {lista.map((i) =>
          abierto === i.id ? (
            <li key={i.id} className="cap-calificando">
              <FormCalificar
                intento={i}
                onListo={() => {
                  setAbierto(null)
                  cargar()
                  onCambio()
                }}
                onCancelar={() => setAbierto(null)}
              />
            </li>
          ) : (
            <li key={i.id}>
              <span className="cap-ficha-estado cap-c-en_revision">
                <Hourglass size={16} aria-hidden="true" />
              </span>
              <span className="cap-ficha-texto">
                <b>{i.personas?.apellidos_nombres ?? 'Persona'}</b>
                <small>
                  {i.cap_temas?.titulo ?? 'Tema'} · enviado el {fecha(i.enviado_en)}
                </small>
              </span>
              <button className="btn-link" type="button" onClick={() => setAbierto(i.id)}>
                <PenLine size={14} aria-hidden="true" /> Calificar
              </button>
            </li>
          ),
        )}
      </ul>
    </Seccion>
  )
}

function FormCalificar({ intento: i, onListo, onCancelar }: { intento: PorCalificar; onListo: () => void; onCancelar: () => void }) {
  const pendientes = i.detalle.filter((d) => d.pendiente)
  const [puntos, setPuntos] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [hecho, setHecho] = useState<{ estado: string; nota: number } | null>(null)
  const pregunta = (id: string) => i.preguntas.find((p) => p.id === id)

  async function guardar(ev: FormEvent) {
    ev.preventDefault()
    const valores: Record<string, number> = {}
    for (const d of pendientes) {
      const v = Number((puntos[d.id] ?? '').replace(',', '.'))
      if ((puntos[d.id] ?? '').trim() === '' || Number.isNaN(v) || v < 0 || v > Number(d.puntaje)) {
        setError(`Pon un puntaje de 0 a ${nota(d.puntaje)} en cada respuesta.`)
        return
      }
      valores[d.id] = v
    }
    setGuardando(true)
    setError(null)
    try {
      setHecho(await calificar(i.id, valores))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setGuardando(false)
    }
  }

  if (hecho)
    return (
      <div className="cap-calificar">
        <p className={`cap-estado-actual cap-ea-${hecho.estado}`} role="status">
          <b>Calificado.</b> {i.personas?.apellidos_nombres} quedó {hecho.estado === 'aprobado' ? 'aprobado' : 'desaprobado'} con {nota(hecho.nota)} de 20.
        </p>
        <button className="btn-sec" type="button" onClick={onListo}>
          Listo
        </button>
      </div>
    )

  return (
    <form className="cap-calificar" onSubmit={(e) => void guardar(e)} noValidate>
      <b>{i.personas?.apellidos_nombres}</b>
      <small className="cap-sub">
        {i.cap_temas?.titulo} · enviado el {fecha(i.enviado_en)} · sin las respuestas libres lleva {nota(i.puntaje_obtenido)} de {nota(i.puntaje_maximo)} puntos
      </small>
      {pendientes.map((d) => {
        const p = pregunta(d.id)
        const respuesta = i.respuestas?.[d.id]
        return (
          <fieldset key={d.id} className="cap-libre">
            <legend>{p?.enunciado ?? 'Pregunta'}</legend>
            <blockquote>{typeof respuesta === 'string' ? respuesta : '(sin respuesta)'}</blockquote>
            <label className="field cap-corto">
              <span>Puntaje (de 0 a {nota(d.puntaje)})</span>
              <input type="text" inputMode="decimal" maxLength={6} value={puntos[d.id] ?? ''} onChange={(e) => setPuntos((x) => ({ ...x, [d.id]: e.target.value }))} />
            </label>
          </fieldset>
        )
      })}
      <Aviso>{error}</Aviso>
      <div className="acciones">
        <button className="btn" type="submit" disabled={guardando}>
          <PenLine size={18} aria-hidden="true" /> {guardando ? 'Guardando…' : 'Guardar la nota'}
        </button>
        <button className="btn-link" type="button" onClick={onCancelar}>
          Cancelar
        </button>
      </div>
    </form>
  )
}
