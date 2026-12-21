import { Check, Copy, FileDown, Hourglass, Link2, Users, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Aviso, Seccion } from '../empresas/campos'
import { Ventana } from '../inspecciones/Ventana'
import { ordenarUnidades } from '../inspecciones/ayudas'
import type { Perfil } from '../sesion'
import type { Unidad } from '../usuarios/datos'
import { type FilaMatriz, type Tema, enlaceExamen, leerIntento, leerMatriz, nota, numeroDeIntento } from './datos'
import { type FilaBarra, GraficoBarras, GraficoTotal } from './Graficos'
import { pdfDeIntento } from './pdfExamen'

type Conteo = { asignados: number; aprobados: number; revision: number }
const pct = (c: Conteo) => (c.asignados ? Math.round((100 * c.aprobados) / c.asignados) : null)
const contar = (filas: FilaMatriz[]): Conteo => ({
  asignados: filas.length,
  aprobados: filas.filter((f) => f.estado === 'aprobado').length,
  revision: filas.filter((f) => f.estado === 'en_revision').length,
})
const TODOS = '__todos__'

/**
 * Indicadores de Capacitaciones (pedido del dueño, 30/11/2026): cumplimiento general, por grupo y por tema, con filtros por
 * sede y área, y el detalle por trabajador. Cuentan solo los temas lanzados y obligatorios; los opcionales se muestran aparte.
 * Cumplimiento = asignaciones aprobadas (y vigentes) / asignaciones (persona × tema que le toca).
 */
export function Indicadores({ perfil, temas, unidades }: { perfil: Perfil; temas: Tema[]; unidades: Unidad[] }) {
  const [filas, setFilas] = useState<FilaMatriz[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [sede, setSede] = useState('')
  const [area, setArea] = useState('')
  const [grupoElegido, setGrupoElegido] = useState<string>(TODOS)
  const [desglose, setDesglose] = useState<'ninguno' | 'gerencia' | 'area'>('ninguno')
  const [verTrabajadores, setVerTrabajadores] = useState(false)
  const lanzadosTodos = useMemo(() => temas.filter((t) => t.estado === 'lanzado'), [temas])
  const hoy = new Date().getFullYear()
  const anios = useMemo(() => [...new Set([...lanzadosTodos.map((t) => t.anio), hoy])].sort((a, b) => b - a), [lanzadosTodos, hoy])
  // Año de partida: el actual si tiene temas lanzados; si no, el más reciente que los tenga.
  const [anioElegido, setAnioElegido] = useState<number | null>(null)
  const anio = anioElegido ?? (lanzadosTodos.some((t) => t.anio === hoy) ? hoy : (Math.max(...lanzadosTodos.map((t) => t.anio), hoy)))

  useEffect(() => {
    let vivo = true
    leerMatriz().then(
      (m) => vivo && setFilas(m),
      (e) => vivo && setError((e as Error).message),
    )
    return () => {
      vivo = false
    }
  }, [temas])

  const lanzados = useMemo(() => lanzadosTodos.filter((t) => t.anio === anio), [lanzadosTodos, anio])
  const temaPorId = useMemo(() => new Map(lanzados.map((t) => [t.id, t])), [lanzados])
  const opcionesGrupo = useMemo(() => {
    const m = new Map<string, string>()
    for (const t of lanzados) m.set(t.grupo_id, t.cap_grupos?.nombre ?? 'Sin grupo')
    return [...m.entries()].map(([id, nombre]) => ({ id, nombre })).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
  }, [lanzados])
  const grupo = grupoElegido === TODOS || opcionesGrupo.some((g) => g.id === grupoElegido) ? grupoElegido : TODOS
  // Área elegida con todas sus subáreas.
  const ramaArea = useMemo(() => {
    if (!area) return null
    const rama = new Set([area])
    let creció = true
    while (creció) {
      creció = false
      for (const u of unidades) if (u.padre_id && rama.has(u.padre_id) && !rama.has(u.id)) (rama.add(u.id), (creció = true))
    }
    return rama
  }, [area, unidades])

  const temasDelGrupo = useMemo(() => lanzados.filter((t) => grupo === TODOS || t.grupo_id === grupo), [lanzados, grupo])
  const filtradas = useMemo(() => {
    const ids = new Set(temasDelGrupo.map((t) => t.id))
    return (filas ?? []).filter(
      (f) => ids.has(f.tema_id) && (!sede || f.sedes === null || f.sedes.includes(sede)) && (!ramaArea || (f.unidad_id !== null && ramaArea.has(f.unidad_id))),
    )
  }, [filas, temasDelGrupo, sede, ramaArea])
  const obligatorias = useMemo(() => filtradas.filter((f) => temaPorId.get(f.tema_id)?.obligatorio), [filtradas, temaPorId])
  const general = contar(obligatorias)

  const barrasTema: FilaBarra[] = temasDelGrupo
    .map((t) => ({ t, ...contar(filtradas.filter((f) => f.tema_id === t.id)) }))
    .sort((a, b) => Number(b.t.obligatorio) - Number(a.t.obligatorio) || a.t.titulo.localeCompare(b.t.titulo, 'es'))
    .map(({ t, ...c }) => ({ id: t.id, titulo: t.titulo, sub: t.obligatorio ? undefined : 'Opcional: no cuenta en el total', ...c }))

  // Cumplimiento por gerencia o por área: se sube desde la unidad de cada persona hasta el nivel pedido.
  const barrasUnidad: FilaBarra[] = useMemo(() => {
    if (desglose === 'ninguno') return []
    const porId = new Map(unidades.map((u) => [u.id, u]))
    const subir = (id: string | null, nivel: 'gerencia' | 'area') => {
      let u = id ? porId.get(id) : undefined
      while (u && u.nivel !== nivel) u = u.padre_id ? porId.get(u.padre_id) : undefined
      return u
    }
    const grupos = new Map<string, { titulo: string; sub?: string; filas: FilaMatriz[] }>()
    for (const f of obligatorias) {
      const g = subir(f.unidad_id, 'gerencia')
      const a = subir(f.unidad_id, 'area')
      const clave = desglose === 'gerencia' ? (g?.id ?? '_sin') : (a?.id ?? (g ? `${g.id}_directo` : '_sin'))
      const titulo = desglose === 'gerencia' ? (g?.nombre ?? 'Sin gerencia asignada') : (a?.nombre ?? (g ? `${g.nombre} (sin área)` : 'Sin área asignada'))
      const e = grupos.get(clave) ?? { titulo, sub: desglose === 'area' && a && g ? g.nombre : undefined, filas: [] }
      e.filas.push(f)
      grupos.set(clave, e)
    }
    // Primero las de menor cumplimiento, para ver dónde falta más.
    return [...grupos.entries()]
      .map(([id, g]) => ({ id, titulo: g.titulo, sub: g.sub, ...contar(g.filas) }))
      .sort((a, b) => (pct(a) ?? 101) - (pct(b) ?? 101) || a.titulo.localeCompare(b.titulo, 'es'))
  }, [desglose, obligatorias, unidades])

  const arbol = useMemo(() => ordenarUnidades(unidades.filter((u) => u.vigente)), [unidades])
  const nombreGrupo = grupo === TODOS ? 'Todos los grupos' : (opcionesGrupo.find((g) => g.id === grupo)?.nombre ?? '')

  if (error) return <Aviso>{error}</Aviso>
  if (!filas) return <p className="nota">Calculando indicadores…</p>
  if (!lanzadosTodos.length) return <p className="nota">Todavía no hay temas lanzados: los indicadores aparecen cuando lances el primero.</p>

  return (
    <Seccion titulo="Indicadores de cumplimiento">
      <div className="cap-tf" role="search" aria-label="Filtrar indicadores">
        <div className="cap-tf-grid">
          <label className="field">
            <span>Año</span>
            <select value={anio} onChange={(e) => setAnioElegido(Number(e.target.value))}>
              {anios.map((a) => (
                <option key={a} value={a}>{a}</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Grupo</span>
            <select value={grupo} onChange={(e) => setGrupoElegido(e.target.value)}>
              <option value={TODOS}>Todos los grupos</option>
              {opcionesGrupo.map((g) => (
                <option key={g.id} value={g.id}>{g.nombre}</option>
              ))}
            </select>
          </label>
          {perfil.sedes.length > 1 && (
            <label className="field">
              <span>Sede</span>
              <select value={sede} onChange={(e) => setSede(e.target.value)}>
                <option value="">Todas mis sedes</option>
                {perfil.sedes.map((s) => (
                  <option key={s.id} value={s.id}>{s.nombre}</option>
                ))}
              </select>
            </label>
          )}
          <label className="field">
            <span>Área</span>
            <select value={area} onChange={(e) => setArea(e.target.value)}>
              <option value="">Todas las áreas</option>
              {arbol.map((u) => (
                <option key={u.id} value={u.id}>{`${'  '.repeat(u.profundidad)}${u.nombre}`}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="cap-tf-fila">
          <span className="cap-tf-rotulo" id="cap-desglose">Desglosar por</span>
          <div className="segmentos" role="group" aria-labelledby="cap-desglose">
            {([['ninguno', 'Sin desglose'], ['gerencia', 'Gerencia'], ['area', 'Área']] as const).map(([v, t]) => (
              <button key={v} type="button" aria-pressed={desglose === v} onClick={() => setDesglose(v)}>
                {t}
              </button>
            ))}
          </div>
        </div>
      </div>

      {!lanzados.length ? (
        <p className="nota">No hay temas lanzados del {anio}.</p>
      ) : (
        <>
          <div className="cap-gr-panel">
            <section className="cap-gr-tarjeta" aria-label="Cumplimiento total">
              <h3 className="cap-subtitulo">Cumplimiento total · {nombreGrupo}</h3>
              <GraficoTotal asignados={general.asignados} aprobados={general.aprobados} revision={general.revision} />
            </section>
            <section className="cap-gr-tarjeta" aria-label="Cumplimiento por tema">
              <h3 className="cap-subtitulo">Cumplimiento por tema</h3>
              <GraficoBarras filas={barrasTema} vacio="Este grupo no tiene temas lanzados." />
            </section>
          </div>
          {desglose !== 'ninguno' && (
            <section className="cap-gr-tarjeta" aria-label={`Cumplimiento por ${desglose}`}>
              <h3 className="cap-subtitulo">Cumplimiento por {desglose === 'gerencia' ? 'gerencia' : 'área'}</h3>
              <GraficoBarras filas={barrasUnidad} vacio="Con estos filtros no hay capacitaciones obligatorias asignadas." />
            </section>
          )}
          <div className="acciones">
            <button className="btn-sec" type="button" onClick={() => setVerTrabajadores(true)} disabled={!temasDelGrupo.length}>
              <Users size={18} aria-hidden="true" /> Ver detalle por trabajador
            </button>
          </div>
        </>
      )}
      {verTrabajadores && <DetalleTrabajadores filas={filtradas} temas={temasDelGrupo} titulo={nombreGrupo} onCerrar={() => setVerTrabajadores(false)} />}
    </Seccion>
  )
}

// ───────────────────────── Detalle por trabajador ─────────────────────────
type Persona = { vinculo: string; persona: string; nombre: string; area: string | null; celdas: Map<string, FilaMatriz>; pendientes: number; revision: number }

function DetalleTrabajadores({ filas, temas, titulo, onCerrar }: { filas: FilaMatriz[]; temas: Tema[]; titulo: string; onCerrar: () => void }) {
  const [texto, setTexto] = useState('')
  const [elegida, setElegida] = useState<Persona | null>(null)
  const ids = new Set(temas.map((t) => t.id))
  const personas = useMemo(() => {
    const m = new Map<string, Persona>()
    for (const f of filas) {
      if (!ids.has(f.tema_id)) continue
      const p = m.get(f.vinculo_id) ?? { vinculo: f.vinculo_id, persona: f.persona_id, nombre: f.apellidos_nombres, area: f.area, celdas: new Map(), pendientes: 0, revision: 0 }
      p.celdas.set(f.tema_id, f)
      if (f.estado === 'en_revision') p.revision++
      else if (f.estado !== 'aprobado') p.pendientes++
      m.set(f.vinculo_id, p)
    }
    return [...m.values()].sort((a, b) => b.pendientes - a.pendientes || a.nombre.localeCompare(b.nombre, 'es'))
  }, [filas, temas]) // eslint-disable-line react-hooks/exhaustive-deps
  const q = texto.trim().toLowerCase()
  const visibles = q ? personas.filter((p) => p.nombre.toLowerCase().includes(q) || (p.area ?? '').toLowerCase().includes(q)) : personas

  return (
    <Ventana titulo={elegida ? elegida.nombre : `Detalle por trabajador · ${titulo}`} onCerrar={elegida ? () => setElegida(null) : onCerrar}>
      {elegida ? (
        <FichaPersona persona={elegida} temas={temas} onVolver={() => setElegida(null)} />
      ) : (
      <div className="cap-trabajadores">
        <label className="field">
          <span>Buscar por nombre o área</span>
          <input type="search" value={texto} maxLength={60} onChange={(e) => setTexto(e.target.value)} />
        </label>
        <p className="nota">
          <Check size={14} aria-hidden="true" /> aprobado · <X size={14} aria-hidden="true" /> pendiente o desaprobado · <Hourglass size={14} aria-hidden="true" /> en revisión · NA no le
          corresponde. Doble clic en una persona (o «Ver») para copiar el enlace de lo que le falta o descargar sus evaluaciones.
        </p>
        <div className="tabla-scroll">
          <table className="tabla cap-matriz">
            <thead>
              <tr>
                <th>Trabajador</th>
                <th>Pendientes</th>
                {temas.map((t) => (
                  <th key={t.id} title={t.titulo}>
                    <span className="cap-col-tema">{t.titulo}</span>
                  </th>
                ))}
                <th><span className="solo-lectores">Acciones</span></th>
              </tr>
            </thead>
            <tbody>
              {visibles.map((p) => (
                <tr key={p.vinculo} onDoubleClick={() => setElegida(p)} className="cap-fila-persona">
                  <td>
                    <b>{p.nombre}</b>
                    {p.area && <small className="cap-sub">{p.area}</small>}
                  </td>
                  <td className={p.pendientes ? 'cap-falta' : ''}>{p.pendientes}{p.revision ? ` (+${p.revision} en revisión)` : ''}</td>
                  {temas.map((t) => {
                    const c = p.celdas.get(t.id)
                    const e = c?.estado
                    return (
                      <td key={t.id} className={`cap-celda cap-c-${e ?? 'na'}`} title={!c ? 'No le corresponde' : e === 'aprobado' ? `Aprobado con ${nota(c.nota)}` : e === 'en_revision' ? 'En revisión' : e === 'vencido' ? 'Vencido' : e === 'desaprobado' ? `Desaprobado (mejor nota ${nota(c.nota)})` : 'Pendiente'}>
                        {!c ? 'NA' : e === 'aprobado' ? <Check size={18} aria-label="Aprobado" /> : e === 'en_revision' ? <Hourglass size={18} aria-label="En revisión" /> : <X size={18} aria-label="Pendiente" />}
                      </td>
                    )
                  })}
                  <td>
                    <button className="btn-link" type="button" onClick={() => setElegida(p)}>
                      Ver
                    </button>
                  </td>
                </tr>
              ))}
              {!visibles.length && (
                <tr>
                  <td colSpan={temas.length + 3} className="nota">No hay personas con estos filtros.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      )}
    </Ventana>
  )
}

function FichaPersona({ persona, temas, onVolver }: { persona: Persona; temas: Tema[]; onVolver: () => void }) {
  const [copiado, setCopiado] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [armando, setArmando] = useState<string | null>(null)
  const suyos = temas.filter((t) => persona.celdas.has(t.id))

  async function copiar(temaId: string) {
    try {
      await navigator.clipboard.writeText(enlaceExamen(temaId))
      setCopiado(temaId)
    } catch {
      setError('No se pudo copiar. Selecciona el enlace y cópialo a mano.')
    }
  }
  async function pdf(c: FilaMatriz, titulo: string) {
    if (!c.intento_id) return
    setArmando(c.intento_id)
    setError(null)
    try {
      const i = await leerIntento(c.intento_id)
      await pdfDeIntento(i, await numeroDeIntento(i.tema_id, i.persona_id, i.enviado_en), i.persona_id, i.tema_id, titulo)
    } catch (e) {
      setError((e as Error).message || 'No se pudo armar el PDF.')
    } finally {
      setArmando(null)
    }
  }

  return (
    <div className="cap-trabajadores">
        <button className="btn-link" type="button" onClick={onVolver}>
          ← Volver a la lista de trabajadores
        </button>
        <Aviso>{error}</Aviso>
        <ul className="cap-ficha">
          {suyos.map((t) => {
            const c = persona.celdas.get(t.id)!
            const falta = c.estado !== 'aprobado' && c.estado !== 'en_revision'
            return (
              <li key={t.id}>
                <span className={`cap-ficha-estado cap-c-${c.estado}`}>
                  {c.estado === 'aprobado' ? <Check size={16} aria-hidden="true" /> : c.estado === 'en_revision' ? <Hourglass size={16} aria-hidden="true" /> : <X size={16} aria-hidden="true" />}
                </span>
                <span className="cap-ficha-texto">
                  <b>{t.titulo}</b>
                  <small>
                    {c.estado === 'aprobado' ? `Aprobado con ${nota(c.nota)}` : c.estado === 'en_revision' ? 'En revisión' : c.estado === 'desaprobado' ? `Desaprobado · mejor nota ${nota(c.nota)}` : c.estado === 'vencido' ? 'Vencido: le toca renovarlo' : 'Pendiente: todavía no lo da'}
                  </small>
                  {falta && (
                    <span className="cap-enlace">
                      <Link2 size={14} aria-hidden="true" />
                      <input type="text" readOnly value={enlaceExamen(t.id)} aria-label={`Enlace del examen de ${t.titulo}`} onFocus={(e) => e.target.select()} />
                      <button className="btn-link" type="button" onClick={() => void copiar(t.id)}>
                        <Copy size={14} aria-hidden="true" /> {copiado === t.id ? 'Copiado' : 'Copiar'}
                      </button>
                    </span>
                  )}
                </span>
                {c.intento_id && (
                  <button className="btn-link" type="button" disabled={armando === c.intento_id} onClick={() => void pdf(c, t.titulo)}>
                    <FileDown size={14} aria-hidden="true" /> {armando === c.intento_id ? 'Armando…' : 'PDF'}
                  </button>
                )}
              </li>
            )
          })}
        </ul>
        <p className="nota">Envía el enlace por WhatsApp o correo. La persona lo abre con su propia cuenta y el examen queda a su nombre.</p>
    </div>
  )
}
