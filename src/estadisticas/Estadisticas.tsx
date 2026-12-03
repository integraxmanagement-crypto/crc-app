import { BarChart3, Download, FileSpreadsheet, LineChart, NotebookPen, Settings, Target, UserCog } from 'lucide-react'
import { type KeyboardEvent, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { db } from '../empresas/datos'
import { Aviso } from '../empresas/campos'
import { Ventana } from '../inspecciones/Ventana'
import type { Perfil } from '../sesion'
import {
  CAMPOS, COLUMNAS, CONFIG_INICIAL, type Columna, type Config, type DatosMes, ESTANDARES, type Estandar, type Indices, MESES,
  entero, filasDelAnio, fmt, indices, objetivoEmpresa, objetivoPorcentaje, partes, sumar,
} from './calculo'
import {
  type Acceso, type FilaMes, type Gestor, type Objetivo, type Trimestre, darEdicion, guardarConfig, guardarMes, guardarObjetivo,
  guardarTrimestre, leerAcceso, leerConfig, leerGestores, leerMeses, leerObjetivos, leerTrimestres,
} from './datos'
import { Barras, Lineas } from './Graficos'
import { HojasPdf } from './Hoja'
import { pdfDeHojas } from './pdf'
import './estadisticas.css'

/**
 * Estadísticas de SST (pedido del dueño, 03/12/2026), debajo del Programa anual. Basada en su Excel «ÍNDICES CORPORATIVOS»,
 * con las fórmulas corregidas. Pestañas: indicadores (IF, IG, IA acumulados con objetivo), accidentes e incidentes por mes,
 * registro mensual (1era parte) y análisis trimestral (2da parte). Engranaje (fórmula y columnas): solo el administrador general.
 * Objetivos y permisos para llenar: administrador general y administradores de sede. La base de datos decide todo eso.
 */
type Pestana = 'indicadores' | 'accidentes' | 'registro' | 'trimestral'
const PESTANAS: { v: Pestana; texto: string; icono: ReactNode }[] = [
  { v: 'indicadores', texto: 'Indicadores', icono: <LineChart size={16} aria-hidden="true" /> },
  { v: 'accidentes', texto: 'Accidentes e incidentes', icono: <BarChart3 size={16} aria-hidden="true" /> },
  { v: 'registro', texto: 'Registro mensual', icono: <FileSpreadsheet size={16} aria-hidden="true" /> },
  { v: 'trimestral', texto: 'Análisis trimestral', icono: <NotebookPen size={16} aria-hidden="true" /> },
]
const TODAS = ''
const hoyLima = () => {
  const [a, m] = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit' }).format(new Date()).split('-').map(Number)
  return { anio: a, mes: m }
}

export function Estadisticas({ perfil, online }: { perfil: Perfil; online: boolean }) {
  const empresaId = perfil.empresaId!
  const hoy = hoyLima()
  const [anio, setAnio] = useState(hoy.anio)
  const sedes = perfil.sedes
  const [sede, setSede] = useState<string>(sedes.length === 1 ? sedes[0].id : TODAS)
  const [pestana, setPestana] = useState<Pestana>('indicadores')
  const [acceso, setAcceso] = useState<Acceso | null>(null)
  const [config, setConfig] = useState<Config>(CONFIG_INICIAL)
  const [meses, setMeses] = useState<FilaMes[] | null>(null)
  const [trimestres, setTrimestres] = useState<Trimestre[]>([])
  const [objetivos, setObjetivos] = useState<Objetivo[]>([])
  const [empresa, setEmpresa] = useState({ razon: perfil.empresa ?? '', ruc: '' })
  const [error, setError] = useState<string | null>(null)
  const [ventana, setVentana] = useState<null | 'config' | 'objetivos' | 'permisos' | 'pdf' | { mes: number } | { trimestre: number }>(null)
  const [comparar, setComparar] = useState(false)

  const cargar = useCallback(async () => {
    try {
      const [a, c, m, t, o] = await Promise.all([leerAcceso(), leerConfig(empresaId), leerMeses(empresaId, [anio, anio - 1]), leerTrimestres(empresaId, anio), leerObjetivos(empresaId, anio)])
      setAcceso(a); setConfig(c); setMeses(m); setTrimestres(t); setObjetivos(o); setError(null)
    } catch (e) {
      setError((e as Error).message)
    }
  }, [empresaId, anio])
  useEffect(() => {
    if (online) void cargar()
  }, [online, cargar])
  useEffect(() => {
    if (!online) return
    void db().from('empresas').select('razon_social, ruc').eq('id', empresaId).maybeSingle().then(({ data }) => {
      if (data) setEmpresa({ razon: data.razon_social as string, ruc: data.ruc as string })
    })
  }, [online, empresaId])

  const idsSedes = useMemo(() => (sede === TODAS ? sedes.map((s) => s.id) : [sede]), [sede, sedes])
  /** Datos de un mes del alcance elegido (una sede o la suma de las sedes); null si ninguna lo llenó. */
  const delMes = useCallback((a: number, m: number, ids = idsSedes): DatosMes | null => {
    const filas = (meses ?? []).filter((f) => f.anio === a && f.mes === m && ids.includes(f.sede_id))
    return filas.length ? sumar(filas) : null
  }, [meses, idsSedes])
  const anioDe = useCallback((a: number, ids = idsSedes) => [...Array(12).keys()].map((i) => delMes(a, i + 1, ids)), [delMes, idsSedes])
  const filas = useMemo(() => filasDelAnio(anioDe(anio), config), [anioDe, anio, config])
  const filasAnt = useMemo(() => filasDelAnio(anioDe(anio - 1), config), [anioDe, anio, config])

  // Objetivo del alcance: el de la sede (escrito o % sobre su año anterior) o el de la empresa (escrito o calculado de las sedes).
  const objetivoDe = useCallback((s: string): Indices | null => {
    const o = objetivos.find((x) => x.sede_id === s)
    if (!o) return null
    if (o.modo === 'manual') return { if: o.if_obj, ig: o.ig_obj, ia: o.ia_obj }
    return objetivoPorcentaje(sumar(anioDe(anio - 1, [s])), config, o.porcentaje ?? 0)
  }, [objetivos, anioDe, anio, config])
  const objetivo = useMemo((): Indices | null => {
    if (sede !== TODAS) return objetivoDe(sede)
    const propio = objetivos.find((x) => x.sede_id === null)
    if (propio) return { if: propio.if_obj, ig: propio.ig_obj, ia: propio.ia_obj }
    const deSedes = sedes.map((s) => ({ obj: objetivoDe(s.id), horas: partes(sumar(anioDe(anio - 1, [s.id])), config).horas }))
      .filter((x): x is { obj: Indices; horas: number } => x.obj !== null)
    return deSedes.length ? objetivoEmpresa(deSedes) : null
  }, [sede, objetivos, objetivoDe, sedes, anioDe, anio, config])

  const puedeLlenar = sede !== TODAS && Boolean(acceso?.llenar.includes(sede))
  const administra = Boolean(acceso?.administrar.length)
  const nombreSede = sede === TODAS ? (sedes.length > 1 ? 'Todas las sedes' : (sedes[0]?.nombre ?? '')) : (sedes.find((s) => s.id === sede)?.nombre ?? '')
  const anios = [...Array(6).keys()].map((i) => hoy.anio - i)
  const mesesHabiles = anio < hoy.anio ? 12 : anio === hoy.anio ? hoy.mes : 0

  function teclas(e: KeyboardEvent<HTMLDivElement>) {
    const i = PESTANAS.findIndex((p) => p.v === pestana)
    const n = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : null
    if (n === null) return
    const p = PESTANAS[(n + PESTANAS.length) % PESTANAS.length]
    setPestana(p.v)
    document.getElementById(`est-pest-${p.v}`)?.focus()
  }

  if (!online) return <Marco><p className="nota">Estadísticas necesita señal.</p></Marco>
  if (acceso && !acceso.ve) return <Marco><p className="nota">No tienes acceso a Estadísticas.</p></Marco>

  return (
    <Marco
      acciones={
        <>
          {administra && (
            <>
              <button className="btn-sec" type="button" onClick={() => setVentana('objetivos')}><Target size={16} aria-hidden="true" /> Objetivos</button>
              <button className="btn-sec" type="button" onClick={() => setVentana('permisos')}><UserCog size={16} aria-hidden="true" /> Quién llena</button>
            </>
          )}
          <button className="btn-sec" type="button" onClick={() => setVentana('pdf')} disabled={!meses}><Download size={16} aria-hidden="true" /> PDF</button>
          {acceso?.general && (
            <button className="btn-sec est-engranaje" type="button" title="Configurar estadísticas" aria-label="Configurar estadísticas" onClick={() => setVentana('config')}>
              <Settings size={18} aria-hidden="true" />
            </button>
          )}
        </>
      }
    >
      <div className="est-filtros">
        <label>
          Año
          <select value={anio} onChange={(e) => setAnio(Number(e.target.value))}>
            {anios.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </label>
        <label>
          Sede
          <select value={sede} onChange={(e) => setSede(e.target.value)}>
            {sedes.length > 1 && <option value={TODAS}>{perfil.rolCodigo === 'admin_empresa' ? 'Toda la empresa' : 'Todas mis sedes'}</option>}
            {sedes.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
          </select>
        </label>
        <p className="est-formula">Fórmula: <b>{ESTANDARES[config.estandar].nombre}</b></p>
      </div>
      <Aviso>{error}</Aviso>
      {!meses ? (
        !error && <p className="nota">Cargando…</p>
      ) : (
        <>
          <div className="pestanas" role="tablist" aria-label="Secciones de Estadísticas" onKeyDown={teclas}>
            {PESTANAS.map((p) => (
              <button key={p.v} id={`est-pest-${p.v}`} type="button" role="tab" aria-selected={pestana === p.v} aria-controls="est-pest-panel"
                tabIndex={pestana === p.v ? 0 : -1} onClick={() => setPestana(p.v)}>
                {p.icono} {p.texto}
              </button>
            ))}
          </div>
          <div className="pestana-panel" id="est-pest-panel" role="tabpanel" aria-labelledby={`est-pest-${pestana}`}>
            {pestana === 'indicadores' && (
              <Indicadores filas={filas} filasAnt={filasAnt} anio={anio} objetivo={objetivo} comparar={comparar} setComparar={setComparar} />
            )}
            {pestana === 'accidentes' && <Accidentes filas={filas} anio={anio} />}
            {pestana === 'registro' && (
              <Registro filas={filas} mesesHabiles={mesesHabiles} puede={puedeLlenar} porSede={sede !== TODAS} onLlenar={(mes) => setVentana({ mes })} />
            )}
            {pestana === 'trimestral' && (
              <Trimestral sede={sede} trimestres={trimestres.filter((t) => t.sede_id === sede)} anio={anio} hoy={hoy} puede={puedeLlenar}
                onEditar={(trimestre) => setVentana({ trimestre })} />
            )}
          </div>
        </>
      )}

      {ventana === 'config' && <VentanaConfig config={config} onCerrar={() => setVentana(null)} onGuardado={() => (setVentana(null), void cargar())} />}
      {ventana === 'objetivos' && acceso && (
        <VentanaObjetivos anio={anio} general={acceso.general} sedes={sedes.filter((s) => acceso.administrar.includes(s.id))} objetivos={objetivos}
          onCerrar={() => setVentana(null)} onGuardado={() => void cargar()} />
      )}
      {ventana === 'permisos' && acceso && (
        <VentanaPermisos sedes={sedes.filter((s) => acceso.administrar.includes(s.id))} onCerrar={() => setVentana(null)} onCambio={() => void cargar()} />
      )}
      {ventana === 'pdf' && (
        <VentanaPdf mesesHabiles={mesesHabiles} enCurso={anio === hoy.anio} onCerrar={() => setVentana(null)}
          hojas={(hasta) => (
            <HojasPdf empresa={empresa.razon} ruc={empresa.ruc} sede={nombreSede} anio={anio} hasta={hasta} filas={filas} config={config}
              trimestres={trimestres.filter((t) => t.sede_id === sede)} esEmpresa={sede === TODAS} />
          )}
          nombre={(hasta) => `Estadisticas SST ${nombreSede} ${MESES[hasta - 1]} ${anio}`} />
      )}
      {ventana && typeof ventana === 'object' && 'mes' in ventana && (
        <VentanaMes config={config} titulo={`${MESES[ventana.mes - 1]} ${anio} · ${nombreSede}`} datos={delMes(anio, ventana.mes)} onCerrar={() => setVentana(null)}
          guardar={(d) => guardarMes(sede, anio, ventana.mes, d)} onGuardado={() => (setVentana(null), void cargar())} />
      )}
      {ventana && typeof ventana === 'object' && 'trimestre' in ventana && (
        <VentanaTrimestre titulo={`Trimestre ${ventana.trimestre} de ${anio} · ${nombreSede}`} actual={trimestres.find((t) => t.sede_id === sede && t.trimestre === ventana.trimestre)}
          onCerrar={() => setVentana(null)} guardar={(d) => guardarTrimestre(sede, anio, ventana.trimestre, d)} onGuardado={() => (setVentana(null), void cargar())} />
      )}
    </Marco>
  )
}

function Marco({ children, acciones }: { children: ReactNode; acciones?: ReactNode }) {
  return (
    <div className="detalle estadisticas">
      <header className="detalle-cab est-cab">
        <div>
          <h1><LineChart size={26} aria-hidden="true" /> Estadísticas</h1>
          <p>Registro de estadísticas de seguridad y salud en el trabajo: llenado mensual, análisis trimestral e indicadores.</p>
        </div>
        {acciones && <div className="est-acciones">{acciones}</div>}
      </header>
      {children}
    </div>
  )
}

// ───── Pestañas ─────
type FilaAnio = ReturnType<typeof filasDelAnio>[number]

function Indicadores({ filas, filasAnt, anio, objetivo, comparar, setComparar }: {
  filas: FilaAnio[]; filasAnt: FilaAnio[]; anio: number; objetivo: Indices | null; comparar: boolean; setComparar: (v: boolean) => void
}) {
  const hayAnt = filasAnt.some((f) => f.datos)
  const serie = (k: keyof Indices) => {
    const actual = { nombre: String(anio), clase: 'serie-1' as const, valores: filas.map((f) => (f.datos ? f.acum[k] : null)) }
    return comparar && hayAnt ? [actual, { nombre: String(anio - 1), clase: 'serie-2' as const, valores: filasAnt.map((f) => (f.datos ? f.acum[k] : null)) }] : [actual]
  }
  const ultima = [...filas].reverse().find((f) => f.datos)
  return (
    <>
      <div className="est-resumen">
        {(['if', 'ig', 'ia'] as const).map((k) => (
          <div key={k} className="est-tarjeta">
            <small>{{ if: 'Índice de frecuencia', ig: 'Índice de gravedad', ia: 'Índice de accidentabilidad' }[k]} acumulado</small>
            <b>{fmt(ultima?.acum[k] ?? null)}</b>
            <span>{objetivo?.[k] != null ? `Objetivo: ${fmt(objetivo[k])}` : 'Sin objetivo'}{ultima ? ` · hasta ${MESES[ultima.mes - 1].toLowerCase()}` : ''}</span>
          </div>
        ))}
      </div>
      <label className="est-check">
        <input type="checkbox" checked={comparar} disabled={!hayAnt} onChange={(e) => setComparar(e.target.checked)} />
        Comparar con {anio - 1}{hayAnt ? '' : ' (sin datos)'}
      </label>
      <div className="est-graficos">
        <Lineas titulo="Índice de frecuencia acumulado (IF)" series={serie('if')} objetivo={objetivo?.if} />
        <Lineas titulo="Índice de gravedad acumulado (IG)" series={serie('ig')} objetivo={objetivo?.ig} />
        <Lineas titulo="Índice de accidentabilidad acumulado (IA)" series={serie('ia')} objetivo={objetivo?.ia} />
      </div>
      <h2 className="est-subtitulo">Comparativo por mes</h2>
      <div className="est-tabla-caja">
        <table className="est-tabla">
          <thead>
            <tr><th rowSpan={2}>Mes</th><th colSpan={3}>Del mes</th><th colSpan={3}>Acumulado</th></tr>
            <tr><th>IF</th><th>IG</th><th>IA</th><th>IF</th><th>IG</th><th>IA</th></tr>
          </thead>
          <tbody>
            {filas.map((f) => (
              <tr key={f.mes} className={f.datos ? '' : 'est-sin'}>
                <th>{MESES[f.mes - 1]}</th>
                {f.datos ? (
                  <>
                    <td>{fmt(f.mesIdx.if)}</td><td>{fmt(f.mesIdx.ig)}</td><td>{fmt(f.mesIdx.ia)}</td>
                    <td>{fmt(f.acum.if)}</td><td>{fmt(f.acum.ig)}</td><td>{fmt(f.acum.ia)}</td>
                  </>
                ) : <td colSpan={6}>Sin datos</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}

function Accidentes({ filas, anio }: { filas: FilaAnio[]; anio: number }) {
  const v = (fn: (d: DatosMes) => number) => filas.map((f) => (f.datos ? fn(f.datos) : null))
  return (
    <div className="est-graficos">
      <Barras titulo={`Accidentes e incidentes por mes · ${anio}`} series={[
        { nombre: 'Accidentes', clase: 'serie-1', valores: v((d) => d.leves + d.incapacitantes + d.mortales) },
        { nombre: 'Incidentes', clase: 'serie-2', valores: v((d) => d.incidentes) },
        { nombre: 'Incidentes peligrosos', clase: 'serie-3', valores: v((d) => d.incidentes_peligrosos) },
      ]} />
      <Barras titulo={`Accidentes por tipo · ${anio}`} series={[
        { nombre: 'Leves', clase: 'serie-1', valores: v((d) => d.leves) },
        { nombre: 'Incapacitantes', clase: 'serie-2', valores: v((d) => d.incapacitantes) },
        { nombre: 'Mortales', clase: 'serie-3', valores: v((d) => d.mortales) },
      ]} />
    </div>
  )
}

function Registro({ filas, mesesHabiles, puede, porSede, onLlenar }: { filas: FilaAnio[]; mesesHabiles: number; puede: boolean; porSede: boolean; onLlenar: (mes: number) => void }) {
  return (
    <>
      <p className="nota">
        {porSede
          ? puede ? 'Llena cada mes con los datos de la sede. Los índices se calculan solos.' : 'Solo puedes ver los datos de esta sede.'
          : 'Suma de las sedes. Para llenar, elige una sede.'}
      </p>
      <div className="est-tabla-caja">
        <table className="est-tabla">
          <thead>
            <tr>
              <th>Mes</th><th>Horas propias</th><th>Horas terceros</th><th>Leves</th><th>Incap.</th><th>Mortales</th><th>Días perdidos</th>
              <th>IF</th><th>IG</th><th>IA</th><th>Incidentes</th><th>Inc. peligrosos</th>{puede && <th aria-label="Acción" />}
            </tr>
          </thead>
          <tbody>
            {filas.map((f) => {
              const d = f.datos
              return (
                <tr key={f.mes} className={d ? '' : 'est-sin'}>
                  <th>{MESES[f.mes - 1]}</th>
                  {d ? (
                    <>
                      <td>{entero(d.hht_propias)}</td><td>{entero(d.hht_terceros)}</td><td>{d.leves}</td><td>{d.incapacitantes}</td><td>{d.mortales}</td>
                      <td>{d.dias_perdidos + d.dias_anteriores}</td><td>{fmt(f.mesIdx.if)}</td><td>{fmt(f.mesIdx.ig)}</td><td>{fmt(f.mesIdx.ia)}</td>
                      <td>{d.incidentes}</td><td>{d.incidentes_peligrosos}</td>
                    </>
                  ) : (
                    <td colSpan={11}>{f.mes <= mesesHabiles ? 'Sin llenar' : 'Todavía no empieza'}</td>
                  )}
                  {puede && (
                    <td>
                      {f.mes <= mesesHabiles && (
                        <button className="btn-sec" type="button" onClick={() => onLlenar(f.mes)}>{d ? 'Editar' : 'Llenar'}</button>
                      )}
                    </td>
                  )}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </>
  )
}

function Trimestral({ sede, trimestres, anio, hoy, puede, onEditar }: {
  sede: string; trimestres: Trimestre[]; anio: number; hoy: { anio: number; mes: number }; puede: boolean; onEditar: (t: number) => void
}) {
  if (sede === TODAS) return <p className="nota">El análisis trimestral se llena por sede. Elige una sede.</p>
  return (
    <div className="est-trimestres">
      {[1, 2, 3, 4].map((n) => {
        const t = trimestres.find((x) => x.trimestre === n)
        const cerrado = anio < hoy.anio || (anio === hoy.anio && hoy.mes > n * 3)
        const lleno = Boolean(t && (t.resultados || t.conclusiones))
        return (
          <section key={n} className={`est-trim ${cerrado && !lleno ? 'est-trim-falta' : ''}`}>
            <header>
              <h3>Trimestre {n} <small>({MESES[n * 3 - 3]} a {MESES[n * 3 - 1].toLowerCase()})</small></h3>
              {cerrado && !lleno && <span className="est-pendiente">Pendiente</span>}
            </header>
            {t ? (
              <dl>
                <dt>Resultados frente a los objetivos</dt><dd>{t.resultados || '—'}</dd>
                <dt>Análisis de las causas</dt><dd>{t.causas || '—'}</dd>
                <dt>Conclusiones y recomendaciones</dt><dd>{t.conclusiones || '—'}</dd>
                <dt>Responsable</dt><dd>{[t.responsable, t.cargo].filter(Boolean).join(' · ') || '—'}</dd>
              </dl>
            ) : (
              <p className="nota">{cerrado ? 'Sin llenar.' : 'El trimestre todavía no termina; puedes adelantarlo.'}</p>
            )}
            {puede && (anio < hoy.anio || (anio === hoy.anio && hoy.mes > n * 3 - 3)) && (
              <button className="btn-sec" type="button" onClick={() => onEditar(n)}>{t ? 'Editar' : 'Llenar'}</button>
            )}
          </section>
        )
      })}
    </div>
  )
}

// ───── Ventanas ─────
function useGuardar(onGuardado: () => void) {
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const correr = async (f: () => Promise<unknown>) => {
    setGuardando(true); setError(null)
    try {
      await f()
      onGuardado()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setGuardando(false)
    }
  }
  return { guardando, error, correr }
}

const GRUPOS_MES: { titulo: string; campos: { k: keyof DatosMes; nombre: string; dec?: boolean }[] }[] = [
  { titulo: 'Horas hombre trabajadas', campos: [{ k: 'hht_propias', nombre: 'Propias', dec: true }, { k: 'hht_terceros', nombre: 'De terceros', dec: true }] },
  { titulo: 'Accidentes de trabajo', campos: [{ k: 'leves', nombre: 'Leves' }, { k: 'incapacitantes', nombre: 'Incapacitantes' }, { k: 'mortales', nombre: 'Mortales' }] },
  { titulo: 'Días perdidos', campos: [{ k: 'dias_perdidos', nombre: 'Del mes' }, { k: 'dias_anteriores', nombre: 'De accidentes de años anteriores' }] },
  { titulo: 'Enfermedades ocupacionales', campos: [{ k: 'enfermedades', nombre: 'Enfermos' }, { k: 'expuestos', nombre: 'Trabajadores expuestos' }, { k: 'cancer', nombre: 'Con cáncer profesional' }] },
  { titulo: 'Incidentes', campos: [{ k: 'incidentes', nombre: 'Incidentes' }, { k: 'incidentes_peligrosos', nombre: 'Incidentes peligrosos' }, { k: 'transito', nombre: 'Accidentes de tránsito' }] },
]

function VentanaMes({ config, titulo, datos, guardar, onCerrar, onGuardado }: {
  config: Config; titulo: string; datos: DatosMes | null; guardar: (d: DatosMes) => Promise<unknown>; onCerrar: () => void; onGuardado: () => void
}) {
  const [v, setV] = useState<Record<keyof DatosMes, string>>(() => Object.fromEntries(CAMPOS.map((c) => [c, datos ? String(datos[c]) : ''])) as Record<keyof DatosMes, string>)
  const { guardando, error, correr } = useGuardar(onGuardado)
  const numeros = Object.fromEntries(CAMPOS.map((c) => [c, Number(v[c].replace(',', '.')) || 0])) as DatosMes
  const vista = indices(numeros, config)
  return (
    <Ventana titulo={`Registro de ${titulo}`} onCerrar={onCerrar}>
      <form className="est-form" onSubmit={(e) => { e.preventDefault(); void correr(() => guardar(numeros)) }}>
        {GRUPOS_MES.map((g) => (
          <fieldset key={g.titulo}>
            <legend>{g.titulo}</legend>
            <div className="est-campos">
              {g.campos.map((c) => (
                <label key={c.k}>
                  {c.nombre}
                  <input type="number" inputMode={c.dec ? 'decimal' : 'numeric'} min={0} step={c.dec ? 0.01 : 1} value={v[c.k]} placeholder="0"
                    onChange={(e) => setV((x) => ({ ...x, [c.k]: e.target.value }))} />
                </label>
              ))}
            </div>
          </fieldset>
        ))}
        <p className="nota">Índices de este mes según {ESTANDARES[config.estandar].nombre}: IF {fmt(vista.if)} · IG {fmt(vista.ig)} · IA {fmt(vista.ia)}.</p>
        <Aviso>{error}</Aviso>
        <div className="doc-botones">
          <button className="btn" type="submit" disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar'}</button>
          <button className="btn-sec" type="button" onClick={onCerrar}>Cancelar</button>
        </div>
      </form>
    </Ventana>
  )
}

function VentanaTrimestre({ titulo, actual, guardar, onCerrar, onGuardado }: {
  titulo: string; actual?: Trimestre; guardar: (d: Omit<Trimestre, 'sede_id' | 'anio' | 'trimestre'>) => Promise<unknown>; onCerrar: () => void; onGuardado: () => void
}) {
  const [d, setD] = useState({
    resultados: actual?.resultados ?? '', causas: actual?.causas ?? '', conclusiones: actual?.conclusiones ?? '',
    responsable: actual?.responsable ?? '', cargo: actual?.cargo ?? '', fecha: actual?.fecha ?? '',
  })
  const { guardando, error, correr } = useGuardar(onGuardado)
  const campo = (k: keyof typeof d, nombre: string, largo = true) => (
    <label key={k}>
      {nombre}
      {largo
        ? <textarea rows={4} maxLength={4000} value={d[k]} onChange={(e) => setD((x) => ({ ...x, [k]: e.target.value }))} />
        : <input type={k === 'fecha' ? 'date' : 'text'} maxLength={200} value={d[k]} onChange={(e) => setD((x) => ({ ...x, [k]: e.target.value }))} />}
    </label>
  )
  return (
    <Ventana titulo={titulo} onCerrar={onCerrar}>
      <form className="est-form" onSubmit={(e) => { e.preventDefault(); void correr(() => guardar({ ...d, fecha: d.fecha || null })) }}>
        {campo('resultados', 'Describa los resultados obtenidos frente a los objetivos')}
        {campo('causas', 'Análisis de las causas')}
        {campo('conclusiones', 'Conclusiones y recomendaciones')}
        <div className="est-campos">
          {campo('responsable', 'Responsable', false)}
          {campo('cargo', 'Cargo', false)}
          {campo('fecha', 'Fecha', false)}
        </div>
        <Aviso>{error}</Aviso>
        <div className="doc-botones">
          <button className="btn" type="submit" disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar'}</button>
          <button className="btn-sec" type="button" onClick={onCerrar}>Cancelar</button>
        </div>
      </form>
    </Ventana>
  )
}

function VentanaConfig({ config, onCerrar, onGuardado }: { config: Config; onCerrar: () => void; onGuardado: () => void }) {
  const [estandar, setEstandar] = useState<Estandar>(config.estandar)
  const [columnas, setColumnas] = useState<Columna[]>(config.columnas)
  const { guardando, error, correr } = useGuardar(onGuardado)
  return (
    <Ventana titulo="Configurar estadísticas" onCerrar={onCerrar}>
      <form className="est-form" onSubmit={(e) => { e.preventDefault(); void correr(() => guardarConfig({ estandar, columnas })) }}>
        <fieldset>
          <legend>Fórmula predeterminada</legend>
          {(Object.keys(ESTANDARES) as Estandar[]).map((k) => (
            <label key={k} className="est-opcion">
              <input type="radio" name="estandar" checked={estandar === k} onChange={() => setEstandar(k)} />
              <span><b>{ESTANDARES[k].nombre}</b><small>{ESTANDARES[k].detalle}</small></span>
            </label>
          ))}
        </fieldset>
        <fieldset>
          <legend>Columnas que se consideran en los índices</legend>
          {COLUMNAS.map((c) => (
            <label key={c.clave} className="est-opcion">
              <input type="checkbox" checked={columnas.includes(c.clave)}
                onChange={(e) => setColumnas((x) => (e.target.checked ? [...x, c.clave] : x.filter((y) => y !== c.clave)))} />
              <span><b>{c.nombre}</b><small>{c.ayuda}</small></span>
            </label>
          ))}
          <p className="nota">Las horas propias y los días perdidos del mes siempre se consideran.</p>
        </fieldset>
        <Aviso>{error}</Aviso>
        <div className="doc-botones">
          <button className="btn" type="submit" disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar'}</button>
          <button className="btn-sec" type="button" onClick={onCerrar}>Cancelar</button>
        </div>
      </form>
    </Ventana>
  )
}

function VentanaObjetivos({ anio, general, sedes, objetivos, onCerrar, onGuardado }: {
  anio: number; general: boolean; sedes: { id: string; nombre: string }[]; objetivos: Objetivo[]; onCerrar: () => void; onGuardado: () => void
}) {
  const opciones = [...(general ? [{ id: '', nombre: 'Toda la empresa' }] : []), ...sedes]
  const [cual, setCual] = useState(opciones[0]?.id ?? '')
  return (
    <Ventana titulo={`Objetivos de ${anio}`} onCerrar={onCerrar}>
      <div className="est-form">
        <label>
          Para
          <select value={cual} onChange={(e) => setCual(e.target.value)}>
            {opciones.map((o) => <option key={o.id} value={o.id}>{o.nombre}</option>)}
          </select>
        </label>
        {/* Un formulario por elección: al cambiar de sede empieza con lo guardado de esa sede. */}
        <FormObjetivo key={cual} cual={cual} anio={anio} actual={objetivos.find((o) => (o.sede_id ?? '') === cual)} onCerrar={onCerrar} onGuardado={onGuardado} />
      </div>
    </Ventana>
  )
}

function FormObjetivo({ cual, anio, actual, onCerrar, onGuardado }: { cual: string; anio: number; actual?: Objetivo; onCerrar: () => void; onGuardado: () => void }) {
  const [modo, setModo] = useState<'manual' | 'porcentaje' | 'ninguno'>(actual?.modo ?? 'ninguno')
  const [v, setV] = useState({ if: actual?.if_obj?.toString() ?? '', ig: actual?.ig_obj?.toString() ?? '', ia: actual?.ia_obj?.toString() ?? '', porcentaje: actual?.porcentaje?.toString() ?? '' })
  const [ok, setOk] = useState<string | null>(null)
  const { guardando, error, correr } = useGuardar(() => (setOk('Objetivo guardado.'), onGuardado()))
  const esEmpresa = cual === ''
  return (
    <form className="est-form" onSubmit={(e) => { e.preventDefault(); setOk(null); void correr(() => guardarObjetivo(esEmpresa ? null : cual, anio, { modo, ...v })) }}>
      <fieldset>
        <legend>Forma del objetivo</legend>
        <label className="est-opcion"><input type="radio" name="modo" checked={modo === 'manual'} onChange={() => setModo('manual')} /> <span><b>Escribir el objetivo de cada índice</b></span></label>
        {!esEmpresa && (
          <label className="est-opcion"><input type="radio" name="modo" checked={modo === 'porcentaje'} onChange={() => setModo('porcentaje')} />
            <span><b>Mejorar un porcentaje sobre {anio - 1}</b><small>El objetivo es el índice anual de {anio - 1} de la sede menos ese porcentaje.</small></span></label>
        )}
        <label className="est-opcion"><input type="radio" name="modo" checked={modo === 'ninguno'} onChange={() => setModo('ninguno')} />
          <span><b>{esEmpresa ? 'Calcularlo de las sedes' : 'Sin objetivo'}</b>{esEmpresa && <small>Promedio de los objetivos de las sedes, según sus horas de {anio - 1}.</small>}</span></label>
      </fieldset>
      {modo === 'manual' && (
        <div className="est-campos">
          {(['if', 'ig', 'ia'] as const).map((k) => (
            <label key={k}>
              Objetivo {k.toUpperCase()}
              <input type="number" inputMode="decimal" min={0} step={0.01} value={v[k]} onChange={(e) => setV((x) => ({ ...x, [k]: e.target.value }))} />
            </label>
          ))}
        </div>
      )}
      {modo === 'porcentaje' && (
        <label>
          Porcentaje de mejora (%)
          <input type="number" inputMode="decimal" min={0} max={100} step={0.5} value={v.porcentaje} onChange={(e) => setV((x) => ({ ...x, porcentaje: e.target.value }))} />
        </label>
      )}
      <Aviso>{error}</Aviso>
      <Aviso tipo="ok">{ok}</Aviso>
      <div className="doc-botones">
        <button className="btn" type="submit" disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar'}</button>
        <button className="btn-sec" type="button" onClick={onCerrar}>Cerrar</button>
      </div>
    </form>
  )
}

function VentanaPermisos({ sedes, onCerrar, onCambio }: { sedes: { id: string; nombre: string }[]; onCerrar: () => void; onCambio: () => void }) {
  const [cual, setCual] = useState(sedes[0]?.id ?? '')
  const [gestores, setGestores] = useState<Gestor[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const leer = useCallback(() => {
    if (!cual) return
    setGestores(null)
    leerGestores(cual).then(setGestores, (e) => setError((e as Error).message))
  }, [cual])
  useEffect(leer, [leer])
  async function cambiar(g: Gestor, puede: boolean) {
    setError(null)
    try {
      await darEdicion(cual, g.persona_id, puede)
      setGestores((l) => l?.map((x) => (x.persona_id === g.persona_id ? { ...x, puede } : x)) ?? null)
      onCambio()
    } catch (e) {
      setError((e as Error).message)
    }
  }
  return (
    <Ventana titulo="Quién llena las estadísticas" onCerrar={onCerrar}>
      <div className="est-form">
        <p className="nota">Los administradores de la sede siempre pueden llenar. Marca a los gestores que también podrán hacerlo; los demás solo ven los indicadores.</p>
        <label>
          Sede
          <select value={cual} onChange={(e) => setCual(e.target.value)}>
            {sedes.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
          </select>
        </label>
        <Aviso>{error}</Aviso>
        {gestores === null ? <p className="nota">Cargando…</p> : !gestores.length ? <p className="nota">Esta sede no tiene gestores.</p> : (
          <ul className="est-gestores">
            {gestores.map((g) => (
              <li key={g.persona_id}>
                <label className="est-check">
                  <input type="checkbox" checked={g.puede} onChange={(e) => void cambiar(g, e.target.checked)} /> {g.nombre}
                </label>
              </li>
            ))}
          </ul>
        )}
        <div className="doc-botones"><button className="btn-sec" type="button" onClick={onCerrar}>Cerrar</button></div>
      </div>
    </Ventana>
  )
}

function VentanaPdf({ mesesHabiles, enCurso, hojas, nombre, onCerrar }: {
  mesesHabiles: number; enCurso: boolean; hojas: (hasta: number) => ReactNode; nombre: (hasta: number) => string; onCerrar: () => void
}) {
  // Por defecto el último mes ya cerrado (en el año en curso, el mes pasado).
  const [hasta, setHasta] = useState(Math.max(1, mesesHabiles === 12 && !enCurso ? 12 : mesesHabiles - 1))
  const [armando, setArmando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const caja = useRef<HTMLDivElement>(null)
  async function descargar() {
    if (!caja.current) return
    setArmando(true); setError(null)
    try {
      const blob = await pdfDeHojas(caja.current)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = nombre(hasta).replace(/[\\/:*?"<>|]+/g, '-') + '.pdf'
      document.body.append(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
    } catch (e) {
      setError((e as Error).message || 'No se pudo armar el PDF.')
    } finally {
      setArmando(false)
    }
  }
  return (
    <Ventana titulo="Registro en PDF" onCerrar={onCerrar}>
      <div className="est-form">
        {!mesesHabiles ? <p className="nota">Ese año todavía no empieza.</p> : (
          <>
            <label>
              Hasta el mes
              <select value={hasta} onChange={(e) => setHasta(Number(e.target.value))}>
                {MESES.slice(0, mesesHabiles).map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
              </select>
            </label>
            <p className="nota">Hoja 1: la primera parte de enero a {MESES[hasta - 1].toLowerCase()}. Hoja 2: el análisis de los trimestres cerrados hasta ese mes.</p>
            <Aviso>{error}</Aviso>
            <div className="doc-botones">
              <button className="btn" type="button" disabled={armando} onClick={() => void descargar()}>
                <Download size={16} aria-hidden="true" /> {armando ? 'Armando el PDF…' : 'Descargar PDF'}
              </button>
              <button className="btn-sec" type="button" onClick={onCerrar}>Cancelar</button>
            </div>
            <div className="est-fuera" ref={caja}>{hojas(hasta)}</div>
          </>
        )}
      </div>
    </Ventana>
  )
}

