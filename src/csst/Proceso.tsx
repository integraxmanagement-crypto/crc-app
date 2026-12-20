import { ArrowLeft, Camera, Check, Copy, Download, Eye, EyeOff, FileText, Shuffle, Upload } from 'lucide-react'
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BotonEliminar } from '../BotonEliminar'
import { leerHoja } from '../carga/xlsx'
import { db } from '../empresas/datos'
import { Aviso, Seccion } from '../empresas/campos'
import { Ventana } from '../inspecciones/Ventana'
import { atras } from '../ruta'
import { descargarPdf, descargarWord } from './archivo'
import {
  type Cargo, type Config, type Cronograma, type Elegido, type Empresa, type Expediente, type FilaPadron, type Instalacion, type Miembro,
  type Reclamo, anular, avanzar, bytesLogo, CARGOS, cambiarCandidato, cronogramaSugerido, type Dias, diasDe, direccionVoto, esHabil, hayPersoneros, excluir, fechaCorta, guardarInstalacion,
  guardarJunta, guardarPadron, guardarProceso, guardarReclamo, habilesEntre, hoyLima, inscribir, leerConfig, leerEmpresa, leerExpediente,
  leerPersonas, PASOS, periodoTexto, personero, proclamar, resolverReclamo, resultadosPresenciales, subirFoto, TIPO_DOC, urlFoto, votacion,
} from './datos'
import { armar, MODELOS } from './modelos'

type Ctx = { e: Expediente; cfg: Config; recargar: () => Promise<void>; hacer: (f: () => Promise<unknown>, ok?: string) => Promise<boolean>; ocupado: boolean }

export function ProcesoElectoral({ id, online }: { id: string; online: boolean }) {
  const [e, setE] = useState<Expediente | null>(null)
  const [cfg, setCfg] = useState<Config | null>(null)
  const [emp, setEmp] = useState<Empresa | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [ok, setOk] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [ver, setVer] = useState<number | null>(null)
  const [anulando, setAnulando] = useState(false)

  const recargar = useCallback(async () => {
    const x = await leerExpediente(id)
    setE(x)
    if (!emp) setEmp(await leerEmpresa(x.proceso.empresa_id))
  }, [id, emp])
  useEffect(() => {
    if (!online) return
    Promise.all([recargar(), leerConfig().then(setCfg)]).catch((x) => setError((x as Error).message))
  }, [online]) // eslint-disable-line react-hooks/exhaustive-deps

  const hacer = useCallback(async (f: () => Promise<unknown>, texto?: string) => {
    setOcupado(true)
    setError(null)
    setOk(null)
    try {
      await f()
      await recargar()
      if (texto) setOk(texto)
      return true
    } catch (x) {
      setError((x as Error).message)
      return false
    } finally {
      setOcupado(false)
    }
  }, [recargar])

  if (!e || !cfg || !emp)
    return (
      <div className="detalle csst">
        <Aviso>{error}</Aviso>
        {!error && <p className="nota">Cargando…</p>}
      </div>
    )
  const p = e.proceso
  const paso = Math.min(ver ?? p.paso, 8)
  const ctx: Ctx = { e, cfg, recargar, hacer, ocupado }
  const terminado = p.paso >= 9

  return (
    <div className="detalle csst">
      <button className="btn-link csst-volver" type="button" onClick={() => atras('/comite')}>
        <ArrowLeft size={16} aria-hidden="true" /> Procesos de elección
      </button>
      <header className="detalle-cab">
        <h1>{p.organo === 'comite' ? 'Elección del Comité de SST' : 'Elección del Supervisor de SST'} · {periodoTexto(p)}</h1>
        <p>
          {p.anulado ? `Proceso anulado: ${p.motivo_anulacion}` : terminado ? 'Proceso terminado. Puedes descargar todos sus documentos.' : `Paso ${p.paso} de 8. Completa cada paso y descarga su documento; luego pasa al siguiente.`}
        </p>
      </header>

      <ol className="csst-pasos" aria-label="Pasos del proceso">
        {PASOS.map((t, i) => {
          const n = i + 1
          const estado = n < p.paso || terminado ? 'hecho' : n === p.paso ? 'actual' : 'pendiente'
          return (
            <li key={t} data-estado={estado} aria-current={paso === n ? 'step' : undefined}>
              <button type="button" disabled={n > p.paso} onClick={() => setVer(n === p.paso ? null : n)}>
                <span className="csst-num">{estado === 'hecho' ? <Check size={14} aria-hidden="true" /> : n}</span>
                <span>{t}</span>
              </button>
            </li>
          )
        })}
      </ol>

      <Aviso>{error}</Aviso>
      <Aviso tipo="ok">{ok}</Aviso>

      {paso !== p.paso && !terminado && <p className="nota csst-revision">Estás viendo un paso ya hecho. <button className="btn-link" type="button" onClick={() => setVer(null)}>Ir al paso actual</button></p>}

      {paso === 1 && <Paso1 {...ctx} />}
      {paso === 2 && <Paso2 {...ctx} />}
      {paso === 3 && <Paso3 {...ctx} />}
      {paso === 4 && <Paso4 {...ctx} />}
      {paso === 5 && <Paso5 {...ctx} />}
      {paso === 6 && <Paso6 {...ctx} />}
      {paso === 7 && <Paso7 {...ctx} />}
      {paso === 8 && <Paso8 {...ctx} />}

      <Documentos e={e} emp={emp} cfg={cfg} hasta={terminado ? 9 : paso} />

      {!p.anulado && (
        <div className="acciones csst-navegar">
          {!terminado && paso === p.paso && (
            <button className="btn" type="button" disabled={ocupado} onClick={() => void hacer(() => avanzar(p.id, p.paso + 1), p.paso === 8 ? 'Proceso terminado.' : `Listo. Ahora: ${PASOS[p.paso]}.`)}>
              {p.paso === 8 ? 'Terminar el proceso' : `Siguiente paso: ${PASOS[p.paso]}`}
            </button>
          )}
          {!terminado && paso === p.paso && p.paso > 1 && !(p.paso >= 6 && p.votacion !== 'cerrada') && (
            <button className="btn-link" type="button" disabled={ocupado} onClick={() => void hacer(() => avanzar(p.id, p.paso - 1))}>Volver al paso anterior</button>
          )}
          {!terminado && (
            <button className="btn-link csst-anular" type="button" onClick={() => setAnulando(true)}>Anular el proceso</button>
          )}
        </div>
      )}
      {anulando && <Anular onCerrar={() => setAnulando(false)} onAnular={(m) => void hacer(() => anular(p.id, m), 'Proceso anulado.').then((x) => x && setAnulando(false))} />}
    </div>
  )
}

function Anular({ onCerrar, onAnular }: { onCerrar: () => void; onAnular: (motivo: string) => void }) {
  const [m, setM] = useState('')
  return (
    <Ventana titulo="Anular el proceso" onCerrar={onCerrar} angosta>
      <div className="form">
        <p className="nota">El proceso queda guardado como anulado y ya no se puede seguir. Si la votación estaba abierta, se cierra.</p>
        <label className="field">
          <span>Motivo</span>
          <textarea rows={3} value={m} onChange={(x) => setM(x.target.value)} />
        </label>
        <div className="acciones">
          <button className="btn-peligro" type="button" disabled={m.trim().length < 5} onClick={() => onAnular(m)}>Anular</button>
          <button className="btn-link" type="button" onClick={onCerrar}>Cancelar</button>
        </div>
      </div>
    </Ventana>
  )
}

// ───────── Documentos del proceso (PDF y Word) ─────────
function Documentos({ e, emp, cfg, hasta }: { e: Expediente; emp: Empresa; cfg: Config; hasta: number }) {
  const [ocupado, setOcupado] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const lista = MODELOS.filter((m) => m.paso <= hasta && (!m.solo || m.solo(e)))
  async function bajar(clave: string, formato: 'pdf' | 'word') {
    setOcupado(`${clave}${formato}`)
    setError(null)
    try {
      const logo = await bytesLogo(emp.logo)
      const d = armar(clave, e, emp, logo, cfg.plazos)
      if (formato === 'pdf') await descargarPdf(d)
      else descargarWord(d)
    } catch (x) {
      setError((x as Error).message || 'No se pudo armar el documento.')
    } finally {
      setOcupado(null)
    }
  }
  return (
    <Seccion titulo="Documentos">
      <p className="nota">Salen con el logo y el nombre de la empresa, y con los datos de este proceso. En Word puedes completarlos o corregirlos antes de imprimir.</p>
      <Aviso>{error}</Aviso>
      <ul className="lista csst-docs">
        {lista.map((m) => (
          <li key={m.clave}>
            <div>
              <FileText size={18} aria-hidden="true" />
              <span>
                <b>{m.titulo}</b>
                {m.anexo && <small> · {m.anexo}</small>}
              </span>
            </div>
            <div className="csst-bajar">
              <button className="btn-sec" type="button" disabled={!!ocupado} onClick={() => void bajar(m.clave, 'pdf')} aria-label={`${m.titulo} en PDF`}>
                <Download size={16} aria-hidden="true" /> PDF
              </button>
              <button className="btn-sec" type="button" disabled={!!ocupado} onClick={() => void bajar(m.clave, 'word')} aria-label={`${m.titulo} en Word`}>
                <Download size={16} aria-hidden="true" /> Word
              </button>
            </div>
          </li>
        ))}
      </ul>
    </Seccion>
  )
}

// ───────── Paso 1: datos, padrón y Junta ─────────
function Paso1({ e, hacer, ocupado }: Ctx) {
  const p = e.proceso
  const editable = p.paso === 1
  const [datos, setDatos] = useState({
    titulares: p.titulares, suplentes: p.suplentes, max_marcas: p.max_marcas, modalidad: p.modalidad, voto_enlace: p.voto_enlace,
    hay_sindicato: p.hay_sindicato, sindicato: p.sindicato ?? '', ciudad: p.ciudad ?? '', lugar: p.lugar ?? '',
  })
  const [cargaVentana, setCargaVentana] = useState(false)
  const [junta, setJunta] = useState<Partial<Record<Cargo, string>>>(e.junta)
  useEffect(() => setJunta(e.junta), [e.junta])
  const habiles = e.padron.filter((x) => !x.excluido)
  const excluidos = e.padron.filter((x) => x.excluido)
  const [verExcluir, setVerExcluir] = useState(false)
  const [buscar, setBuscar] = useState('')

  return (
    <>
      <Seccion titulo="1. Datos del proceso">
        <div className="form">
          <div className="fila3">
            {p.organo === 'comite' && (
              <label className="field">
                <span>Titulares a elegir</span>
                <select disabled={!editable} value={datos.titulares} onChange={(x) => setDatos({ ...datos, titulares: Number(x.target.value) })}>
                  {[2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
              </label>
            )}
            <label className="field">
              <span>Suplentes a elegir</span>
              <select disabled={!editable} value={datos.suplentes} onChange={(x) => setDatos({ ...datos, suplentes: Number(x.target.value) })}>
                {(p.organo === 'comite' ? [0, 1, 2, 3, 4, 5, 6] : [0, 1]).map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
            <label className="field">
              <span>Máximo de candidatos que marca cada votante</span>
              <select disabled={p.votacion !== 'cerrada'} value={datos.max_marcas} onChange={(x) => setDatos({ ...datos, max_marcas: Number(x.target.value) })}>
                {[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
          </div>
          <fieldset>
            <legend>Forma de votar</legend>
            <label className="check">
              <input type="radio" disabled={p.votacion !== 'cerrada'} checked={datos.modalidad === 'en_linea'} onChange={() => setDatos({ ...datos, modalidad: 'en_linea' })} />
              <span>En la app</span>
            </label>
            {datos.modalidad === 'en_linea' && (
              <label className="check csst-sub">
                <input type="checkbox" disabled={p.votacion !== 'cerrada'} checked={datos.voto_enlace} onChange={(x) => setDatos({ ...datos, voto_enlace: x.target.checked })} />
                <span>También por enlace, con el número de documento (para quien no tiene cuenta). Un voto por documento del padrón.</span>
              </label>
            )}
            <label className="check">
              <input type="radio" disabled={p.votacion !== 'cerrada'} checked={datos.modalidad === 'presencial'} onChange={() => setDatos({ ...datos, modalidad: 'presencial' })} />
              <span>Presencial, con cédulas</span>
            </label>
          </fieldset>
          <div className="fila2">
            <label className="field">
              <span>Ciudad (para las actas)</span>
              <input value={datos.ciudad} maxLength={60} onChange={(x) => setDatos({ ...datos, ciudad: x.target.value })} placeholder="Ej.: Callao" />
            </label>
            <SelectorDireccion valor={datos.lugar} onCambio={(v) => setDatos({ ...datos, lugar: v })} />
          </div>
          <label className="check">
            <input type="checkbox" checked={datos.hay_sindicato} onChange={(x) => setDatos({ ...datos, hay_sindicato: x.target.checked })} />
            <span>La empresa tiene sindicato (entonces el sindicato convoca y se descarga la carta del Anexo 1)</span>
          </label>
          {datos.hay_sindicato && (
            <label className="field">
              <span>Nombre del sindicato</span>
              <input value={datos.sindicato} maxLength={200} onChange={(x) => setDatos({ ...datos, sindicato: x.target.value })} />
            </label>
          )}
          <div className="acciones">
            <button className="btn-sec" type="button" disabled={ocupado} onClick={() => {
              const cambios: Record<string, unknown> = { hay_sindicato: datos.hay_sindicato, sindicato: datos.sindicato, ciudad: datos.ciudad, lugar: datos.lugar }
              if (p.votacion === 'cerrada') Object.assign(cambios, { titulares: datos.titulares, suplentes: datos.suplentes, max_marcas: datos.max_marcas, modalidad: datos.modalidad, voto_enlace: datos.modalidad === 'en_linea' && datos.voto_enlace })
              void hacer(() => guardarProceso(p.id, cambios), 'Datos guardados.')
            }}>Guardar datos</button>
          </div>
        </div>
      </Seccion>

      <Seccion
        titulo="2. Padrón electoral"
        accion={editable && (
          <button className="btn-sec" type="button" onClick={() => setCargaVentana(true)}>
            <Upload size={16} aria-hidden="true" /> {e.padron.length ? 'Volver a cargar el padrón' : 'Cargar el padrón'}
          </button>
        )}
      >
        {!e.padron.length ? (
          <p className="nota">Carga la lista completa de trabajadores: desde los usuarios de CRC o desde un Excel. Luego se quitan la alta dirección y el personal de confianza.</p>
        ) : (
          <>
            <p>
              <b>{habiles.length}</b> trabajadores habilitados para votar · <b>{excluidos.length}</b> fuera del padrón (alta dirección o confianza).
              {p.padron_depurado ? ' La lista se cargó ya depurada.' : ''}
            </p>
            {editable && (
              <button className="btn-link" type="button" onClick={() => setVerExcluir(!verExcluir)}>
                {verExcluir ? 'Ocultar la lista' : 'Revisar la lista y marcar alta dirección o confianza'}
              </button>
            )}
            {verExcluir && (
              <>
                <label className="field">
                  <span>Buscar</span>
                  <input type="search" value={buscar} onChange={(x) => setBuscar(x.target.value)} placeholder="Nombre o documento" />
                </label>
                <div className="tabla-scroll csst-tabla-alta">
                  <table className="tabla">
                    <thead><tr><th>Trabajador</th><th>Documento</th><th>Puesto</th><th>¿Fuera del padrón?</th></tr></thead>
                    <tbody>
                      {e.padron.filter((x) => !buscar.trim() || `${x.apellidos_nombres} ${x.numero_documento}`.toLowerCase().includes(buscar.trim().toLowerCase())).slice(0, 300).map((x) => (
                        <tr key={x.id}>
                          <td>{x.apellidos_nombres}</td>
                          <td>{TIPO_DOC[x.tipo_documento]} {x.numero_documento}</td>
                          <td>{x.puesto ?? '—'}</td>
                          <td>
                            <select aria-label={`Situación de ${x.apellidos_nombres}`} value={x.excluido ?? ''} disabled={ocupado} onChange={(ev) => void hacer(() => excluir(x.id, ev.target.value || null))}>
                              <option value="">Vota</option>
                              <option value="alta_direccion">Alta dirección (no vota)</option>
                              <option value="personal_confianza">Personal de confianza (no vota)</option>
                            </select>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </>
        )}
      </Seccion>

      <Seccion titulo={p.organo === 'comite' ? '3. Junta Electoral' : '3. Junta Electoral (opcional para el supervisor)'}>
        <p className="nota">La eligen los trabajadores o, si no, el empleador. Sus miembros son trabajadores del padrón, mayores de 18 años, sin alta dirección ni personal de confianza, y no pueden ser candidatos. No entran a la app: sus nombres van en los documentos.</p>
        {!habiles.length ? (
          <p className="nota">Primero carga el padrón.</p>
        ) : (
          <div className="form">
            <div className="fila2">
              {CARGOS.map((k) => (
                <label key={k.clave} className="field">
                  <span>{k.titulo}</span>
                  <select disabled={!editable} value={junta[k.clave] ?? ''} onChange={(x) => setJunta({ ...junta, [k.clave]: x.target.value || undefined })}>
                    <option value="">—</option>
                    {habiles.map((h) => <option key={h.id} value={h.id}>{h.apellidos_nombres}</option>)}
                  </select>
                </label>
              ))}
            </div>
            {editable && (
              <div className="acciones">
                <button className="btn-sec" type="button" disabled={ocupado} onClick={() => void hacer(() => guardarJunta(p.id, junta), 'Junta Electoral guardada.')}>Guardar Junta Electoral</button>
              </div>
            )}
          </div>
        )}
      </Seccion>
      {cargaVentana && <CargaPadron procesoId={p.id} onCerrar={() => setCargaVentana(false)} hacer={hacer} />}
    </>
  )
}

type SedeDir = { id: string; nombre: string; dir: string }

/** Dirección: se eligen una o más sedes de la empresa (ya cargadas) y, como última opción, «Otra» para escribirla a mano. */
function SelectorDireccion({ valor, onCambio }: { valor: string; onCambio: (v: string) => void }) {
  const [sedes, setSedes] = useState<SedeDir[] | null>(null)
  useEffect(() => {
    void db().from('sedes').select('id, nombre, direccion, distrito, provincia').eq('activa', true).order('nombre').then(({ data }) =>
      setSedes((data ?? []).map((x) => ({ id: x.id, nombre: x.nombre, dir: [x.direccion, x.distrito, x.provincia].filter(Boolean).join(', ') })).filter((x) => x.dir)),
    )
  }, [])
  const partes = valor.split('; ').map((x) => x.trim()).filter(Boolean)
  const marcadas = new Set((sedes ?? []).filter((x) => partes.includes(x.dir)).map((x) => x.id))
  const [otraActiva, setOtraActiva] = useState<boolean | null>(null)
  const otraTexto = partes.filter((x) => !(sedes ?? []).some((y) => y.dir === x)).join('; ')
  const otra = otraActiva ?? !!otraTexto
  // Con una sola sede y nada escrito, esa sede queda elegida de entrada.
  useEffect(() => {
    if (sedes?.length === 1 && !valor) onCambio(sedes[0].dir)
  }, [sedes]) // eslint-disable-line react-hooks/exhaustive-deps
  const armar = (ids: Set<string>, texto: string, conOtra: boolean) =>
    [...(sedes ?? []).filter((x) => ids.has(x.id)).map((x) => x.dir), ...(conOtra && texto.trim() ? [texto.trim().replace(/;/g, ',')] : [])].join('; ')
  return (
    <fieldset>
      <legend>Lugar de inscripción y de votación presencial</legend>
      {sedes === null ? <p className="nota">Cargando sedes…</p> : (
        <>
          {sedes.map((x) => (
            <label key={x.id} className="check">
              <input type="checkbox" checked={marcadas.has(x.id)} onChange={(ev) => { const n = new Set(marcadas); if (ev.target.checked) n.add(x.id); else n.delete(x.id); onCambio(armar(n, otraTexto, otra)) }} />
              <span><b>{x.nombre}</b> — {x.dir}</span>
            </label>
          ))}
          <label className="check">
            <input type="checkbox" checked={otra} onChange={(ev) => { setOtraActiva(ev.target.checked); onCambio(armar(marcadas, ev.target.checked ? otraTexto : '', ev.target.checked)) }} />
            <span>Otra:</span>
          </label>
          {otra && (
            <label className="field csst-sub">
              <span>Escribe la dirección</span>
              <input value={otraTexto} maxLength={200} onChange={(ev) => onCambio(armar(marcadas, ev.target.value, true))} />
            </label>
          )}
        </>
      )}
    </fieldset>
  )
}

type Fila = { tipo_documento: string; numero_documento: string; apellidos_nombres: string; puesto: string | null; area: string | null; excluido: string | null }

function CargaPadron({ procesoId, onCerrar, hacer }: { procesoId: string; onCerrar: () => void; hacer: Ctx['hacer'] }) {
  const [filas, setFilas] = useState<Fila[] | null>(null)
  const [origen, setOrigen] = useState<'crc' | 'excel' | null>(null)
  const [depurado, setDepurado] = useState<boolean | null>(null)
  const [error, setError] = useState<string | null>(null)
  const archivo = useRef<HTMLInputElement>(null)
  async function desdeCrc() {
    setError(null)
    try {
      const ps = (await leerPersonas()) ?? []
      setFilas(ps.map((x) => ({ tipo_documento: x.tipo_documento, numero_documento: x.numero_documento, apellidos_nombres: x.nombre, puesto: x.puesto, area: x.area, excluido: x.alta_direccion ? 'alta_direccion' : x.personal_confianza ? 'personal_confianza' : null })))
      setOrigen('crc')
    } catch (x) {
      setError((x as Error).message)
    }
  }
  async function desdeExcel(f: File) {
    setError(null)
    try {
      const hoja = await leerHoja(await f.arrayBuffer(), 'Padrón')
      const todas = [...hoja.filas.entries()].sort((a, b) => a[0] - b[0]).map(([, c]) => c.map((v) => (v == null ? '' : String(v).trim())))
      const cab = todas.findIndex((r) => r.some((v) => /documento|dni/i.test(v)))
      const titulos = (cab >= 0 ? todas[cab] : []).map((v) => v.toLowerCase())
      const col = (re: RegExp, def: number) => { const i = titulos.findIndex((t) => re.test(t)); return i >= 0 ? i : def }
      const cDoc = col(/documento|dni|n[uú]mero/, 0)
      const cNom = col(/nombre/, 1)
      const cPue = col(/puesto|cargo/, 2)
      const cAre = col(/[aá]rea|unidad/, 3)
      const cTipo = titulos.findIndex((t) => /^tipo/.test(t))
      const lista = todas.slice(cab + 1).filter((r) => r[cDoc] && r[cNom]).map((r) => {
        const doc = r[cDoc].toUpperCase().replace(/[\s.-]/g, '')
        const t = cTipo >= 0 ? r[cTipo].toLowerCase() : ''
        return {
          tipo_documento: /pas/.test(t) ? 'pas' : /ce|extranj|carn/.test(t) ? 'ce' : /^\d{8}$/.test(doc) ? 'dni' : 'ce',
          numero_documento: /^\d{7}$/.test(doc) ? `0${doc}` : doc,
          apellidos_nombres: r[cNom], puesto: r[cPue] || null, area: r[cAre] || null, excluido: null,
        }
      })
      if (!lista.length) throw new Error('No se encontraron trabajadores. La hoja debe tener columnas «Documento» y «Apellidos y nombres» (y, si quieres, «Puesto» y «Área»).')
      setFilas(lista)
      setOrigen('excel')
    } catch (x) {
      setError((x as Error).message)
    }
  }
  return (
    <Ventana titulo="Cargar el padrón electoral" onCerrar={onCerrar}>
      <div className="form">
        {!filas ? (
          <>
            <p>¿De dónde sale la lista de trabajadores?</p>
            <div className="acciones">
              <button className="btn" type="button" onClick={() => void desdeCrc()}>Usuarios activos de CRC</button>
              <button className="btn-sec" type="button" onClick={() => archivo.current?.click()}>
                <Upload size={16} aria-hidden="true" /> Desde un Excel
              </button>
              <input ref={archivo} type="file" hidden accept=".xlsx" onChange={(x) => { const f = x.target.files?.[0]; if (f) void desdeExcel(f); x.target.value = '' }} />
            </div>
            <p className="nota">Excel: una fila por trabajador con las columnas «Documento», «Apellidos y nombres», «Puesto» y «Área» (las dos últimas son opcionales).</p>
          </>
        ) : (
          <>
            <p>
              Se encontraron <b>{filas.length}</b> trabajadores {origen === 'crc' ? 'en CRC' : 'en el Excel'}.
              {filas.some((f) => f.excluido) && ` ${filas.filter((f) => f.excluido).length} ya están marcados como alta dirección o confianza y quedan fuera.`}
            </p>
            <fieldset>
              <legend>¿Esta lista ya está depurada, es decir, sin alta dirección ni personal de confianza?</legend>
              <label className="check">
                <input type="radio" checked={depurado === true} onChange={() => setDepurado(true)} />
                <span>Sí, ya está depurada.</span>
              </label>
              <label className="check">
                <input type="radio" checked={depurado === false} onChange={() => setDepurado(false)} />
                <span>No. Los marcaré a mano en la lista del padrón (o en la pestaña «Alta dirección y personal de confianza»).</span>
              </label>
            </fieldset>
            <p className="nota">Cargar reemplaza el padrón anterior de este proceso y borra la Junta Electoral elegida.</p>
          </>
        )}
        <Aviso>{error}</Aviso>
        <div className="acciones">
          {filas && <button className="btn" type="button" disabled={depurado === null} onClick={() => void hacer(() => guardarPadron(procesoId, filas, depurado!), depurado ? 'Padrón cargado.' : 'Padrón cargado. Ahora revisa la lista y marca a la alta dirección y al personal de confianza.').then((x) => x && onCerrar())}>Cargar padrón</button>}
          <button className="btn-link" type="button" onClick={onCerrar}>Cancelar</button>
        </div>
      </div>
    </Ventana>
  )
}

// ───────── Paso 2: convocatoria y cronograma ─────────
const CAMPOS_CRONO: { clave: keyof Cronograma; texto: string; tipo?: 'time' }[] = [
  { clave: 'convocatoria', texto: 'Convocatoria y publicación del padrón' },
  { clave: 'inscripcion_desde', texto: 'Inscripción de candidatos: desde' },
  { clave: 'inscripcion_hasta', texto: 'Inscripción de candidatos: hasta' },
  { clave: 'publicacion_inscritos', texto: 'Publicación de la lista de inscritos' },
  { clave: 'tachas_hasta', texto: 'Tachas: hasta' },
  { clave: 'publicacion_aptos', texto: 'Publicación de candidatos aptos' },
  { clave: 'personeros_hasta', texto: 'Designación de personeros: hasta' },
  { clave: 'eleccion', texto: 'Día de la elección' },
  { clave: 'hora_inicio', texto: 'Hora de inicio de la votación', tipo: 'time' },
  { clave: 'hora_fin', texto: 'Hora de cierre de la votación', tipo: 'time' },
  { clave: 'impugnacion_hasta', texto: 'Impugnación al acta: hasta' },
  { clave: 'instalacion', texto: 'Instalación' },
]

const MESES_CAL = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']

/** Calendario para marcar uno o más días no laborables de este proceso (además de los feriados de la empresa, que salen ya marcados). */
function CalendarioFeriados({ inicio, empresa, propios, dias, onCambio, disabled }: { inicio: string; empresa: string[]; propios: string[]; dias: Dias; onCambio: (f: string[]) => void; disabled: boolean }) {
  const [mes, setMes] = useState(() => (inicio || hoyLima()).slice(0, 7))
  const [a, m] = mes.split('-').map(Number)
  const primero = new Date(Date.UTC(a, m - 1, 1)).getUTCDay() // 0 = domingo
  const total = new Date(Date.UTC(a, m, 0)).getUTCDate()
  const celdas: (string | null)[] = [...Array(primero === 0 ? 6 : primero - 1).fill(null), ...Array.from({ length: total }, (_, i) => `${mes}-${String(i + 1).padStart(2, '0')}`)]
  const mover = (n: number) => { const d = new Date(Date.UTC(a, m - 1 + n, 1)); setMes(d.toISOString().slice(0, 7)) }
  return (
    <div className="csst-cal">
      <div className="csst-cal-cab">
        <button type="button" className="btn-sec" aria-label="Mes anterior" onClick={() => mover(-1)}>‹</button>
        <b>{MESES_CAL[m - 1]} {a}</b>
        <button type="button" className="btn-sec" aria-label="Mes siguiente" onClick={() => mover(1)}>›</button>
      </div>
      <div className="csst-cal-grilla" role="group" aria-label="Días no laborables del proceso">
        {['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((d, i) => <span key={i} className="csst-cal-dia-nombre">{d}</span>)}
        {celdas.map((f, i) => {
          if (!f) return <span key={`v${i}`} />
          const deEmpresa = empresa.includes(f)
          const propio = propios.includes(f)
          const finde = !deEmpresa && !propio && !esHabil(f, dias)
          return (
            <button
              key={f}
              type="button"
              className="csst-cal-dia"
              data-estado={deEmpresa ? 'empresa' : propio ? 'propio' : finde ? 'finde' : 'habil'}
              aria-pressed={propio}
              disabled={disabled || deEmpresa}
              title={deEmpresa ? 'Feriado de la empresa (se cambia en el engranaje)' : propio ? 'Quitar este día no laborable' : 'Marcar como no laborable'}
              onClick={() => onCambio(propio ? propios.filter((x) => x !== f) : [...propios, f].sort())}
            >
              {Number(f.slice(8))}
            </button>
          )
        })}
      </div>
      <p className="nota csst-cal-leyenda">
        <span className="csst-cal-dia" data-estado="propio" aria-hidden="true">·</span> día no laborable de este proceso ·{' '}
        <span className="csst-cal-dia" data-estado="empresa" aria-hidden="true">·</span> feriado ya cargado ·{' '}
        <span className="csst-cal-dia" data-estado="finde" aria-hidden="true">·</span> fin de semana no laborable
      </p>
    </div>
  )
}

function Paso2({ e, cfg, hacer, ocupado }: Ctx) {
  const p = e.proceso
  const [c, setC] = useState<Cronograma>(p.cronograma)
  const editable = p.paso <= 2
  const presencial = p.modalidad === 'presencial'
  const conPersoneros = hayPersoneros({ modalidad: p.modalidad, cronograma: c })
  const dias = diasDe(cfg.feriados, c)
  const campos = CAMPOS_CRONO.filter((k) => conPersoneros || k.clave !== 'personeros_hasta')
  const entre = c.publicacion_inscritos && c.eleccion ? habilesEntre(c.publicacion_inscritos, c.eleccion, dias) : null
  const calcular = (desdeCero: boolean) => {
    const base: Cronograma = desdeCero
      ? { convocatoria: c.convocatoria, hora_inicio: c.hora_inicio, hora_fin: c.hora_fin, sabado_laborable: c.sabado_laborable, domingo_laborable: c.domingo_laborable, feriados_extra: c.feriados_extra, con_personeros: c.con_personeros }
      : c
    return cronogramaSugerido(base, cfg.plazos, dias, conPersoneros)
  }
  return (
    <Seccion titulo="Convocatoria y cronograma">
      <p className="nota">
        Escribe la fecha de la convocatoria. CRC calcula las fechas que dejes vacías con los plazos del engranaje, contando solo los días hábiles, y respeta las que ya escribiste.
        Marca abajo si se trabaja sábado o domingo y los días no laborables de este proceso. Al guardar se revisa que cumpla la norma.
        {p.hay_sindicato && ` Con sindicato, este convoca dentro de los ${cfg.plazos.convocatoria_sindicato_dias} días calendario de recibida la carta; si no lo hace, el empleador convoca dentro de los ${cfg.plazos.convocatoria_empleador_dias_habiles} días hábiles siguientes.`}
      </p>
      <div className="form">
        <fieldset>
          <legend>Días laborables</legend>
          <p className="nota">Lunes a viernes se cuentan siempre.</p>
          <label className="check">
            <input type="checkbox" disabled={!editable} checked={!!c.sabado_laborable} onChange={(x) => setC({ ...c, sabado_laborable: x.target.checked })} />
            <span>Se trabaja el sábado</span>
          </label>
          <label className="check">
            <input type="checkbox" disabled={!editable} checked={!!c.domingo_laborable} onChange={(x) => setC({ ...c, domingo_laborable: x.target.checked })} />
            <span>Se trabaja el domingo</span>
          </label>
          <CalendarioFeriados inicio={c.convocatoria ?? ''} empresa={cfg.feriados} propios={c.feriados_extra ?? []} dias={dias} disabled={!editable} onCambio={(f) => setC({ ...c, feriados_extra: f })} />
        </fieldset>
        <div className="csst-crono">
          {campos.map((k) => (
            <label key={k.clave} className="field">
              <span>{k.texto}</span>
              <input type={k.tipo ?? 'date'} disabled={!editable} value={(c[k.clave] as string | undefined) ?? ''} onChange={(x) => setC({ ...c, [k.clave]: x.target.value || undefined })} />
              {k.tipo !== 'time' && c[k.clave] && !esHabil(c[k.clave] as string, dias) && <small className="csst-alerta">No es día laborable</small>}
            </label>
          ))}
        </div>
        {presencial ? (
          <label className="check">
            <input type="checkbox" disabled={!editable} checked={conPersoneros} onChange={(x) => setC({ ...c, con_personeros: x.target.checked })} />
            <span>¿Habrá designación de personeros? (opcional; si no, no se pregunta nada más de personeros)</span>
          </label>
        ) : (
          <p className="nota">Como la votación es virtual, no hay designación de personeros.</p>
        )}
        {entre !== null && (
          <p className={entre < cfg.plazos.inscritos_a_eleccion_dias_habiles ? 'alert' : 'nota'}>
            Entre la lista de inscritos y la elección hay {entre} días hábiles (mínimo {cfg.plazos.inscritos_a_eleccion_dias_habiles}).
          </p>
        )}
        {editable && (
          <div className="acciones">
            <button className="btn-sec" type="button" disabled={!c.convocatoria} onClick={() => setC(calcular(false))}>Calcular las fechas vacías</button>
            <button className="btn-link" type="button" disabled={!c.convocatoria} onClick={() => setC(calcular(true))}>Volver a calcular todo</button>
            <button className="btn" type="button" disabled={ocupado} onClick={() => {
              const base = c.convocatoria ? calcular(false) : c
              const listo = conPersoneros ? base : { ...base, personeros_hasta: undefined }
              setC(listo)
              void hacer(() => guardarProceso(p.id, { cronograma: listo }), 'Cronograma guardado.')
            }}>Guardar cronograma</button>
          </div>
        )}
      </div>
    </Seccion>
  )
}

// ───────── Paso 3: inscripción ─────────
function Paso3({ e, hacer, ocupado }: Ctx) {
  const p = e.proceso
  const [elegido, setElegido] = useState('')
  const [fecha, setFecha] = useState(hoyLima())
  const porId = useMemo(() => new Map(e.padron.map((x) => [x.id, x])), [e.padron])
  const ocupados = new Set([...e.candidatos.filter((c) => c.estado !== 'retirado').map((c) => c.padron_id), ...Object.values(e.junta)])
  const opciones = e.padron.filter((x) => !x.excluido && !ocupados.has(x.id))
  const editable = p.paso === 3 || p.paso === 4
  const { inscripcion_desde: desde, inscripcion_hasta: hasta } = p.cronograma
  const fuera = !fecha || (!!desde && fecha < desde) || (!!hasta && fecha > hasta)
  return (
    <Seccion titulo="Inscripción de candidatos">
      <p className="nota">
        Del {fechaCorta(p.cronograma.inscripcion_desde)} al {fechaCorta(p.cronograma.inscripcion_hasta)}. Cada candidato entrega su carta (descárgala abajo) con copia de su documento.
        Solo pueden postular trabajadores del padrón; no la alta dirección, el personal de confianza ni la Junta Electoral.
      </p>
      {editable && p.paso === 3 && (
        <div className="form fila2 csst-inscribir">
          <label className="field">
            <span>Trabajador</span>
            <select value={elegido} onChange={(x) => setElegido(x.target.value)}>
              <option value="">Elige…</option>
              {opciones.map((x) => <option key={x.id} value={x.id}>{x.apellidos_nombres} ({x.numero_documento})</option>)}
            </select>
          </label>
          <label className="field">
            <span>Fecha de la carta</span>
            <input type="date" value={fecha} min={p.cronograma.inscripcion_desde} max={p.cronograma.inscripcion_hasta} onChange={(x) => setFecha(x.target.value)} />
            {fuera && <small className="csst-alerta">La fecha debe estar dentro del periodo de inscripción ({fechaCorta(p.cronograma.inscripcion_desde)} al {fechaCorta(p.cronograma.inscripcion_hasta)}).</small>}
          </label>
          <button className="btn" type="button" disabled={!elegido || ocupado || fuera} onClick={() => void hacer(() => inscribir(p.id, elegido, fecha), 'Candidato inscrito.').then((x) => x && setElegido(''))}>Inscribir</button>
        </div>
      )}
      <ListaCandidatos e={e} porId={porId} hacer={hacer} ocupado={ocupado} modo="inscripcion" />
    </Seccion>
  )
}

function ListaCandidatos({ e, porId, hacer, ocupado, modo }: { e: Expediente; porId: Map<string, FilaPadron>; hacer: Ctx['hacer']; ocupado: boolean; modo: 'inscripcion' | 'revision' | 'aptos' }) {
  const p = e.proceso
  const lista = e.candidatos.filter((c) => (modo === 'aptos' ? c.estado === 'inscrito' && c.requisitos : true))
  const editable = p.votacion === 'cerrada' && p.paso <= 5
  const archivo = useRef<HTMLInputElement>(null)
  const [paraFoto, setParaFoto] = useState<string | null>(null)
  const [fotos, setFotos] = useState<Record<string, string | null>>({})
  useEffect(() => {
    for (const c of e.candidatos) if (c.foto && !(c.foto in fotos)) void urlFoto(c.foto).then((u) => setFotos((f) => ({ ...f, [c.foto!]: u })))
  }, [e.candidatos]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!lista.length) return <p className="nota">Todavía no hay candidatos.</p>
  return (
    <>
      <ul className="lista csst-candidatos">
        {lista.map((c) => {
          const x = porId.get(c.padron_id)
          return (
            <li key={c.id} data-estado={c.estado}>
              <div className="csst-cand">
                <span className="csst-foto">{c.foto && fotos[c.foto] ? <img src={fotos[c.foto]!} alt="" /> : <Camera size={20} aria-hidden="true" />}</span>
                <span>
                  <b>{x?.apellidos_nombres}</b>
                  <small>{TIPO_DOC[x?.tipo_documento ?? '']} {x?.numero_documento}{x?.puesto ? ` · ${x.puesto}` : ''} · inscrito el {fechaCorta(c.inscrito_el)}</small>
                </span>
              </div>
              <div className="csst-cand-acciones">
                {c.estado === 'tachado' && <span className="chip chip-mal">Tachado</span>}
                {c.estado === 'retirado' && <span className="chip">Retirado</span>}
                {c.estado === 'inscrito' && modo !== 'inscripcion' && (
                  <label className="check">
                    <input type="checkbox" checked={c.requisitos} disabled={!editable || p.paso !== 4 || ocupado} onChange={(ev) => void hacer(() => cambiarCandidato(c.id, { requisitos: ev.target.checked }))} />
                    <span>Requisitos verificados</span>
                  </label>
                )}
                {editable && c.estado === 'inscrito' && (
                  <button className="btn-sec" type="button" disabled={ocupado} onClick={() => (setParaFoto(c.id), archivo.current?.click())}>
                    <Camera size={16} aria-hidden="true" /> {c.foto ? 'Cambiar foto' : 'Foto'}
                  </button>
                )}
                {editable && p.paso <= 4 && c.estado === 'inscrito' && (
                  <BotonEliminar compacto etiqueta={x?.apellidos_nombres ?? 'candidato'} verbo="retirar" onEliminar={() => hacer(() => cambiarCandidato(c.id, { estado: 'retirado' }), 'Candidato retirado.')} />
                )}
                {editable && p.paso === 3 && c.estado === 'retirado' && (
                  <button className="btn-link" type="button" disabled={ocupado} onClick={() => void hacer(() => cambiarCandidato(c.id, { estado: 'inscrito' }))}>Volver a inscribir</button>
                )}
              </div>
            </li>
          )
        })}
      </ul>
      <input ref={archivo} type="file" hidden accept="image/jpeg,image/png,image/webp" onChange={(ev) => {
        const f = ev.target.files?.[0]
        ev.target.value = ''
        if (f && paraFoto) void hacer(() => subirFoto(p, paraFoto, f), 'Foto guardada.')
      }} />
    </>
  )
}

// ───────── Paso 4: inscritos y tachas ─────────
function Paso4({ e, hacer, ocupado }: Ctx) {
  const porId = useMemo(() => new Map(e.padron.map((x) => [x.id, x])), [e.padron])
  return (
    <>
      <Seccion titulo="Lista de inscritos">
        <p className="nota">Publica la lista de inscritos (documento abajo) el {fechaCorta(e.proceso.cronograma.publicacion_inscritos)}. Verifica los requisitos de cada candidato (trabajador de la empresa, 18 años o más) y, si quieres, sube su foto: se verá al votar.</p>
        <ListaCandidatos e={e} porId={porId} hacer={hacer} ocupado={ocupado} modo="revision" />
      </Seccion>
      <Reclamos e={e} tipo="tacha" hacer={hacer} ocupado={ocupado} porId={porId} />
    </>
  )
}

function Reclamos({ e, tipo, hacer, ocupado, porId }: { e: Expediente; tipo: 'tacha' | 'impugnacion'; hacer: Ctx['hacer']; ocupado: boolean; porId: Map<string, FilaPadron> }) {
  const p = e.proceso
  const lista = e.reclamos.filter((r) => r.tipo === tipo)
  const [nuevo, setNuevo] = useState(false)
  const [resolver, setResolver] = useState<Reclamo | null>(null)
  const puede = tipo === 'tacha' ? p.paso === 4 && p.votacion === 'cerrada' : p.paso === 7 || p.paso === 8
  const nombre = (cid: string | null) => (cid ? porId.get(e.candidatos.find((c) => c.id === cid)?.padron_id ?? '')?.apellidos_nombres ?? '' : '')
  return (
    <Seccion
      titulo={tipo === 'tacha' ? 'Tachas' : 'Impugnaciones al acta'}
      accion={puede && <button className="btn-sec" type="button" onClick={() => setNuevo(true)}>Registrar {tipo === 'tacha' ? 'tacha' : 'impugnación'}</button>}
    >
      <p className="nota">
        {tipo === 'tacha'
          ? `Se presentan por escrito y con sustento ante la Junta Electoral hasta el ${fechaCorta(p.cronograma.tachas_hasta)}. Siempre se anota quién la presenta (nombre, puesto y área), y esos datos salen en la resolución. La Junta resuelve en 24 horas. Si la tacha es fundada, el candidato sale de la lista.`
          : `Se presentan por escrito ante la Junta hasta el ${fechaCorta(p.cronograma.impugnacion_hasta)}. La Junta resuelve en 3 días hábiles.`}
      </p>
      {!lista.length ? (
        <p className="nota">No hay {tipo === 'tacha' ? 'tachas' : 'impugnaciones'}.</p>
      ) : (
        <ul className="lista">
          {lista.map((r) => (
            <li key={r.id}>
              <div>
                <b>{r.presentado_por}{tipo === 'tacha' ? ` contra ${nombre(r.candidato_id)}` : ''}</b>
                <small>Presentada el {fechaCorta(r.presentado_el)} · {r.motivo}</small>
              </div>
              {r.decision ? (
                <span className={`chip ${r.decision === 'aceptada' ? 'chip-mal' : 'chip-ok'}`}>{r.decision === 'aceptada' ? 'Fundada' : 'Infundada'}</span>
              ) : (
                puede && <button className="btn-sec" type="button" onClick={() => setResolver(r)}>Resolver</button>
              )}
            </li>
          ))}
        </ul>
      )}
      {nuevo && <NuevoReclamo e={e} tipo={tipo} porId={porId} onCerrar={() => setNuevo(false)} onGuardar={(d) => void hacer(() => guardarReclamo(p.id, { ...d, tipo }), 'Registrado.').then((x) => x && setNuevo(false))} ocupado={ocupado} />}
      {resolver && <Resolver onCerrar={() => setResolver(null)} ocupado={ocupado} onGuardar={(dec, arg) => void hacer(() => resolverReclamo(resolver.id, dec, arg), 'Resuelto.').then((x) => x && setResolver(null))} />}
    </Seccion>
  )
}

function NuevoReclamo({ e, tipo, porId, onCerrar, onGuardar, ocupado }: { e: Expediente; tipo: 'tacha' | 'impugnacion'; porId: Map<string, FilaPadron>; onCerrar: () => void; onGuardar: (d: Record<string, string>) => void; ocupado: boolean }) {
  const [d, setD] = useState<Record<string, string>>({ presentado_el: hoyLima() })
  const campo = (k: string, t: string, area = false) => (
    <label className="field">
      <span>{t}</span>
      {area ? <textarea rows={3} value={d[k] ?? ''} onChange={(x) => setD({ ...d, [k]: x.target.value })} /> : <input value={d[k] ?? ''} onChange={(x) => setD({ ...d, [k]: x.target.value })} />}
    </label>
  )
  return (
    <Ventana titulo={tipo === 'tacha' ? 'Registrar tacha' : 'Registrar impugnación'} onCerrar={onCerrar}>
      <div className="form">
        {campo('presentado_por', 'Apellidos y nombres de quien la presenta (obligatorio)')}
        <div className="fila2">{campo('puesto', 'Puesto (obligatorio)')}{campo('unidad', 'Órgano / unidad orgánica (obligatorio)')}</div>
        {tipo === 'tacha' && (
          <label className="field">
            <span>Candidatura tachada</span>
            <select value={d.candidato_id ?? ''} onChange={(x) => setD({ ...d, candidato_id: x.target.value })}>
              <option value="">Elige…</option>
              {e.candidatos.filter((c) => c.estado === 'inscrito').map((c) => <option key={c.id} value={c.id}>{porId.get(c.padron_id)?.apellidos_nombres}</option>)}
            </select>
          </label>
        )}
        {campo('motivo', 'Motivo', true)}
        {tipo === 'impugnacion' && campo('sustento', 'Sustento', true)}
        {campo('documentos', 'Documentos anexados')}
        <label className="field">
          <span>Fecha de presentación</span>
          <input type="date" value={d.presentado_el} onChange={(x) => setD({ ...d, presentado_el: x.target.value })} />
        </label>
        <div className="acciones">
          <button className="btn" type="button" disabled={ocupado || !d.presentado_por?.trim() || !d.puesto?.trim() || !d.unidad?.trim() || !d.motivo?.trim() || (tipo === 'tacha' && !d.candidato_id)} onClick={() => onGuardar(d)}>Guardar</button>
          <button className="btn-link" type="button" onClick={onCerrar}>Cancelar</button>
        </div>
      </div>
    </Ventana>
  )
}

function Resolver({ onCerrar, onGuardar, ocupado }: { onCerrar: () => void; onGuardar: (d: 'aceptada' | 'rechazada', a: string) => void; ocupado: boolean }) {
  const [dec, setDec] = useState<'aceptada' | 'rechazada' | null>(null)
  const [arg, setArg] = useState('')
  return (
    <Ventana titulo="Decisión de la Junta Electoral" onCerrar={onCerrar} angosta>
      <div className="form">
        <label className="check"><input type="radio" checked={dec === 'aceptada'} onChange={() => setDec('aceptada')} /><span>Fundada</span></label>
        <label className="check"><input type="radio" checked={dec === 'rechazada'} onChange={() => setDec('rechazada')} /><span>Infundada</span></label>
        <label className="field">
          <span>Argumentos de la decisión</span>
          <textarea rows={4} value={arg} onChange={(x) => setArg(x.target.value)} />
        </label>
        <div className="acciones">
          <button className="btn" type="button" disabled={!dec || arg.trim().length < 3 || ocupado} onClick={() => onGuardar(dec!, arg)}>Guardar</button>
          <button className="btn-link" type="button" onClick={onCerrar}>Cancelar</button>
        </div>
      </div>
    </Ventana>
  )
}

// ───────── Paso 5: aptos y personeros ─────────
function Paso5({ e, hacer, ocupado }: Ctx) {
  const p = e.proceso
  const porId = useMemo(() => new Map(e.padron.map((x) => [x.id, x])), [e.padron])
  const [nuevo, setNuevo] = useState({ padron: '', candidato: '' })
  const aptos = e.candidatos.filter((c) => c.estado === 'inscrito' && c.requisitos)
  const tomados = new Set([...e.candidatos.filter((c) => c.estado !== 'retirado').map((c) => c.padron_id), ...Object.values(e.junta), ...e.personeros.map((x) => x.padron_id)])
  const puede = (p.paso === 5 || p.paso === 6) && p.votacion !== 'terminada'
  return (
    <>
      <Seccion titulo="Candidatos aptos">
        <p className="nota">Publica la lista de aptos el {fechaCorta(p.cronograma.publicacion_aptos)}. Puedes subir o cambiar las fotos hasta que empiece la votación. Descarga también la cédula (boleta) para la votación presencial o para mostrarla.</p>
        <ListaCandidatos e={e} porId={porId} hacer={hacer} ocupado={ocupado} modo="aptos" />
      </Seccion>
      {hayPersoneros(p) && <Seccion titulo="Personeros (opcional)">
        <p className="nota">Cada candidato puede designar un personero hasta el {fechaCorta(p.cronograma.personeros_hasta)}. Debe ser trabajador del padrón y no ser candidato ni de la Junta.</p>
        {e.personeros.length > 0 && (
          <ul className="lista">
            {e.personeros.map((x) => (
              <li key={x.padron_id}>
                <div>
                  <b>{porId.get(x.padron_id)?.apellidos_nombres}</b>
                  <small>Personero de {porId.get(e.candidatos.find((c) => c.id === x.candidato_id)?.padron_id ?? '')?.apellidos_nombres ?? '—'} · {fechaCorta(x.designado_el)}</small>
                </div>
                {puede && <BotonEliminar compacto etiqueta="personero" verbo="quitar" onEliminar={() => hacer(() => personero(p.id, x.padron_id, null, true))} />}
              </li>
            ))}
          </ul>
        )}
        {puede && (
          <div className="form fila2 csst-inscribir">
            <label className="field">
              <span>Personero</span>
              <select value={nuevo.padron} onChange={(x) => setNuevo({ ...nuevo, padron: x.target.value })}>
                <option value="">Elige…</option>
                {e.padron.filter((x) => !x.excluido && !tomados.has(x.id)).map((x) => <option key={x.id} value={x.id}>{x.apellidos_nombres}</option>)}
              </select>
            </label>
            <label className="field">
              <span>Del candidato</span>
              <select value={nuevo.candidato} onChange={(x) => setNuevo({ ...nuevo, candidato: x.target.value })}>
                <option value="">Elige…</option>
                {aptos.map((c) => <option key={c.id} value={c.id}>{porId.get(c.padron_id)?.apellidos_nombres}</option>)}
              </select>
            </label>
            <button className="btn-sec" type="button" disabled={!nuevo.padron || !nuevo.candidato || ocupado} onClick={() => void hacer(() => personero(p.id, nuevo.padron, nuevo.candidato, false), 'Personero designado.').then((x) => x && setNuevo({ padron: '', candidato: '' }))}>Designar</button>
          </div>
        )}
      </Seccion>}
    </>
  )
}

// ───────── Paso 6: votación ─────────
function Paso6({ e, hacer, ocupado, recargar }: Ctx) {
  const p = e.proceso
  const porId = useMemo(() => new Map(e.padron.map((x) => [x.id, x])), [e.padron])
  const habil = e.padron.filter((x) => !x.excluido)
  const votaron = habil.filter((x) => x.voto).length
  const [verConteo, setVerConteo] = useState(false)
  const [copiado, setCopiado] = useState(false)
  const aptos = e.candidatos.filter((c) => c.estado === 'inscrito' && c.requisitos)
  // Mientras la votación está abierta, se actualiza sola cada 20 segundos.
  useEffect(() => {
    if (p.votacion !== 'abierta') return
    const t = setInterval(() => void recargar().catch(() => {}), 20_000)
    return () => clearInterval(t)
  }, [p.votacion, recargar])

  if (p.modalidad === 'presencial') return <Presencial e={e} hacer={hacer} ocupado={ocupado} porId={porId} />
  const enlace = p.enlace_token ? direccionVoto(p.enlace_token) : null
  return (
    <Seccion titulo="Votación en la app">
      {p.votacion === 'cerrada' && (
        <>
          {enlace && (
            <div className="csst-enlace">
              <span>Enlace de votación para compartir (hasta que abras la votación, quien entre verá el día y la hora en que se abrirá):</span>
              <code>{enlace}</code>
              <button className="btn-sec" type="button" onClick={() => void navigator.clipboard.writeText(enlace).then(() => setCopiado(true))}>
                <Copy size={16} aria-hidden="true" /> {copiado ? 'Copiado' : 'Copiar'}
              </button>
            </div>
          )}
          <p className="nota">
            El día de la elección ({fechaCorta(p.cronograma.eleccion)}) abre la votación. Cada trabajador del padrón verá la cédula en el inicio de su cuenta
            {p.voto_enlace ? ' o podrá votar desde el enlace con su número de documento' : ''}. Cada uno vota una sola vez; puede marcar hasta {p.max_marcas} candidato(s) o votar nulo. Nadie, ni el administrador, puede ver por quién votó cada persona.
          </p>
          <div className="acciones">
            <button className="btn" type="button" disabled={ocupado || !aptos.length} onClick={() => void hacer(() => votacion(p.id, 'abrir'), 'Votación abierta.')}>Abrir la votación</button>
          </div>
        </>
      )}
      {p.votacion !== 'cerrada' && (
        <>
          <div className="csst-participacion">
            <div>
              <b>{votaron}</b> de {habil.length} ya votaron ({habil.length ? Math.round((100 * votaron) / habil.length) : 0} %)
            </div>
            <div className="csst-barra" aria-hidden="true"><span style={{ width: `${habil.length ? (100 * votaron) / habil.length : 0}%` }} /></div>
            <small>{p.votacion === 'abierta' ? `Abierta desde ${new Date(p.votacion_abierta_en!).toLocaleString('es-PE', { timeZone: 'America/Lima' })}. Se actualiza sola.` : 'Votación cerrada.'}</small>
          </div>
          {enlace && p.votacion === 'abierta' && (
            <div className="csst-enlace">
              <span>Enlace de votación (sin cuenta, con el número de documento):</span>
              <code>{enlace}</code>
              <button className="btn-sec" type="button" onClick={() => void navigator.clipboard.writeText(enlace).then(() => setCopiado(true))}>
                <Copy size={16} aria-hidden="true" /> {copiado ? 'Copiado' : 'Copiar'}
              </button>
            </div>
          )}
          <button className="btn-link csst-conteo-boton" type="button" onClick={() => setVerConteo(!verConteo)}>
            {verConteo ? <EyeOff size={14} aria-hidden="true" /> : <Eye size={14} aria-hidden="true" />} {verConteo ? 'Ocultar cómo van los votos' : 'Ver cómo van los votos'}
          </button>
          {verConteo && <Conteo e={e} porId={porId} />}
          {p.votacion === 'abierta' && (
            <div className="acciones">
              <button className="btn" type="button" disabled={ocupado} onClick={() => confirm('¿Cerrar la votación? Ya nadie más podrá votar.') && void hacer(() => votacion(p.id, 'cerrar'), 'Votación cerrada. Pasa al siguiente paso para proclamar a los elegidos.')}>Cerrar la votación</button>
            </div>
          )}
        </>
      )}
    </Seccion>
  )
}

function Conteo({ e, porId }: { e: Expediente; porId: Map<string, FilaPadron> }) {
  const filas = [
    ...e.candidatos.filter((c) => c.estado === 'inscrito' && c.requisitos).map((c) => ({ id: c.id, nombre: porId.get(c.padron_id)?.apellidos_nombres ?? '', votos: e.conteo[c.id] ?? 0 })),
    { id: 'nulo', nombre: 'Voto nulo', votos: e.conteo.nulo ?? 0 },
  ].sort((a, b) => b.votos - a.votos)
  const max = Math.max(1, ...filas.map((f) => f.votos))
  return (
    <ul className="csst-conteo" aria-label="Votos por candidato">
      {filas.map((f) => (
        <li key={f.id}>
          <span>{f.nombre}</span>
          <span className="csst-barra"><span style={{ width: `${(100 * f.votos) / max}%` }} /></span>
          <b>{f.votos}</b>
        </li>
      ))}
    </ul>
  )
}

function Presencial({ e, hacer, ocupado, porId }: { e: Expediente; hacer: Ctx['hacer']; ocupado: boolean; porId: Map<string, FilaPadron> }) {
  const p = e.proceso
  const habil = e.padron.filter((x) => !x.excluido)
  const aptos = e.candidatos.filter((c) => c.estado === 'inscrito' && c.requisitos)
  const [votaron, setVotaron] = useState<Set<string>>(new Set(habil.filter((x) => x.voto).map((x) => x.id)))
  const [votos, setVotos] = useState<Record<string, string>>(Object.fromEntries([...aptos.map((c) => [c.id, String(e.conteo[c.id] ?? '')]), ['nulo', String(e.conteo.nulo ?? '')]]))
  const [buscar, setBuscar] = useState('')
  if (p.votacion === 'terminada') return (
    <Seccion titulo="Votación presencial">
      <p><b>{habil.filter((x) => x.voto).length}</b> de {habil.length} votaron. Resultados registrados.</p>
      <Conteo e={e} porId={porId} />
    </Seccion>
  )
  return (
    <Seccion titulo="Votación presencial: resultados del acta">
      <p className="nota">Al terminar la votación y el conteo con la Junta, marca quiénes firmaron el padrón (votaron) y anota los votos de cada candidato según el conteo de las cédulas.</p>
      <div className="form">
        <div className="csst-votos">
          {aptos.map((c) => (
            <label key={c.id} className="field">
              <span>{porId.get(c.padron_id)?.apellidos_nombres}</span>
              <input type="number" min={0} value={votos[c.id] ?? ''} onChange={(x) => setVotos({ ...votos, [c.id]: x.target.value })} />
            </label>
          ))}
          <label className="field">
            <span>Votos nulos</span>
            <input type="number" min={0} value={votos.nulo ?? ''} onChange={(x) => setVotos({ ...votos, nulo: x.target.value })} />
          </label>
        </div>
        <fieldset>
          <legend>Quiénes votaron ({votaron.size} de {habil.length})</legend>
          <div className="acciones">
            <input type="search" placeholder="Buscar" value={buscar} onChange={(x) => setBuscar(x.target.value)} aria-label="Buscar trabajador" />
            <button className="btn-link" type="button" onClick={() => setVotaron(new Set(habil.map((x) => x.id)))}>Marcar a todos</button>
            <button className="btn-link" type="button" onClick={() => setVotaron(new Set())}>Quitar a todos</button>
          </div>
          <div className="csst-votaron">
            {habil.filter((x) => !buscar.trim() || x.apellidos_nombres.toLowerCase().includes(buscar.trim().toLowerCase())).map((x) => (
              <label key={x.id} className="check">
                <input type="checkbox" checked={votaron.has(x.id)} onChange={(ev) => { const s = new Set(votaron); if (ev.target.checked) s.add(x.id); else s.delete(x.id); setVotaron(s) }} />
                <span>{x.apellidos_nombres}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="acciones">
          <button className="btn" type="button" disabled={ocupado || !votaron.size} onClick={() => void hacer(() => resultadosPresenciales(p.id, [...votaron], Object.fromEntries(Object.entries(votos).map(([k, v]) => [k, Number(v) || 0]))), 'Resultados guardados.')}>Guardar resultados y cerrar la votación</button>
        </div>
      </div>
    </Seccion>
  )
}

// ───────── Paso 7: resultados ─────────
function Paso7({ e, hacer, ocupado }: Ctx) {
  const p = e.proceso
  const porId = useMemo(() => new Map(e.padron.map((x) => [x.id, x])), [e.padron])
  const [empate, setEmpate] = useState<{ votos: number; candidatos: Elegido[] } | null>(null)
  const [orden, setOrden] = useState<Elegido[] | null>(null)
  const r = p.resultados
  async function proclamarYa(desempate: string[] | null) {
    let respuesta: Awaited<ReturnType<typeof proclamar>> | null = null
    const ok = await hacer(async () => { respuesta = await proclamar(p.id, desempate) })
    const res = respuesta as Awaited<ReturnType<typeof proclamar>> | null
    if (ok && res?.empate) {
      setEmpate({ votos: res.votos ?? 0, candidatos: res.candidatos ?? [] })
      setOrden(null)
    } else if (ok) setEmpate(null)
  }
  function sortear() {
    if (!empate) return
    const a = [...empate.candidatos]
    const azar = new Uint32Array(a.length)
    crypto.getRandomValues(azar)
    for (let i = a.length - 1; i > 0; i--) { const j = azar[i] % (i + 1); [a[i], a[j]] = [a[j], a[i]] }
    setOrden(a)
  }
  return (
    <>
      <Seccion titulo="Resultados y proclamación">
        <Conteo e={e} porId={porId} />
        {!r && !empate && (
          <div className="acciones">
            <button className="btn" type="button" disabled={ocupado} onClick={() => void proclamarYa(null)}>Proclamar a los elegidos</button>
          </div>
        )}
        {empate && (
          <div className="csst-empate">
            <p className="alert">Hay empate con {empate.votos} votos en el último lugar a elegir. La norma indica resolverlo por sorteo.</p>
            <p className="nota">Haz el sorteo delante de la Junta. CRC elige un orden al azar entre los empatados; el primero gana el lugar.</p>
            <button className="btn-sec" type="button" onClick={sortear}><Shuffle size={16} aria-hidden="true" /> Sortear</button>
            {orden && (
              <>
                <ol>{orden.map((c) => <li key={c.id}>{c.nombre}</li>)}</ol>
                <button className="btn" type="button" disabled={ocupado} onClick={() => void proclamarYa(orden.map((c) => c.id))}>Proclamar con este orden</button>
              </>
            )}
          </div>
        )}
        {r && (
          <>
            <h3>{p.organo === 'comite' ? 'Titulares' : 'Supervisor'}</h3>
            <ol className="csst-elegidos">{r.titulares.map((x) => <li key={x.id}>{x.nombre} · {x.votos} votos</li>)}</ol>
            {p.suplentes > 0 && (
              <>
                <h3>Suplentes</h3>
                <ol className="csst-elegidos">{r.suplentes.map((x) => <li key={x.id}>{x.nombre} · {x.votos} votos</li>)}</ol>
              </>
            )}
            {(r.titulares.length < p.titulares || r.suplentes.length < p.suplentes) && <p className="alert">No se cubrieron todos los cargos con candidatos que recibieron votos. Los que faltan pueden completarse según la norma (por ejemplo, con un nuevo proceso o designación del empleador).</p>}
            <p className="nota">Votaron {r.votantes} de {r.padron} · Nulos: {r.nulos} · Marcaciones: {r.marcaciones}. Si cambias algo, puedes volver a proclamar.</p>
            <button className="btn-link" type="button" disabled={ocupado} onClick={() => void proclamarYa(r.desempate)}>Volver a proclamar</button>
          </>
        )}
      </Seccion>
      <Reclamos e={e} tipo="impugnacion" hacer={hacer} ocupado={ocupado} porId={porId} />
    </>
  )
}

// ───────── Paso 8: instalación ─────────
const vacio: Miembro = { nombre: '', documento: '', puesto: '' }
function Paso8({ e, hacer, ocupado }: Ctx) {
  const p = e.proceso
  const comite = p.organo === 'comite'
  const [d, setD] = useState<Instalacion>(p.instalacion ?? {
    fecha: p.cronograma.instalacion ?? '', hora_inicio: '', hora_fin: '', modalidad: 'presencial', titular_empresa: { ...vacio },
    empleador_titulares: Array.from({ length: comite ? p.titulares : 0 }, () => ({ ...vacio })),
    empleador_suplentes: Array.from({ length: comite ? p.suplentes : 0 }, () => ({ ...vacio })),
    presidente: '', secretario: '', observador: '', proxima_reunion: '', acta_numero: '1',
  })
  const miembros = (k: 'empleador_titulares' | 'empleador_suplentes', titulo: string): ReactNode => (
    <fieldset>
      <legend>{titulo}</legend>
      {d[k].map((m, i) => (
        <div key={i} className="fila3">
          {(['nombre', 'documento', 'puesto'] as const).map((c) => (
            <label key={c} className="field">
              <span>{c === 'nombre' ? 'Apellidos y nombres' : c === 'documento' ? 'Documento' : 'Puesto'}</span>
              <input value={m[c]} onChange={(x) => setD({ ...d, [k]: d[k].map((y, j) => (j === i ? { ...y, [c]: x.target.value } : y)) })} />
            </label>
          ))}
        </div>
      ))}
    </fieldset>
  )
  const elegidos = [...(p.resultados?.titulares ?? []), ...(p.resultados?.suplentes ?? [])].map((x) => x.nombre)
  const empleador = [...d.empleador_titulares, ...d.empleador_suplentes].map((x) => x.nombre).filter(Boolean)
  return (
    <Seccion titulo={comite ? 'Instalación del comité' : 'Inicio de funciones del supervisor'}>
      <p className="nota">Debe hacerse dentro de los días hábiles que indica el engranaje desde la elección. {comite && 'El empleador designa a sus representantes (titulares y suplentes), en igual número que los de los trabajadores. En la reunión se eligen presidente y secretario; si no hay acuerdo, se repite a los 10 días y luego se sortea.'}</p>
      <div className="form">
        <div className="fila3">
          <label className="field"><span>Fecha</span><input type="date" value={d.fecha} onChange={(x) => setD({ ...d, fecha: x.target.value })} /></label>
          <label className="field"><span>Hora de inicio</span><input type="time" value={d.hora_inicio} onChange={(x) => setD({ ...d, hora_inicio: x.target.value })} /></label>
          <label className="field"><span>Hora de fin</span><input type="time" value={d.hora_fin} onChange={(x) => setD({ ...d, hora_fin: x.target.value })} /></label>
        </div>
        {comite ? (
          <>
            <div className="fila2">
              <label className="field"><span>Acta N°</span><input value={d.acta_numero} onChange={(x) => setD({ ...d, acta_numero: x.target.value })} /></label>
              <label className="field"><span>Modalidad de la reunión</span>
                <select value={d.modalidad} onChange={(x) => setD({ ...d, modalidad: x.target.value })}><option value="presencial">Presencial</option><option value="virtual">Virtual</option></select>
              </label>
            </div>
            {miembros('empleador_titulares', 'Representantes titulares del empleador')}
            {d.empleador_suplentes.length > 0 && miembros('empleador_suplentes', 'Representantes suplentes del empleador')}
            <div className="fila2">
              <label className="field"><span>Presidente elegido</span>
                <select value={d.presidente} onChange={(x) => setD({ ...d, presidente: x.target.value })}><option value="">—</option>{[...empleador, ...elegidos].map((n) => <option key={n} value={n}>{n}</option>)}</select>
              </label>
              <label className="field"><span>Secretario elegido</span>
                <select value={d.secretario} onChange={(x) => setD({ ...d, secretario: x.target.value })}><option value="">—</option>{[...empleador, ...elegidos].map((n) => <option key={n} value={n}>{n}</option>)}</select>
              </label>
            </div>
            {p.hay_sindicato && <label className="field"><span>Observador del sindicato</span><input value={d.observador} onChange={(x) => setD({ ...d, observador: x.target.value })} /></label>}
            <label className="field"><span>Próxima reunión ordinaria</span><input type="date" value={d.proxima_reunion} onChange={(x) => setD({ ...d, proxima_reunion: x.target.value })} /></label>
          </>
        ) : (
          <label className="field"><span>Representante del empleador que firma</span><input value={d.titular_empresa.nombre} onChange={(x) => setD({ ...d, titular_empresa: { ...d.titular_empresa, nombre: x.target.value } })} /></label>
        )}
        <div className="acciones">
          <button className="btn" type="button" disabled={ocupado || !d.fecha || p.paso !== 8} onClick={() => void hacer(() => guardarInstalacion(p.id, d), 'Instalación guardada. Descarga el acta abajo.')}>Guardar</button>
        </div>
      </div>
    </Seccion>
  )
}
