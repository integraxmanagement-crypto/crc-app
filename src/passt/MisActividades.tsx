import { plural } from '../plural'
import { Esqueleto } from '../Esqueleto'
import { ArrowLeft, CalendarCheck2, CheckCircle2, ClipboardList } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Aviso } from '../empresas/campos'
import { hoyLocal } from '../inspecciones/ayudas'
import { semanaIso, semanasConMes } from '../inspecciones/periodos'
import { ir, atras } from '../ruta'
import { estadosPorActividad, mesDeHoy, semanaActual, textoPct, totalesActividad } from './calculo'
import { type MiActividad, marcarSemana, misActividadesPasst } from './datos'

const MESES_LARGOS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

type Fila = {
  a: MiActividad; vinculada: boolean; estaSemana: string; vencidas: number[]; proxima: number | null; pct: string
  pendientes: { semana: number; texto: string }[] // casillas que se pueden marcar a mano: la de ahora y las vencidas
}

/**
 * Mis actividades del programa anual (tarea 3.4-E): las que tengo a cargo como persona o por mi rol (02/12/2026), con lo
 * de esta semana (o este mes), lo vencido y lo próximo. Las vinculadas a un formato se ejecutan solas con la inspección;
 * las demás las marco aquí mismo con un comentario, aunque no vea el programa completo.
 */
export function MisActividades({ online }: { empresaId?: string; cuenta?: string; online: boolean }) {
  const [filas, setFilas] = useState<Fila[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [vuelta, setVuelta] = useState(0)
  const [marcando, setMarcando] = useState<string | null>(null)

  useEffect(() => {
    if (!online) return
    const hoy = hoyLocal()
    const anio = semanaIso(hoy).anio
    misActividadesPasst(anio).then((lista) => {
      const actual = semanaActual(anio, hoy)
      const mesActual = mesDeHoy(anio, hoy)
      setFilas(lista.map((a) => {
        const semanas = [
          ...a.programadas.map((w) => ({ actividad_id: a.actividad_id, semana: w, programada: true, manual: a.manuales.includes(w) })),
          ...a.manuales.filter((w) => !a.programadas.includes(w)).map((w) => ({ actividad_id: a.actividad_id, semana: w, programada: false, manual: true })),
        ]
        const ejecucion = Object.entries(a.por_inspeccion).map(([w, c]) => ({ actividad_id: a.actividad_id, semana: Number(w), inspecciones: c }))
        const e = estadosPorActividad(semanas, ejecucion, anio, hoy, a.seguimiento).get(a.actividad_id)
        // Por mes, la casilla de «ahora» es la de la primera semana del mes en curso.
        const porMes = a.seguimiento === 'mes'
        const claveAhora = porMes ? (semanasConMes(anio).find((x) => x.mes === mesActual)?.semana ?? actual) : actual
        const nombreCasilla = (w: number) => (porMes ? MESES_LARGOS[(semanasConMes(anio).find((x) => x.semana === w)?.mes ?? 1) - 1] : `semana ${w}`)
        const esteTexto = porMes ? 'este mes' : 'esta semana'
        const ahora = e?.get(claveAhora)
        const vencidas = [...(e?.entries() ?? [])].filter(([, x]) => x.vencida).map(([w]) => w).sort((p, q) => p - q)
        const pendientes = a.plantilla_id ? [] : [...(ahora?.programada && !ahora.ejecutada ? [claveAhora] : []), ...vencidas]
          .map((w) => ({ semana: w, texto: w === claveAhora ? `${esteTexto} (${nombreCasilla(w)})` : `${nombreCasilla(w)} (vencida)` }))
        return {
          a, vinculada: Boolean(a.plantilla_id),
          estaSemana: ahora?.programada ? (ahora.ejecutada ? 'Ejecutada' : `Programada ${esteTexto}`) : ahora?.ejecutada ? 'Ejecutada (sin programar)' : '—',
          vencidas: vencidas.map((w) => (porMes ? Number(semanasConMes(anio).find((x) => x.semana === w)?.mes ?? 0) : w)),
          proxima: [...(e?.entries() ?? [])].filter(([w, x]) => x.programada && !x.ejecutada && w > actual).map(([w]) => w).sort((p, q) => p - q)[0] ?? null,
          pct: textoPct(totalesActividad(e, actual)),
          pendientes,
        }
      }))
    }, (e) => setError((e as Error).message))
  }, [online, vuelta])

  return (
    <div className="detalle">
      <button className="btn-link volver" type="button" onClick={() => atras('/passt')}>
        <ArrowLeft size={18} aria-hidden="true" /> Atrás
      </button>
      <header className="detalle-cab">
        <h1>Mis actividades del programa</h1>
        <p>Las actividades del programa de este año que están a tu cargo, como persona o por tu rol. Semana actual: {semanaIso(hoyLocal()).semana}.</p>
      </header>
      <Aviso>{error}</Aviso>
      {!online ? (
        <p className="aviso-suave">Se ve con señal.</p>
      ) : !filas ? (
        !error && <Esqueleto forma="lista" />
      ) : !filas.length ? (
        <p className="nota">No tienes actividades a tu cargo en los programas de este año.</p>
      ) : (
        <ul className="lista">
          {filas.map((f) => (
            <li key={f.a.actividad_id}>
              <CalendarCheck2 aria-hidden="true" className={f.vencidas.length ? 'icono-mal' : ''} />
              <div>
                <b>{f.a.texto}</b>
                {f.vencidas.length > 0 && <span className="chip chip-mal">{plural(f.vencidas.length, 'vencida', 'vencidas')}</span>}
                {f.a.por_rol && <span className="chip chip-gris">Por tu rol</span>}
                <small>
                  {f.a.programa_nombre}{f.a.seccion ? ` · ${f.a.seccion}` : ''} · Ahora: {f.estaSemana} · Próxima: {f.proxima ? `semana ${f.proxima}` : '—'} · Cumplimiento a la fecha: {f.pct}
                </small>
                {f.vencidas.length > 0 && <small>{f.a.seguimiento === 'mes' ? 'Meses vencidos' : 'Semanas vencidas'}: {f.vencidas.join(', ')}</small>}
                <small>{f.vinculada ? `Se ejecuta sola al cerrar la inspección «${f.a.plantilla_nombre ?? 'del formato vinculado'}»${f.a.unidad_nombre ? ` en ${f.a.unidad_nombre}` : ''}.` : 'Se marca a mano, con un comentario de lo que se hizo.'}</small>
                {marcando === f.a.actividad_id && <MarcarHecha fila={f} onListo={() => (setMarcando(null), setVuelta((v) => v + 1))} onCancelar={() => setMarcando(null)} />}
              </div>
              <span className="lista-acciones">
                {f.vinculada && (
                  <button className="btn-link" type="button" onClick={() => ir(`/inspecciones/nueva/${f.a.plantilla_id}${f.a.unidad_id ? `/${f.a.unidad_id}` : ''}`)}>
                    <ClipboardList size={16} aria-hidden="true" /> Realizar
                  </button>
                )}
                {!f.vinculada && f.pendientes.length > 0 && marcando !== f.a.actividad_id && (
                  <button className="btn-link" type="button" onClick={() => setMarcando(f.a.actividad_id)}>
                    <CheckCircle2 size={16} aria-hidden="true" /> Marcar como hecha
                  </button>
                )}
                {f.a.puedo_ver_programa && (
                  <button className="btn-link" type="button" onClick={() => ir(`/passt/${f.a.programa_id}`)}>
                    Calendario
                  </button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** Marcar a mano una actividad sin formato vinculado: qué semana o mes y qué se hizo (02/12/2026). */
function MarcarHecha({ fila: f, onListo, onCancelar }: { fila: Fila; onListo: () => void; onCancelar: () => void }) {
  const [semana, setSemana] = useState(f.pendientes[0]?.semana ?? 0)
  const [comentario, setComentario] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  async function guardar() {
    setError(null)
    if (comentario.trim().length < 3) return setError('Escribe qué se hizo.')
    setOcupado(true)
    try {
      await marcarSemana({ id: f.a.actividad_id, empresa_id: f.a.empresa_id }, semana, true, comentario.trim(), null)
      onListo()
    } catch (e) {
      setError((e as Error).message)
      setOcupado(false)
    }
  }
  return (
    <div className="form subform">
      <label className="field">
        <span>¿Cuál?</span>
        <select value={semana} onChange={(e) => setSemana(Number(e.target.value))}>
          {f.pendientes.map((p) => <option key={p.semana} value={p.semana}>{p.texto}</option>)}
        </select>
      </label>
      <label className="field">
        <span>¿Qué se hizo?</span>
        <textarea rows={2} maxLength={1000} value={comentario} onChange={(e) => setComentario(e.target.value)} />
      </label>
      <Aviso>{error}</Aviso>
      <div className="acciones">
        <button className="btn" type="button" disabled={ocupado} onClick={() => void guardar()}>{ocupado ? 'Guardando…' : 'Marcar como hecha'}</button>
        <button className="btn-link" type="button" onClick={onCancelar}>Cancelar</button>
      </div>
    </div>
  )
}
