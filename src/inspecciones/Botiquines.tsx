import { ClipboardCheck, Copy, FileSpreadsheet, FileText, History, PenLine, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { type KeyboardEvent, type ReactNode, useCallback, useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Aviso, Seccion } from '../empresas/campos'
import { InsigniaListo } from '../InsigniaListo'
import { plural } from '../plural'
import { ir } from '../ruta'
import { NO_APLICA, estadoVence, venceValido } from '../formatos/motor'
import { hoyLocal } from './ayudas'
import { type CopiaLocal, type FormatoLocal, bajarCopia } from './campo'
import { inspeccionesCompletas } from './datos'
import { gruposDe, llenarExcel, partes, valoresDe } from './excel'
import { vistaDeExcel } from './excelVista'
import { PanelFirma } from './Firma'
import { datosHoja, excelDeFormato, guardarExcel, logoPng } from './hoja'
import { descargarBlob, pdfDeHojas } from './pdfHojas'
import { VistaExcel } from './VistaExcel'
import './botiquines.css'
import {
  type InspeccionBq, type Insumo, type Movimiento, copiarLista, guardarInsumo, inspeccionesBq, leerHistorial, leerInsumos, periodosDelAnio,
  quitarInsumo, textoMovimiento, ultimasPorBotiquin, vencimientos,
} from './botiquin'
import { periodoDe } from './periodos'

/**
 * Inspección de botiquines (pedido del dueño, 03/12/2026), en «Salud». Pestañas como extintores:
 *  · Realizar inspección: año y período (según la frecuencia del formato), % de botiquines inspeccionados, medicamentos vencidos y por
 *    vencer (2 meses) según la última inspección de cada botiquín, y el buscador con la ficha de cada botiquín (lista editable e historial).
 *  · Ver catastro: medicamentos × botiquines con la cantidad necesaria.
 *  · Generar registro: un Excel por botiquín inspeccionado y un solo PDF con una página por botiquín.
 */
type Vista = 'inspeccion' | 'catastro' | 'registro'
const PESTANAS: { v: Vista; texto: string; icono: ReactNode }[] = [
  { v: 'inspeccion', texto: 'Realizar inspección', icono: <ClipboardCheck size={16} aria-hidden="true" /> },
  { v: 'catastro', texto: 'Ver catastro', icono: <Search size={16} aria-hidden="true" /> },
  { v: 'registro', texto: 'Generar registro', icono: <FileSpreadsheet size={16} aria-hidden="true" /> },
]
const fechaCorta = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}`
const sinTildes = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()

type Props = { empresaId: string; cuenta: string; online: boolean; copia: CopiaLocal; formato: FormatoLocal }

export function Botiquines({ empresaId, cuenta, online, copia, formato }: Props) {
  const hoy = hoyLocal()
  const frecuencia = formato.plantilla.frecuencia
  const plantillaId = formato.plantilla.id
  const [vista, setVista] = useState<Vista>('inspeccion')
  const [todas, setTodas] = useState<InspeccionBq[] | null>(null)
  const [insumos, setInsumos] = useState<Insumo[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const botiquines = useMemo(
    () => copia.activos.filter((a) => a.tipo_id === formato.plantilla.tipo_activo_id).sort((a, b) => a.numero - b.numero),
    [copia.activos, formato.plantilla.tipo_activo_id],
  )
  const nombreUbic = (id: string | null) => (id ? (copia.ubicaciones.find((u) => u.id === id)?.nombre ?? '') : '')
  const nombreArea = (id: string | null) => (id ? (copia.unidades.find((u) => u.id === id)?.nombre ?? '') : '')

  const cargar = useCallback(async () => {
    if (!online) {
      setInsumos(copia.insumos ?? [])
      setTodas([])
      return
    }
    try {
      const [i, x] = await Promise.all([inspeccionesBq(plantillaId), leerInsumos(empresaId)])
      setTodas(i)
      setInsumos(x)
      setError(null)
    } catch (e) {
      setError((e as Error).message)
    }
  }, [online, plantillaId, empresaId, copia.insumos])
  useEffect(() => {
    void cargar()
  }, [cargar])
  // Tras cambiar una lista, la copia del equipo se actualiza para que la próxima inspección traiga la lista nueva (también sin señal).
  const alCambiar = () => {
    void cargar()
    void bajarCopia(cuenta, empresaId).catch(() => {})
  }

  // Solo los botiquines vigentes (los dados de baja no cuentan en las tarjetas).
  const ultimas = useMemo(() => {
    const vigentes = new Set(botiquines.map((b) => b.id))
    return new Map([...ultimasPorBotiquin(todas ?? [])].filter(([id]) => vigentes.has(id)))
  }, [todas, botiquines])
  // Año y período: por defecto, el de la última inspección (si no hay, el de hoy).
  const ultimaFecha = todas?.[0]?.fecha ?? hoy
  const [anio, setAnio] = useState<number | null>(null)
  const [periodo, setPeriodo] = useState<string | null>(null)
  const anioElegido = anio ?? Number(ultimaFecha.slice(0, 4))
  const periodos = useMemo(() => periodosDelAnio(anioElegido, frecuencia), [anioElegido, frecuencia])
  const porDefecto = periodoDe(ultimaFecha, frecuencia === 'sin_frecuencia' ? 'mensual' : frecuencia)?.clave
  const elegido = periodos.find((p) => p.clave === periodo) ?? periodos.find((p) => p.clave === porDefecto) ?? periodos[0]
  const delPeriodo = useMemo(
    () => (todas ?? []).filter((i) => elegido && i.fecha >= elegido.desde && i.fecha <= elegido.hasta),
    [todas, elegido],
  )
  const inspeccionados = new Set(delPeriodo.map((i) => i.activo_id))
  const hechos = botiquines.filter((b) => inspeccionados.has(b.id)).length
  const pct = botiquines.length ? Math.round((100 * hechos) / botiquines.length) : 0
  const { vencidos, porVencer } = useMemo(() => vencimientos(ultimas, hoy), [ultimas, hoy])
  const [verLista, setVerLista] = useState<'vencidos' | 'por_vencer' | null>(null)
  const codigoDe = (id: string) => botiquines.find((b) => b.id === id)?.codigo ?? '—'
  const actual = periodoDe(hoy, frecuencia === 'sin_frecuencia' ? 'mensual' : frecuencia)
  const alDia = (id: string) => (todas ?? []).some((i) => i.activo_id === id && actual && i.fecha >= actual.desde && i.fecha <= actual.hasta)

  function teclas(e: KeyboardEvent<HTMLDivElement>) {
    const i = PESTANAS.findIndex((p) => p.v === vista)
    const j = e.key === 'ArrowRight' ? (i + 1) % PESTANAS.length : e.key === 'ArrowLeft' ? (i + PESTANAS.length - 1) % PESTANAS.length : -1
    if (j < 0) return
    e.preventDefault()
    setVista(PESTANAS[j].v)
    requestAnimationFrame(() => document.getElementById(`bq-pest-${PESTANAS[j].v}`)?.focus())
  }

  return (
    <>
      <div className="pestanas no-imprimir" role="tablist" aria-label="Secciones de la inspección de botiquines" onKeyDown={teclas}>
        {PESTANAS.map((p) => (
          <button key={p.v} id={`bq-pest-${p.v}`} type="button" role="tab" aria-selected={vista === p.v} aria-controls="bq-pest-panel"
            tabIndex={vista === p.v ? 0 : -1} onClick={() => setVista(p.v)}>
            {p.icono} {p.texto}
          </button>
        ))}
      </div>
      <div className="pestana-panel" id="bq-pest-panel" role="tabpanel" aria-labelledby={`bq-pest-${vista}`}>
        <Aviso>{error}</Aviso>
        {!online && <p className="aviso-suave">Sin señal: puedes inspeccionar con la lista guardada en el equipo; los indicadores y la ficha se ven con señal.</p>}
        {vista === 'inspeccion' && (
          <>
            <div className="fila3">
              <label className="field">
                <span>Año</span>
                <select value={anioElegido} onChange={(e) => (setAnio(Number(e.target.value)), setPeriodo(null))}>
                  {Array.from({ length: 6 }, (_, k) => Number(hoy.slice(0, 4)) - k).map((a) => <option key={a} value={a}>{a}</option>)}
                </select>
              </label>
              <label className="field">
                <span>Período</span>
                <select value={elegido?.clave ?? ''} onChange={(e) => setPeriodo(e.target.value)}>
                  {periodos.map((p) => <option key={p.clave} value={p.clave}>{p.etiqueta}</option>)}
                </select>
              </label>
            </div>
            <div className="tarjetas-ext">
              <div className="tarjeta-ext">
                <small>Cumplimiento del período</small>
                <b>{todas ? `${pct} %` : '…'}</b>
                <span>{hechos} de {plural(botiquines.length, 'botiquín inspeccionado', 'botiquines inspeccionados')}</span>
              </div>
              <button type="button" className={`tarjeta-ext ${vencidos.length ? 'mal' : ''}`} aria-pressed={verLista === 'vencidos'} onClick={() => setVerLista((x) => (x === 'vencidos' ? null : 'vencidos'))}>
                <small>Medicamentos vencidos</small>
                <b>{todas ? vencidos.length : '…'}</b>
                <span>según la última inspección de cada botiquín</span>
              </button>
              <button type="button" className={`tarjeta-ext ${porVencer.length ? 'aviso' : ''}`} aria-pressed={verLista === 'por_vencer'} onClick={() => setVerLista((x) => (x === 'por_vencer' ? null : 'por_vencer'))}>
                <small>Por vencer (2 meses)</small>
                <b>{todas ? porVencer.length : '…'}</b>
                <span>según la última inspección de cada botiquín</span>
              </button>
            </div>
            {verLista && (
              <Seccion titulo={verLista === 'vencidos' ? `Vencidos (${vencidos.length})` : `Por vencer (${porVencer.length})`}>
                {!(verLista === 'vencidos' ? vencidos : porVencer).length ? <p className="aviso-ok">No hay medicamentos {verLista === 'vencidos' ? 'vencidos' : 'por vencer'}.</p> : (
                  <ul className="lista">
                    {(verLista === 'vencidos' ? vencidos : porVencer).map((x, k) => (
                      <li key={k}><div><b>{x.nombre}</b><small>Botiquín {codigoDe(x.activo_id)} · vence {x.vence}</small></div></li>
                    ))}
                  </ul>
                )}
              </Seccion>
            )}
            <Buscador botiquines={botiquines} insumos={insumos} ultimas={ultimas} online={online} hoy={hoy} alDia={alDia} nombreUbic={nombreUbic} nombreArea={nombreArea}
              plantillaId={plantillaId} onCambio={alCambiar} />
          </>
        )}
        {vista === 'catastro' && <Catastro botiquines={botiquines} insumos={insumos} nombreUbic={nombreUbic} />}
        {vista === 'registro' && (
          <GenerarRegistro formato={formato} copia={copia} cuenta={cuenta} hoy={hoy} periodos={periodos} elegido={elegido?.clave ?? ''} anio={anioElegido}
            onAnio={(a) => (setAnio(a), setPeriodo(null))} botiquines={botiquines} />
        )}
      </div>
    </>
  )
}

// ───── Buscador y ficha del botiquín ─────
type ActivoBq = CopiaLocal['activos'][number]
function Buscador({ botiquines, insumos, ultimas, online, hoy, alDia, nombreUbic, nombreArea, plantillaId, onCambio }: {
  botiquines: ActivoBq[]; insumos: Insumo[] | null; ultimas: Map<string, InspeccionBq>; online: boolean; hoy: string; alDia: (id: string) => boolean
  nombreUbic: (id: string | null) => string; nombreArea: (id: string | null) => string; plantillaId: string; onCambio: () => void
}) {
  const [texto, setTexto] = useState('')
  const [elegido, setElegido] = useState<string | null>(null)
  const filtrados = botiquines.filter((b) => !texto.trim() || sinTildes(`${b.codigo} ${nombreUbic(b.ubicacion_id)} ${nombreArea(b.unidad_id)}`).includes(sinTildes(texto)))
  const b = botiquines.find((x) => x.id === elegido)
  return (
    <Seccion titulo="Buscar botiquín">
      {!botiquines.length ? (
        <p className="nota">Todavía no hay botiquines. Créalos en «Activos y listas» con el tipo «Botiquín»: el código es su número de orden (sale como «Botiquín N°» en el registro) y elige su ubicación.</p>
      ) : (
        <>
          <label className="field">
            <span>Número o ubicación</span>
            <input type="search" value={texto} placeholder="Ej.: 3 o Almacén" onChange={(e) => setTexto(e.target.value)} />
          </label>
          <ul className="lista">
            {filtrados.map((x) => {
              const u = ultimas.get(x.id)
              return (
                <li key={x.id}>
                  <button type="button" className="bq-boton-fila" aria-pressed={elegido === x.id} onClick={() => setElegido((y) => (y === x.id ? null : x.id))}>
                    <b>Botiquín N° {x.codigo}</b>
                    <small>
                      {nombreUbic(x.ubicacion_id) || 'Sin ubicación'} · {alDia(x.id) ? 'al día' : 'pendiente en el período actual'}
                      {u ? ` · última inspección ${fechaCorta(u.fecha)}` : ' · sin inspecciones'}
                    </small>
                  </button>
                </li>
              )
            })}
          </ul>
          {b && (
            <Ficha key={b.id} b={b} insumos={(insumos ?? []).filter((x) => x.activo_id === b.id).sort((p, q) => p.orden - q.orden)} otros={botiquines.filter((x) => x.id !== b.id)}
              ultima={ultimas.get(b.id) ?? null} online={online} hoy={hoy} alDia={alDia(b.id)} ubicacion={nombreUbic(b.ubicacion_id)} area={nombreArea(b.unidad_id)}
              plantillaId={plantillaId} onCambio={onCambio} />
          )}
        </>
      )}
    </Seccion>
  )
}

function Ficha({ b, insumos, otros, ultima, online, hoy, alDia, ubicacion, area, plantillaId, onCambio }: {
  b: ActivoBq; insumos: Insumo[]; otros: ActivoBq[]; ultima: InspeccionBq | null; online: boolean; hoy: string; alDia: boolean; ubicacion: string; area: string
  plantillaId: string; onCambio: () => void
}) {
  const [editando, setEditando] = useState<string | 'nuevo' | null>(null)
  const [form, setForm] = useState({ nombre: '', cantidad: '', vence: '' })
  const [origen, setOrigen] = useState('')
  const [historial, setHistorial] = useState<Movimiento[] | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [ok, setOk] = useState<string | null>(null)

  async function hacer(f: () => Promise<unknown>, listo: string) {
    setOcupado(true); setError(null); setOk(null)
    try {
      await f()
      setOk(listo)
      setEditando(null)
      onCambio()
      if (historial) setHistorial(await leerHistorial(b.id))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setOcupado(false)
    }
  }
  const abrir = (x: Insumo | null) => {
    setEditando(x ? x.id : 'nuevo')
    setForm(x ? { nombre: x.nombre, cantidad: String(x.cantidad), vence: x.vence } : { nombre: '', cantidad: '', vence: '' })
  }
  function guardar() {
    if (!venceValido(form.vence)) return setError('Escribe el vencimiento como MM/AAAA, DD/MM/AAAA o «No aplica».')
    void hacer(() => guardarInsumo(b.id, editando === 'nuevo' ? null : editando, form), editando === 'nuevo' ? 'Medicamento agregado.' : 'Medicamento actualizado.')
  }
  function quitar(x: Insumo) {
    if (!window.confirm(`¿Quitar «${x.nombre}» del botiquín ${b.codigo}?`)) return
    if (!window.confirm(`Confirma otra vez: «${x.nombre}» ya no aparecerá en las próximas inspecciones de este botiquín.`)) return
    void hacer(() => quitarInsumo(x.id), 'Medicamento quitado (queda en el historial).')
  }
  const formulario = (
    <div className="bq-form">
      <label className="field"><span>Medicamento o insumo</span>
        <input type="text" maxLength={120} value={form.nombre} onChange={(e) => setForm((f) => ({ ...f, nombre: e.target.value }))} /></label>
      <label className="field"><span>Cantidad necesaria</span>
        <input type="number" inputMode="numeric" min={0} step={1} value={form.cantidad} onChange={(e) => setForm((f) => ({ ...f, cantidad: e.target.value }))} /></label>
      <label className="field"><span>Vencimiento</span>
        <input type="text" placeholder="MM/AAAA, DD/MM/AAAA o No aplica" value={form.vence} onChange={(e) => setForm((f) => ({ ...f, vence: e.target.value }))} /></label>
      <div className="acciones">
        <button className="btn-link" type="button" onClick={() => setForm((f) => ({ ...f, vence: NO_APLICA }))}>No vence</button>
        <button className="btn" type="button" disabled={ocupado} onClick={guardar}>{ocupado ? 'Guardando…' : 'Guardar'}</button>
        <button className="btn-sec" type="button" onClick={() => setEditando(null)}>Cancelar</button>
      </div>
    </div>
  )
  return (
    <div className="bq-ficha">
      <div className="fila-entre">
        <div>
          <h3>Botiquín N° {b.codigo}</h3>
          <p className="nota">
            {ubicacion || 'Sin ubicación'}{area ? ` · ${area}` : ''} · {alDia ? <span className="chip chip-ok">Al día</span> : <span className="chip chip-aviso">Pendiente en el período actual</span>}
            {ultima ? ` · última inspección ${fechaCorta(ultima.fecha)} (${ultima.resultado ?? 'Realizado'})` : ' · sin inspecciones'}
          </p>
        </div>
        <button className="btn" type="button" disabled={!insumos.length} title={insumos.length ? '' : 'Primero agrega sus medicamentos'}
          onClick={() => ir(`/inspecciones/nueva/${plantillaId}/-/${b.id}`)}>
          <ClipboardCheck size={18} aria-hidden="true" /> Inspeccionar
        </button>
      </div>
      <Aviso>{error}</Aviso>
      <Aviso tipo="ok">{ok}</Aviso>
      <h4>Medicamentos e insumos ({insumos.length})</h4>
      {!insumos.length ? <p className="nota">Este botiquín todavía no tiene medicamentos. Agrégalos uno por uno o copia la lista de otro botiquín.</p> : (
        <div className="bq-tabla-caja">
          <table className="tabla">
            <thead><tr><th>#</th><th>Medicamento o insumo</th><th>Necesaria</th><th>Vencimiento</th>{online && <th aria-label="Acciones" />}</tr></thead>
            <tbody>
              {insumos.map((x, k) => {
                const e = estadoVence(x.vence, hoy)
                return editando === x.id ? (
                  <tr key={x.id}><td colSpan={online ? 5 : 4}>{formulario}</td></tr>
                ) : (
                  <tr key={x.id}>
                    <td>{k + 1}</td>
                    <td>{x.nombre}</td>
                    <td>{x.cantidad}</td>
                    <td>{x.vence}{e === 'vencido' && <span className="bq-chip bq-chip-mal"> Vencido</span>}{e === 'por_vencer' && <span className="bq-chip bq-chip-aviso"> Por vencer</span>}</td>
                    {online && (
                      <td className="bq-acciones-celda">
                        <button className="btn-link" type="button" aria-label={`Cambiar ${x.nombre}`} onClick={() => abrir(x)}><Pencil size={16} aria-hidden="true" /></button>
                        <button className="btn-link" type="button" aria-label={`Quitar ${x.nombre}`} disabled={ocupado} onClick={() => quitar(x)}><Trash2 size={16} aria-hidden="true" /></button>
                      </td>
                    )}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      {online && (
        <>
          {editando === 'nuevo' ? formulario : (
            <div className="acciones">
              <button className="btn-sec" type="button" onClick={() => abrir(null)}><Plus size={16} aria-hidden="true" /> Agregar medicamento</button>
              <button className="btn-sec" type="button" onClick={() => void (historial ? setHistorial(null) : leerHistorial(b.id).then(setHistorial, (e) => setError((e as Error).message)))}>
                <History size={16} aria-hidden="true" /> {historial ? 'Ocultar historial' : 'Ver historial'}
              </button>
            </div>
          )}
          {otros.length > 0 && (
            <div className="fila3">
              <label className="field">
                <span>Copiar la lista de otro botiquín</span>
                <select value={origen} onChange={(e) => setOrigen(e.target.value)}>
                  <option value="">Elige el botiquín…</option>
                  {otros.map((o) => <option key={o.id} value={o.id}>Botiquín N° {o.codigo}</option>)}
                </select>
              </label>
              <div className="acciones">
                <button className="btn-sec" type="button" disabled={!origen || ocupado}
                  onClick={() => void hacer(async () => { const n = await copiarLista(b.id, origen); setOrigen(''); if (!n) throw new Error('Ese botiquín no tiene medicamentos nuevos para copiar.') }, 'Lista copiada: se agregaron los medicamentos que faltaban.')}>
                  <Copy size={16} aria-hidden="true" /> Copiar lista
                </button>
              </div>
            </div>
          )}
          {historial && (
            <Seccion titulo="Historial de la lista">
              {!historial.length ? <p className="nota">Sin cambios todavía.</p> : (
                <ul className="lista">
                  {historial.map((m) => (
                    <li key={m.id}><div><b>{textoMovimiento(m)}</b><small>{new Date(m.en).toLocaleString('es-PE')}</small></div></li>
                  ))}
                </ul>
              )}
            </Seccion>
          )}
        </>
      )}
    </div>
  )
}

// ───── Catastro: medicamentos × botiquines ─────
function Catastro({ botiquines, insumos, nombreUbic }: { botiquines: ActivoBq[]; insumos: Insumo[] | null; nombreUbic: (id: string | null) => string }) {
  if (!insumos) return <p className="nota">Cargando…</p>
  if (!botiquines.length) return <p className="nota">Todavía no hay botiquines. Créalos en «Activos y listas» con el tipo «Botiquín».</p>
  // Una fila por medicamento (sin repetir por mayúsculas o tildes), en el orden en que aparecen.
  const nombres: { clave: string; nombre: string }[] = []
  // Solo los medicamentos de los botiquines que se muestran (los dados de baja no cuentan).
  const vigentes = new Set(botiquines.map((b) => b.id))
  for (const x of insumos.filter((i) => vigentes.has(i.activo_id)).sort((a, b) => a.orden - b.orden)) {
    const clave = sinTildes(x.nombre)
    if (!nombres.some((n) => n.clave === clave)) nombres.push({ clave, nombre: x.nombre })
  }
  const cantidad = (activo: string, clave: string) => insumos.find((x) => x.activo_id === activo && sinTildes(x.nombre) === clave)?.cantidad
  return (
    <Seccion titulo="Catastro de botiquines">
      <p className="nota">Cantidad necesaria de cada medicamento o insumo en cada botiquín. «—» = ese botiquín no lo lleva.</p>
      <div className="bq-tabla-caja">
        <table className="tabla bq-catastro">
          <thead>
            <tr>
              <th>Medicamento o insumo</th>
              {botiquines.map((b) => <th key={b.id} title={nombreUbic(b.ubicacion_id)}>N° {b.codigo}</th>)}
            </tr>
          </thead>
          <tbody>
            {!nombres.length && <tr><td colSpan={botiquines.length + 1}>Los botiquines todavía no tienen medicamentos.</td></tr>}
            {nombres.map((n) => (
              <tr key={n.clave}>
                <th scope="row">{n.nombre}</th>
                {botiquines.map((b) => <td key={b.id}>{cantidad(b.id, n.clave) ?? '—'}</td>)}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr><th>Ubicación</th>{botiquines.map((b) => <td key={b.id}>{nombreUbic(b.ubicacion_id) || '—'}</td>)}</tr>
          </tfoot>
        </table>
      </div>
    </Seccion>
  )
}

// ───── Generar registro ─────
function GenerarRegistro({ formato, copia, cuenta, hoy, periodos, elegido, anio, onAnio, botiquines }: {
  formato: FormatoLocal; copia: CopiaLocal; cuenta: string; hoy: string; periodos: ReturnType<typeof periodosDelAnio>; elegido: string; anio: number
  onAnio: (a: number) => void; botiquines: ActivoBq[]
}) {
  const yo = copia.personas.find((p) => p.persona_id === cuenta)
  const [periodo, setPeriodo] = useState(elegido)
  const [registro, setRegistro] = useState({ nombre: yo?.apellidos_nombres ?? '', cargo: yo?.puesto ?? '', fecha: hoy })
  const [tipoFirma, setTipoFirma] = useState<'electronica' | 'fisica'>('electronica')
  const [firma, setFirma] = useState<Uint8Array | null>(null)
  const [firmando, setFirmando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [armandoDe, setArmandoDe] = useState<'excel' | 'pdf' | null>(null)
  const [listoDe, setListoDe] = useState<'excel' | 'pdf' | null>(null)
  const [vistas, setVistas] = useState<{ vistas: ReturnType<typeof vistaDeExcel>[]; nombre: string } | null>(null)
  const p = periodos.find((x) => x.clave === periodo) ?? periodos.find((x) => x.clave === elegido) ?? periodos[0]
  const faltaVersion = [
    ...(formato.version.codigo_formato ? [] : ['el código']),
    ...(formato.version.version_formato ? [] : ['la versión']),
    ...(formato.version.fecha_aprobacion ? [] : ['la fecha de aprobación']),
  ]

  useEffect(() => {
    if (!listoDe) return
    const t = setTimeout(() => setListoDe(null), 4000)
    return () => clearTimeout(t)
  }, [listoDe])

  // PDF: cuando las hojas ya están dibujadas, se arma un solo archivo con una página por botiquín.
  useEffect(() => {
    if (!vistas) return
    let vivo = true
    const t = setTimeout(() => {
      const hojas = [...document.querySelectorAll<HTMLElement>('.bq-hojas-pdf > .hoja-excel, .bq-hojas-pdf .hoja-excel')]
      pdfDeHojas(hojas)
        .then((blob) => (descargarBlob(blob, `${vistas.nombre}.pdf`), vivo && setListoDe('pdf')))
        .catch((e) => vivo && setError(`No se pudo armar el PDF: ${(e as Error).message}`))
        .finally(() => vivo && (setVistas(null), setArmandoDe(null)))
    }, 600)
    return () => {
      vivo = false
      clearTimeout(t)
    }
  }, [vistas])

  // Al escribir un nombre de la empresa, el cargo se completa con su puesto (se puede cambiar).
  function cambiarNombre(nombre: string) {
    const q = copia.personas.find((x) => sinTildes(x.apellidos_nombres) === sinTildes(nombre))
    setRegistro((r) => ({ ...r, nombre, cargo: q?.puesto ?? r.cargo }))
  }

  async function generar(como: 'excel' | 'pdf') {
    setError(null); setAviso(null); setListoDe(null)
    if (!p) return
    if (registro.nombre.trim().length < 3 || !registro.cargo.trim()) return setError('Escribe el nombre y apellido y el cargo del responsable: el pie del formato los pide.')
    if (tipoFirma === 'electronica' && !firma) return setError('Firma el registro, o elige «Firma física».')
    setArmandoDe(como)
    try {
      const archivo = await excelDeFormato(formato.plantilla.id)
      if (!archivo) throw new Error('Este formato no tiene un Excel de la organización. Súbelo en el formato.')
      // La última inspección de cada botiquín en el período, en el orden de los botiquines.
      const ultimas = ultimasPorBotiquin(await inspeccionesBq(formato.plantilla.id, p.desde, p.hasta))
      const orden = botiquines.filter((b) => ultimas.has(b.id))
      if (!orden.length) throw new Error(`No hay botiquines inspeccionados en ${p.etiqueta}.`)
      const completas = new Map((await inspeccionesCompletas(orden.map((b) => ultimas.get(b.id)!.id))).map((i) => [i.id, i]))
      const personas = new Map(copia.personas.map((x) => [x.persona_id, x.apellidos_nombres]))
      const nombre = (id: string | null) => (id ? (personas.get(id) ?? 'Persona de la empresa') : '')
      const logo = await logoPng(copia, formato.version.logo).catch(() => null)
      const archivos: { bytes: Uint8Array; nombre: string }[] = []
      for (const b of orden) {
        const i = completas.get(ultimas.get(b.id)!.id)
        if (!i?.plantillas_versiones) continue
        const d = datosHoja(i, { nombreFormato: formato.plantilla.nombre, version: i.plantillas_versiones, copia, nombre, lugares: { sede: i.sedes?.nombre, area: i.unidades?.nombre, ubicacion: i.ubicaciones?.nombre } })
        const base = valoresDe(d)
        const valor = (m: string) => {
          if (m === 'firma.registro.nombre') return registro.nombre.trim()
          if (m === 'firma.registro.cargo') return registro.cargo.trim()
          if (m === 'firma.registro.fecha') return registro.fecha ? fechaCorta(registro.fecha) : ''
          if (m === 'firma.registro.imagen') return ''
          return base(m)
        }
        const imagenes = new Map<string, Uint8Array>()
        if (logo) imagenes.set('logo', logo)
        if (tipoFirma === 'electronica' && firma) imagenes.set('firma.registro.imagen', firma)
        archivos.push({ bytes: await llenarExcel(archivo, valor, imagenes.size ? imagenes : undefined, gruposDe(d)), nombre: `Botiquín ${b.codigo} - ${p.etiqueta}` })
      }
      if (como === 'excel') {
        // Un archivo por botiquín (con una pausa corta para que el navegador los guarde todos).
        for (const [k, a] of archivos.entries()) {
          if (k) await new Promise((r) => setTimeout(r, 700))
          guardarExcel(a.bytes, a.nombre)
        }
        setListoDe('excel')
        setArmandoDe(null)
      } else {
        const lista = await Promise.all(archivos.map(async (a) => vistaDeExcel(await partes(a.bytes), a.nombre)))
        setVistas({ vistas: lista, nombre: `Inspección de botiquines - ${p.etiqueta}` })
      }
      const faltan = botiquines.length - orden.length
      setAviso(`Registro de ${plural(orden.length, 'botiquín', 'botiquines')}${faltan ? `; ${plural(faltan, 'botiquín no tiene', 'botiquines no tienen')} inspección en ${p.etiqueta}` : ''}.${como === 'excel' && archivos.length > 1 ? ' Se descarga un Excel por botiquín.' : ''}`)
    } catch (e) {
      setError(`No se pudo armar el registro: ${(e as Error).message}`)
      setArmandoDe(null)
    }
  }

  return (
    <Seccion titulo="Generar registro">
      <div className="fila3">
        <label className="field">
          <span>Año</span>
          <select value={anio} onChange={(e) => onAnio(Number(e.target.value))}>
            {Array.from({ length: 6 }, (_, k) => Number(hoy.slice(0, 4)) - k).map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Período</span>
          <select value={p?.clave ?? ''} onChange={(e) => setPeriodo(e.target.value)}>
            {periodos.map((x) => <option key={x.clave} value={x.clave}>{x.etiqueta}</option>)}
          </select>
        </label>
      </div>
      <div className="fila3">
        <label className="field">
          <span>Responsable de la inspección y custodia del registro *</span>
          <input type="text" list="bq-personas" maxLength={200} value={registro.nombre} onChange={(e) => cambiarNombre(e.target.value)} />
          <datalist id="bq-personas">
            {copia.personas.map((x) => <option key={x.persona_id} value={x.apellidos_nombres} />)}
          </datalist>
        </label>
        <label className="field">
          <span>Cargo *</span>
          <input type="text" maxLength={120} value={registro.cargo} onChange={(e) => setRegistro((r) => ({ ...r, cargo: e.target.value }))} />
        </label>
        <label className="field campo-fecha">
          <span>Fecha del registro</span>
          <input type="date" value={registro.fecha} onChange={(e) => setRegistro((r) => ({ ...r, fecha: e.target.value }))} />
        </label>
      </div>
      <fieldset className="opciones-firma">
        <legend>Firma del registro</legend>
        <label className={tipoFirma === 'electronica' ? 'marcada' : ''}>
          <input type="radio" name="bq-tipo-firma" checked={tipoFirma === 'electronica'} onChange={() => setTipoFirma('electronica')} />
          <span><b>Firma electrónica avanzada</b><small>Firmas aquí en pantalla y tu firma sale en el registro.</small></span>
        </label>
        <label className={tipoFirma === 'fisica' ? 'marcada' : ''}>
          <input type="radio" name="bq-tipo-firma" checked={tipoFirma === 'fisica'} onChange={() => (setTipoFirma('fisica'), setFirmando(false))} />
          <span><b>Firma física</b><small>El espacio de la firma sale en blanco para firmar a mano en el papel.</small></span>
        </label>
      </fieldset>
      {tipoFirma === 'fisica' ? null : firmando ? (
        <PanelFirma onListo={(png) => void png.arrayBuffer().then((x) => (setFirma(new Uint8Array(x)), setFirmando(false)))} onCancelar={() => setFirmando(false)} />
      ) : (
        <div className="acciones">
          <button className="btn-sec" type="button" onClick={() => setFirmando(true)}>
            <PenLine size={16} aria-hidden="true" /> {firma ? 'Firmar de nuevo' : 'Firmar *'}
          </button>
          {firma && <span className="chip chip-ok">Firma lista (no se guarda: hay que firmar cada vez)</span>}
        </div>
      )}
      <Aviso>{error}</Aviso>
      {aviso && <p className="aviso-suave">{aviso}</p>}
      {faltaVersion.length > 0 && (
        <p className="aviso-suave">Aún no se ha creado {faltaVersion.join(', ')} de este registro: saldrá en blanco. Complétalo en Formatos.</p>
      )}
      <div className="acciones">
        <button className="btn" type="button" disabled={armandoDe !== null} onClick={() => void generar('excel')}>
          {armandoDe === 'excel' || listoDe === 'excel' ? <InsigniaListo armando={armandoDe === 'excel'} listo={listoDe === 'excel'} /> : <FileSpreadsheet size={18} aria-hidden="true" />}{' '}
          {armandoDe === 'excel' ? 'Armando…' : listoDe === 'excel' ? '¡Listo!' : 'Generar en Excel'}
        </button>
        <button className="btn" type="button" disabled={armandoDe !== null} onClick={() => void generar('pdf')}>
          {armandoDe === 'pdf' || listoDe === 'pdf' ? <InsigniaListo armando={armandoDe === 'pdf'} listo={listoDe === 'pdf'} /> : <FileText size={18} aria-hidden="true" />}{' '}
          {armandoDe === 'pdf' ? 'Armando…' : listoDe === 'pdf' ? '¡Listo!' : 'Generar en PDF'}
        </button>
      </div>
      {vistas && createPortal(
        <div className="bq-hojas-pdf" aria-hidden="true">
          {vistas.vistas.map((v, k) => <VistaExcel key={k} vista={v.vista} medias={v.medias} />)}
        </div>,
        document.body,
      )}
    </Seccion>
  )
}
