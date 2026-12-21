import { Copy, Pencil, Play, Plus, Power, Search, Video, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Aviso, Seccion } from '../empresas/campos'
import { ir } from '../ruta'
import { type Tema, copiarTema, textoAlcance } from './datos'

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/**
 * Lista de temas con filtro de año y filtro por cada columna, y copia de exámenes de otro año (pedido del dueño, 19/12/2026).
 * La copia la hace el servidor (cap_copiar_tema): queda inactiva, con las mismas preguntas y respuestas, y se edita como un tema nuevo.
 */
export function TablaTemas({ temas, nombreArea, gestiona, puedoEditar, ocupado, alternar, error, onCambio }: {
  temas: Tema[] | null
  nombreArea: (id: string) => string
  gestiona: boolean
  puedoEditar: (t: Tema) => boolean
  ocupado: string | null
  alternar: (t: Tema) => void
  error: string | null
  onCambio: () => void
}) {
  const hoy = new Date().getFullYear()
  const [anio, setAnio] = useState(hoy)
  const [fTema, setFTema] = useState('')
  const [fGrupo, setFGrupo] = useState('')
  const [fDonde, setFDonde] = useState('')
  const [fQuien, setFQuien] = useState('')
  const [fEstado, setFEstado] = useState('')
  const [copiando, setCopiando] = useState(false)
  const [origen, setOrigen] = useState<number | null>(null)
  const [elegidos, setElegidos] = useState<string[]>([])
  const [trabajando, setTrabajando] = useState(false)
  const [msj, setMsj] = useState<string | null>(null)
  const [errCopia, setErrCopia] = useState<string | null>(null)

  const anios = useMemo(() => [...new Set([...(temas ?? []).map((t) => t.anio), hoy, hoy + 1, anio])].sort((a, b) => b - a), [temas, hoy, anio])
  const donde = (t: Tema) => (t.sede_id ? (t.sedes?.nombre ?? '') : 'Toda la empresa')
  const delAnio = useMemo(() => (temas ?? []).filter((t) => t.anio === anio), [temas, anio])
  const grupos = useMemo(() => [...new Set(delAnio.map((t) => t.cap_grupos?.nombre ?? '—'))].sort(), [delAnio])
  const destinos = useMemo(() => [...new Set(delAnio.map((t) => textoAlcance(t, nombreArea)))].sort(), [delAnio, nombreArea])
  const lugares = useMemo(() => [...new Set(delAnio.map(donde))].sort(), [delAnio])
  const visibles = delAnio.filter(
    (t) =>
      norm(t.titulo).includes(norm(fTema.trim())) &&
      (!fGrupo || (t.cap_grupos?.nombre ?? '—') === fGrupo) &&
      (!fDonde || donde(t) === fDonde) &&
      (!fQuien || textoAlcance(t, nombreArea) === fQuien) &&
      (!fEstado || t.estado === fEstado),
  )
  const hayFiltro = !!(fTema || fGrupo || fDonde || fQuien || fEstado)

  // Temas de otro año que puedo copiar a este.
  const aniosConTemas = anios.filter((a) => a !== anio && (temas ?? []).some((t) => t.anio === a && puedoEditar(t)))
  const copiables = origen === null ? [] : (temas ?? []).filter((t) => t.anio === origen && puedoEditar(t))

  function abrirCopia() {
    const previo = aniosConTemas.includes(anio - 1) ? anio - 1 : (aniosConTemas[0] ?? null)
    setOrigen(previo)
    setElegidos([])
    setErrCopia(null)
    setMsj(null)
    setCopiando(true)
  }
  async function copiar() {
    setTrabajando(true)
    setErrCopia(null)
    let hechos = 0
    try {
      for (const id of elegidos) {
        await copiarTema(id, anio)
        hechos++
      }
      setMsj(`Se copiaron ${hechos} ${hechos === 1 ? 'tema' : 'temas'} al ${anio}. Quedan inactivos: revísalos, cambia lo que haga falta y lánzalos.`)
      setCopiando(false)
      setElegidos([])
    } catch (e) {
      setErrCopia(`${hechos ? `Se copiaron ${hechos}, pero se detuvo: ` : ''}${(e as Error).message}`)
    } finally {
      setTrabajando(false)
      if (hechos) onCambio()
    }
  }

  return (
    <Seccion
      titulo="Temas"
      accion={
        gestiona && (
          <>
            <button className="btn btn-sec" type="button" onClick={abrirCopia}>
              <Copy size={18} aria-hidden="true" /> Copiar de otro año
            </button>{' '}
            <button className="btn" type="button" onClick={() => ir(`/capacitaciones/tema/nuevo/${anio}`)}>
              <Plus size={18} aria-hidden="true" /> Agregar nuevo tema
            </button>
          </>
        )
      }
    >
      <Aviso>{error}</Aviso>
      <div className="cap-tf" role="search" aria-label="Filtrar temas">
        <div className="cap-tf-fila">
          <span className="buscador cap-tf-buscar">
            <Search aria-hidden="true" />
            <input type="search" value={fTema} onChange={(e) => setFTema(e.target.value)} placeholder="Buscar tema" aria-label="Filtrar por tema" />
          </span>
          <div className="segmentos" role="group" aria-label="Estado">
            {([['', 'Todos'], ['lanzado', 'Lanzados'], ['inactivo', 'Inactivos']] as const).map(([v, t]) => (
              <button key={v} type="button" aria-pressed={fEstado === v} onClick={() => setFEstado(v)}>
                {t}
              </button>
            ))}
          </div>
        </div>
        <div className="cap-tf-grid">
          <label className="field">
            <span>Año</span>
            <select value={anio} onChange={(e) => (setAnio(Number(e.target.value)), setCopiando(false), setMsj(null))}>
              {anios.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Grupo</span>
            <select value={fGrupo} onChange={(e) => setFGrupo(e.target.value)}>
              <option value="">Todos</option>
              {grupos.map((g) => <option key={g} value={g}>{g}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Dónde</span>
            <select value={fDonde} onChange={(e) => setFDonde(e.target.value)}>
              <option value="">Todos</option>
              {lugares.map((g) => <option key={g} value={g}>{g}</option>)}
            </select>
          </label>
          <label className="field">
            <span>A quién</span>
            <select value={fQuien} onChange={(e) => setFQuien(e.target.value)}>
              <option value="">Todos</option>
              {destinos.map((g) => <option key={g} value={g}>{g}</option>)}
            </select>
          </label>
        </div>
        <p className="cap-tf-cuenta" role="status">
          <span>
            Mostrando <b>{visibles.length}</b> de {delAnio.length} {delAnio.length === 1 ? 'tema' : 'temas'} del {anio}
          </span>
          {hayFiltro && (
            <button className="btn-link" type="button" onClick={() => (setFTema(''), setFGrupo(''), setFDonde(''), setFQuien(''), setFEstado(''))}>
              <X size={14} aria-hidden="true" /> Quitar filtros
            </button>
          )}
        </p>
      </div>
      {msj && <p className="nota" role="status">{msj}</p>}
      {copiando && (
        <div className="cap-copia" role="group" aria-label={`Copiar temas al ${anio}`}>
          <h4>Copiar al {anio}</h4>
          {!aniosConTemas.length ? (
            <p className="nota">No hay temas de otros años que puedas copiar.</p>
          ) : (
            <>
              <label className="field">
                <span>Copiar desde el año</span>
                <select value={origen ?? ''} onChange={(e) => (setOrigen(Number(e.target.value)), setElegidos([]))}>
                  {aniosConTemas.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
              </label>
              <p className="nota">La copia trae las mismas preguntas y respuestas y queda inactiva. Después puedes cambiar preguntas, quitarlas o agregar nuevas, igual que en un tema nuevo.</p>
              <label className="check-linea cap-copia-todos">
                <input type="checkbox" checked={!!copiables.length && elegidos.length === copiables.length} onChange={(e) => setElegidos(e.target.checked ? copiables.map((t) => t.id) : [])} /> Elegir todos ({copiables.length})
              </label>
              <ul className="cap-copia-lista">
                {copiables.map((t) => (
                  <li key={t.id}>
                    <label className="check-linea">
                      <input type="checkbox" checked={elegidos.includes(t.id)} onChange={(e) => setElegidos(e.target.checked ? [...elegidos, t.id] : elegidos.filter((x) => x !== t.id))} /> <span className="cap-copia-tit">
                        <b>{t.titulo}</b>
                        <small className="cap-sub">
                          {t.cap_grupos?.nombre ?? '—'} · {t.cap_preguntas?.[0]?.count ?? 0} preguntas
                        </small>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
              <Aviso>{errCopia}</Aviso>
              <div className="cap-copia-botones">
                <button className="btn" type="button" disabled={!elegidos.length || trabajando} onClick={() => void copiar()}>
                  {trabajando ? 'Copiando…' : `Copiar ${elegidos.length || ''} al ${anio}`}
                </button>{' '}
                <button className="btn btn-sec" type="button" disabled={trabajando} onClick={() => setCopiando(false)}>
                  Cancelar
                </button>
              </div>
            </>
          )}
        </div>
      )}
      {temas === null ? (
        <p className="nota">Cargando…</p>
      ) : !delAnio.length ? (
        <p className="nota">No hay temas del {anio}. {gestiona ? 'Crea uno con «Agregar nuevo tema» o trae los de otro año con «Copiar de otro año».' : ''}</p>
      ) : (
        <div className="tabla-scroll">
          <table className="tabla cap-tabla">
            <thead>
              <tr>
                <th>Tema</th>
                <th>Grupo</th>
                <th>Dónde</th>
                <th>A quién</th>
                <th>Preguntas</th>
                <th>Estado</th>
                {gestiona && <th><span className="solo-lectores">Acciones</span></th>}
              </tr>
            </thead>
            <tbody>
              {!visibles.length && (
                <tr>
                  <td colSpan={gestiona ? 7 : 6}><span className="nota">Ningún tema coincide con los filtros.</span></td>
                </tr>
              )}
              {visibles.map((t) => (
                <tr key={t.id}>
                  <td>
                    <b>{t.titulo}</b>
                    <small className="cap-sub">
                      {t.obligatorio ? 'Obligatorio' : 'Opcional'} · Nota mínima {Number(t.nota_minima)}
                      {t.vigencia_meses ? ` · Se renueva cada ${t.vigencia_meses} meses` : ' · Una sola vez'}
                      {t.con_video && (
                        <>
                          {' · '}
                          <Video size={12} aria-hidden="true" /> Con video
                        </>
                      )}
                    </small>
                  </td>
                  <td>{t.cap_grupos?.nombre ?? '—'}</td>
                  <td>{donde(t)}</td>
                  <td>{textoAlcance(t, nombreArea)}</td>
                  <td>{t.cap_preguntas?.[0]?.count ?? 0}</td>
                  <td>
                    <span className={`cap-estado cap-${t.estado}`}>{t.estado === 'lanzado' ? 'Lanzado' : 'Inactivo'}</span>
                    {puedoEditar(t) && t.puntos && (() => {
                      const suma = Math.round(100 * t.puntos.reduce((s, x) => s + (x.opcional ? 0 : Number(x.puntaje)), 0)) / 100
                      return suma !== 20 ? <small className="cap-sub cap-borrador">{t.estado === 'inactivo' ? 'Borrador · ' : ''}suma {suma.toLocaleString('es-PE')} de 20</small> : null
                    })()}
                  </td>
                  {gestiona && (
                    <td className="cap-acciones">
                      {puedoEditar(t) && (
                        <>
                          <button className="btn-link" type="button" onClick={() => ir(`/capacitaciones/tema/${t.id}/editar`)}>
                            <Pencil size={14} aria-hidden="true" /> Editar
                          </button>
                          <button className="btn-link" type="button" disabled={ocupado === t.id} onClick={() => alternar(t)}>
                            {t.estado === 'lanzado' ? <Power size={14} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}{' '}
                            {t.estado === 'lanzado' ? 'Pasar a inactivo' : 'Lanzar'}
                          </button>
                        </>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Seccion>
  )
}
