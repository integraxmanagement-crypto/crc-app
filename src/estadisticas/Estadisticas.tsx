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
  type Formato, FORMATO_VACIO, faltaFormato, guardarFormato, guardarTrimestre, leerAcceso, leerConfig, leerGestores, leerMeses, leerObjetivos, leerTrimestres,
} from './datos'
import { Barras, type LineaObjetivo, Lineas, type Serie } from './Graficos'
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
  const [formato, setFormato] = useState<Formato>(FORMATO_VACIO)
  const [meses, setMeses] = useState<FilaMes[] | null>(null)
  const [trimestres, setTrimestres] = useState<Trimestre[]>([])
  const [objetivos, setObjetivos] = useState<Objetivo[]>([])
  const [empresa, setEmpresa] = useState({ razon: perfil.empresa ?? '', ruc: '' })
  const [error, setError] = useState<string | null>(null)
  const [ventana, setVentana] = useState<null | 'config' | 'objetivos' | 'permisos' | 'pdf' | { mes: number } | { trimestre: number }>(null)
  const [compara, setCompara] = useState<number | null>(null)

  const cargar = useCallback(async () => {
    try {
      const [a, c, m, t, o] = await Promise.all([leerAcceso(), leerConfig(empresaId), leerMeses(empresaId, [...new Set([anio, anio - 1, ...(compara ? [compara] : [])])]), leerTrimestres(empresaId, anio), leerObjetivos(empresaId, anio)])
      setAcceso(a); setConfig(c.config); setFormato(c.formato); setMeses(m); setTrimestres(t); setObjetivos(o); setError(null)
    } catch (e) {
      setError((e as Error).message)
    }
  }, [empresaId, anio, compara])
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
  const filasComp = useMemo(() => (compara ? filasDelAnio(anioDe(compara), config) : null), [anioDe, compara, config])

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
          <select value={anio} onChange={(e) => (setAnio(Number(e.target.value)), setCompara(null))}>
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
              <Indicadores filas={filas} filasComp={filasComp} anio={anio} objetivo={objetivo} compara={compara} setCompara={setCompara} />
            )}
            {pestana === 'accidentes' && <Accidentes filas={filas} filasComp={filasComp} anio={anio} compara={compara} setCompara={setCompara} />}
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

      {ventana === 'config' && <VentanaConfig config={config} formato={formato} onCerrar={() => setVentana(null)} onGuardado={() => (setVentana(null), void cargar())} />}
      {ventana === 'objetivos' && acceso && (
        <VentanaObjetivos anio={anio} general={acceso.general} sedes={sedes.filter((s) => acceso.administrar.includes(s.id))} objetivos={objetivos}
          onCerrar={() => setVentana(null)} onGuardado={() => void cargar()} />
      )}
      {ventana === 'permisos' && acceso && (
        <VentanaPermisos sedes={sedes.filter((s) => acceso.administrar.includes(s.id))} onCerrar={() => setVentana(null)} onCambio={() => void cargar()} />
      )}
      {ventana === 'pdf' && (
        <VentanaPdf formato={formato} general={Boolean(acceso?.general)} mesesHabiles={mesesHabiles} enCurso={anio === hoy.anio} onCerrar={() => setVentana(null)}
          hojas={(hasta) => (
            <HojasPdf empresa={empresa.razon} ruc={empresa.ruc} sede={nombreSede} anio={anio} hasta={hasta} filas={filas} config={config} formato={formato}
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

const INDICES = [
  { k: 'if', nombre: 'Frecuencia (IF)', clase: 'serie-1' },
  { k: 'ig', nombre: 'Gravedad (IG)', clase: 'serie-2' },
  { k: 'ia', nombre: 'Accidentabilidad (IA)', clase: 'serie-3' },
] as const
type Marcas = Record<'if' | 'ig' | 'ia', boolean>

/** Elegir el año con el que se compara (pedido del dueño, 03/12/2026): cualquiera de los 5 anteriores, o ninguno. */
function CompararCon({ anio, compara, setCompara, hay }: { anio: number; compara: number | null; setCompara: (a: number | null) => void; hay: boolean }) {
  return (
    <label className="est-opciones">
      <b>Comparar con</b>
      <select value={compara ?? ''} onChange={(e) => setCompara(e.target.value ? Number(e.target.value) : null)}>
        <option value="">Ningún año</option>
        {[1, 2, 3, 4, 5].map((k) => <option key={k} value={anio - k}>{anio - k}</option>)}
      </select>
      {compara !== null && !hay && <small className="nota">{compara} no tiene datos.</small>}
    </label>
  )
}

function Casilla({ marcado, onCambio, clase, texto, deshabilitada = false }: { marcado: boolean; onCambio: (v: boolean) => void; clase?: string; texto: string; deshabilitada?: boolean }) {
  return (
    <label>
      <input type="checkbox" checked={marcado} disabled={deshabilitada} onChange={(e) => onCambio(e.target.checked)} />
      {clase && <span className={`est-muestra ${clase}`} aria-hidden="true" />} {texto}
    </label>
  )
}

function Indicadores({ filas, filasComp, anio, objetivo, compara, setCompara }: {
  filas: FilaAnio[]; filasComp: FilaAnio[] | null; anio: number; objetivo: Indices | null; compara: number | null; setCompara: (a: number | null) => void
}) {
  // Un solo gráfico (pedido del dueño, 03/12/2026): se marcan los índices y los objetivos que se quieren ver, juntos o por separado.
  const [ver, setVer] = useState<Marcas>({ if: true, ig: false, ia: false })
  const [verObj, setVerObj] = useState<Marcas>({ if: true, ig: true, ia: true })
  const hayComp = Boolean(filasComp?.some((f) => f.datos))
  const elegidos = INDICES.filter((x) => ver[x.k])
  const series: Serie[] = elegidos.flatMap((x) => [
    { nombre: `${x.nombre} ${anio}`, clase: x.clase, valores: filas.map((f) => (f.datos ? f.acum[x.k] : null)) },
    ...(filasComp && hayComp ? [{ nombre: `${x.nombre} ${compara}`, clase: x.clase, comparado: true, valores: filasComp.map((f) => (f.datos ? f.acum[x.k] : null)) }] : []),
  ])
  const objetivos: LineaObjetivo[] = elegidos.filter((x) => verObj[x.k] && objetivo?.[x.k] != null)
    .map((x) => ({ nombre: `Objetivo ${x.k.toUpperCase()}`, valor: objetivo![x.k] as number, clase: x.clase }))
  const ultima = [...filas].reverse().find((f) => f.datos)
  return (
    <>
      <div className="est-resumen">
        {INDICES.map((x) => (
          <div key={x.k} className="est-tarjeta">
            <small>{{ if: 'Índice de frecuencia', ig: 'Índice de gravedad', ia: 'Índice de accidentabilidad' }[x.k]} acumulado</small>
            <b>{fmt(ultima?.acum[x.k] ?? null)}</b>
            <span>{objetivo?.[x.k] != null ? `Objetivo: ${fmt(objetivo[x.k])}` : 'Sin objetivo'}{ultima ? ` · hasta ${MESES[ultima.mes - 1].toLowerCase()}` : ''}</span>
          </div>
        ))}
      </div>
      <div className="est-opciones" role="group" aria-label="Índices que se ven en el gráfico">
        <b>Índices</b>
        {INDICES.map((x) => <Casilla key={x.k} marcado={ver[x.k]} onCambio={(v) => setVer((m) => ({ ...m, [x.k]: v }))} clase={x.clase} texto={x.nombre} />)}
      </div>
      <div className="est-opciones" role="group" aria-label="Objetivos que se ven en el gráfico">
        <b>Objetivos</b>
        {INDICES.map((x) => (
          <Casilla key={x.k} marcado={verObj[x.k]} onCambio={(v) => setVerObj((m) => ({ ...m, [x.k]: v }))} deshabilitada={objetivo?.[x.k] == null || !ver[x.k]}
            texto={`${x.k.toUpperCase()}${objetivo?.[x.k] == null ? ' (sin objetivo)' : ''}`} />
        ))}
      </div>
      <CompararCon anio={anio} compara={compara} setCompara={setCompara} hay={hayComp} />
      <div className="est-graficos">
        <Lineas titulo={`Índices acumulados por mes · ${anio}`} series={series} objetivos={objetivos} />
      </div>
      {elegidos.length > 1 && (
        <p className="nota">Los índices tienen tamaños muy distintos (el de gravedad suele ser mucho mayor), así que comparten la misma escala. Pasa el dedo o el ratón por un mes para ver los valores exactos.</p>
      )}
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

const EVENTOS = [
  { k: 'accidentes', nombre: 'Accidentes', clase: 'serie-1', de: (d: DatosMes) => d.leves + d.incapacitantes + d.mortales },
  { k: 'incidentes', nombre: 'Incidentes', clase: 'serie-2', de: (d: DatosMes) => d.incidentes },
  { k: 'peligrosos', nombre: 'Incidentes peligrosos', clase: 'serie-3', de: (d: DatosMes) => d.incidentes_peligrosos },
] as const

function Accidentes({ filas, filasComp, anio, compara, setCompara }: {
  filas: FilaAnio[]; filasComp: FilaAnio[] | null; anio: number; compara: number | null; setCompara: (a: number | null) => void
}) {
  // Se elige qué se ve (accidentes, incidentes, incidentes peligrosos) y con qué año se compara (pedido del dueño, 03/12/2026).
  const [ver, setVer] = useState<Record<(typeof EVENTOS)[number]['k'], boolean>>({ accidentes: true, incidentes: true, peligrosos: true })
  const hayComp = Boolean(filasComp?.some((f) => f.datos))
  const v = (lista: FilaAnio[], fn: (d: DatosMes) => number) => lista.map((f) => (f.datos ? fn(f.datos) : null))
  const conComp = (nombre: string, clase: Serie['clase'], fn: (d: DatosMes) => number): Serie[] => [
    { nombre: `${nombre} ${anio}`, clase, valores: v(filas, fn) },
    ...(filasComp && hayComp ? [{ nombre: `${nombre} ${compara}`, clase, comparado: true, valores: v(filasComp, fn) }] : []),
  ]
  const dias = (d: DatosMes) => d.dias_perdidos + d.dias_anteriores
  return (
    <>
      <div className="est-opciones" role="group" aria-label="Qué se ve en el gráfico">
        <b>Ver</b>
        {EVENTOS.map((x) => <Casilla key={x.k} marcado={ver[x.k]} onCambio={(b) => setVer((m) => ({ ...m, [x.k]: b }))} clase={x.clase} texto={x.nombre} />)}
      </div>
      <CompararCon anio={anio} compara={compara} setCompara={setCompara} hay={hayComp} />
      <div className="est-graficos">
        <Barras titulo={`Accidentes e incidentes por mes · ${anio}`} series={EVENTOS.filter((x) => ver[x.k]).flatMap((x) => conComp(x.nombre, x.clase, x.de))} />
        <Barras titulo={`Días de descanso médico por mes · ${anio}`} series={conComp('Días de descanso', 'serie-1', dias)} />
        <p className="nota">Días de descanso médico: los días perdidos del mes más los de accidentes de años anteriores que siguen con descanso.</p>
        <Barras titulo={`Accidentes por tipo · ${anio}`} series={[
          { nombre: 'Leves', clase: 'serie-1', valores: v(filas, (d) => d.leves) },
          { nombre: 'Incapacitantes', clase: 'serie-2', valores: v(filas, (d) => d.incapacitantes) },
          { nombre: 'Mortales', clase: 'serie-3', valores: v(filas, (d) => d.mortales) },
        ]} />
      </div>
    </>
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

function VentanaConfig({ config, formato, onCerrar, onGuardado }: { config: Config; formato: Formato; onCerrar: () => void; onGuardado: () => void }) {
  const [f, setF] = useState<Formato>(formato)
  const [estandar, setEstandar] = useState<Estandar>(config.estandar)
  const [columnas, setColumnas] = useState<Columna[]>(config.columnas)
  const { guardando, error, correr } = useGuardar(onGuardado)
  return (
    <Ventana titulo="Configurar estadísticas" onCerrar={onCerrar}>
      <form className="est-form" onSubmit={(e) => { e.preventDefault(); void correr(async () => { await guardarConfig({ estandar, columnas }); await guardarFormato(f) }) }}>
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
        {/* Datos del registro (03/12/2026): salen en el encabezado de cada hoja del PDF. */}
        {(['mensual', 'trimestral'] as const).map((h) => (
          <fieldset key={h}>
            <legend>{h === 'mensual' ? 'Registro mensual (primera parte)' : 'Análisis trimestral (segunda parte)'}: datos del formato</legend>
            <div className="est-campos">
              <label>
                Código
                <input type="text" maxLength={40} value={f[`${h}_codigo`]} onChange={(e) => setF((x) => ({ ...x, [`${h}_codigo`]: e.target.value }))} />
              </label>
              <label>
                Versión
                <input type="text" maxLength={20} value={f[`${h}_version`]} onChange={(e) => setF((x) => ({ ...x, [`${h}_version`]: e.target.value }))} />
              </label>
              <label>
                Fecha de aprobación
                <input type="date" value={f[`${h}_aprobado`] ?? ''} onChange={(e) => setF((x) => ({ ...x, [`${h}_aprobado`]: e.target.value || null }))} />
              </label>
            </div>
          </fieldset>
        ))}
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

function VentanaPdf({ formato, general, mesesHabiles, enCurso, hojas, nombre, onCerrar }: {
  formato: Formato; general: boolean; mesesHabiles: number; enCurso: boolean; hojas: (hasta: number) => ReactNode; nombre: (hasta: number) => string; onCerrar: () => void
}) {
  // Por defecto el último mes ya cerrado (en el año en curso, el mes pasado).
  const [hasta, setHasta] = useState(Math.max(1, mesesHabiles === 12 && !enCurso ? 12 : mesesHabiles - 1))
  const [armando, setArmando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const caja = useRef<HTMLDivElement>(null)
  const faltan = [faltaFormato(formato, 'mensual') && 'el registro mensual (hoja 1)', faltaFormato(formato, 'trimestral') && 'el análisis trimestral (hoja 2)'].filter(Boolean) as string[]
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
            {/* Aviso de registro sin datos del formato (pedido del dueño, 03/12/2026): se puede descargar igual, con esos datos en blanco. */}
            {faltan.length > 0 && (
              <div className="est-aviso-formato" role="alert">
                <b>Aún no se ha creado el código, la versión ni la fecha de aprobación de este registro.</b>
                <span>Falta en: {faltan.join(' y ')}.</span>
                <span>{general ? 'Complétalos en el engranaje ⚙ (arriba a la derecha).' : 'Pídele al administrador general que los complete en el engranaje de Estadísticas.'} Si lo descargas ahora, esos datos saldrán en blanco.</span>
              </div>
            )}
            <Aviso>{error}</Aviso>
            <div className="doc-botones">
              <button className="btn" type="button" disabled={armando} onClick={() => void descargar()}>
                <Download size={16} aria-hidden="true" /> {armando ? 'Armando el PDF…' : faltan.length ? 'Descargar igual' : 'Descargar PDF'}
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

