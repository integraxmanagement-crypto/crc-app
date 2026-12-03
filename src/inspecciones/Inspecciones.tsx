import { BotonEliminar } from '../BotonEliminar'
import { plural } from '../plural'
import { Esqueleto } from '../Esqueleto'
import { CalendarRange, ChevronDown, CloudOff, CloudUpload, ClipboardCheck, Eye, FilePlus2, PenLine, RefreshCw, TriangleAlert } from 'lucide-react'
import { type FormEvent, type ReactNode, useEffect, useMemo, useState } from 'react'
import { Aviso, Seccion } from '../empresas/campos'
import { todosLosPuntos } from '../formatos/receta'
import { NOMBRE_FRECUENCIA } from '../formatos/datos'
import { ir } from '../ruta'
import { sedeActiva } from '../sedeActiva'
import { NOMBRE_NIVEL, type Nivel } from '../usuarios/datos'
import { type Borrador, type CopiaLocal, type EnCola, type FormatoLocal, bajarCopia, descartarBorrador, guardarBorrador, leerCopia, reintentarAhora, sincronizar, useCampo, volverABorrador } from './campo'
import { type ResumenInspeccion, conFrecuencias, frecuenciasActuales, listarInspecciones } from './datos'
import { espacioLleno, hoyLocal, ordenarUnidades, useUso } from './ayudas'
import { esBombaIncendio } from './BombasIncendio'
import { agruparPorCategoria } from './categorias'
import { esInspeccionDirecta } from './directa'
import { filaDeInsumo } from './botiquin'

const fechaCorta = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}`
const hora = (iso: string) => new Date(iso).toLocaleString('es-PE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
const mb = (b: number) => `${(b / 1048576).toFixed(b < 10 * 1048576 ? 1 : 0)} MB`

/**
 * Inspecciones (tarea 3.4-C): nueva inspección, lo que está en este equipo (borradores y cola de envío) y las ya
 * recibidas por el servidor. Lo del equipo funciona sin señal.
 */
/** preset: formato y área ya elegidos, cuando se llega con «Realizar» desde una actividad del PASST (revisión LOTO, 29/10/2026). */
export function Inspecciones({ empresaId, cuenta, online, preset }: { empresaId: string; cuenta: string; online: boolean; preset?: { plantilla: string; unidad: string | null; activo?: string | null } }) {
  const { borradores, cola } = useCampo(cuenta)
  const [copia, setCopia] = useState<CopiaLocal | null | undefined>(undefined)
  const [recibidas, setRecibidas] = useState<ResumenInspeccion[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [nueva, setNueva] = useState(Boolean(preset))
  const [bajando, setBajando] = useState(false)

  useEffect(() => {
    void leerCopia(cuenta, empresaId).then(async (c) => {
      // Con señal, la frecuencia de cada formato es la de ahora (la copia del equipo puede traer una vieja).
      const m = c && online ? await frecuenciasActuales(empresaId).catch(() => null) : null
      setCopia(c && m ? conFrecuencias(c, m) : (c ?? null))
    })
  }, [cuenta, empresaId, online])
  const enviadas = cola.filter((c) => c.estado === 'enviada').length
  const uso = useUso(empresaId, online, enviadas)
  useEffect(() => {
    if (!online) return
    listarInspecciones(empresaId).then(setRecibidas, (e) => setError((e as Error).message))
  }, [empresaId, online, enviadas])

  async function actualizarCopia() {
    setBajando(true)
    setError(null)
    try {
      setCopia(await bajarCopia(cuenta, empresaId))
    } catch (e) {
      setError(`No se pudieron bajar los datos: ${(e as Error).message}`)
    } finally {
      setBajando(false)
    }
  }

  const porEnviar = cola.filter((c) => c.estado === 'pendiente' || c.estado === 'enviando').length
  const conAtencion = cola.filter((c) => c.estado === 'atencion').length

  // IPF y LOTO: al pulsar «Nueva inspección» no se muestra esta pantalla: se abre directo el formato para llenar (05/11/2026).
  if (preset && copia?.formatos.some((x) => x.plantilla.id === preset.plantilla && esInspeccionDirecta(x.version.receta))) {
    return (
      <div className="detalle">
        <p className="nota">Abriendo la inspección…</p>
        <NuevaInspeccion copia={copia} cuenta={cuenta} preset={preset} onCancelar={() => ir('/inspecciones')} />
      </div>
    )
  }

  return (
    <div className="detalle">
      <header className="detalle-cab fila-entre">
        <div>
          <h1>Inspecciones</h1>
          <p>Se llenan en el celular con o sin señal. Al cerrarlas se envían solas cuando vuelve la señal.</p>
        </div>
        <span className="acciones">
          <button className="btn-sec" type="button" onClick={() => ir('/inspecciones/avance')}>
            <CalendarRange size={18} aria-hidden="true" /> Avance por período
          </button>
          <button className="btn" type="button" disabled={!copia?.formatos.length} onClick={() => setNueva(true)}>
            <FilePlus2 size={18} aria-hidden="true" /> Nueva inspección
          </button>
        </span>
      </header>
      <Aviso>{error}</Aviso>

      <p className={`estado-equipo ${copia ? '' : 'falta'}`}>
        {copia === undefined ? (
          'Revisando el equipo…'
        ) : copia ? (
          <>
            Guardado en este dispositivo: {plural(copia.formatos.length, 'formato', 'formatos')} y {plural(copia.activos.length, 'equipo', 'equipos')}. Actualizado el {hora(copia.bajada_en)}
          </>
        ) : (
          <>Este equipo todavía no tiene los datos para inspeccionar sin señal.</>
        )}{' '}
        {online && (
          <button className="btn-link" type="button" disabled={bajando} onClick={() => void actualizarCopia()}>
            <RefreshCw size={16} aria-hidden="true" /> {bajando ? 'Bajando…' : copia ? 'Actualizar' : 'Bajar ahora'}
          </button>
        )}
        {!online && !copia && ' Conéctate una vez para bajarlos.'}
      </p>
      {copia && !copia.formatos.length && <p className="nota">La empresa no tiene formatos publicados. Publica uno en «Formatos de inspección».</p>}
      {uso?.tope && (
        <p className={espacioLleno(uso) ? 'aviso-suave' : 'nota'}>
          {espacioLleno(uso) ? <TriangleAlert size={16} aria-hidden="true" /> : null} Espacio de fotos de la empresa: {mb(uso.usado)} de {mb(uso.tope)}
          {espacioLleno(uso) ? ' — lleno: no se pueden tomar fotos nuevas hasta liberar espacio o pasar al plan de pago.' : '.'}
        </p>
      )}

      {nueva && copia && <NuevaInspeccion copia={copia} cuenta={cuenta} preset={preset} onCancelar={() => setNueva(false)} />}

      {/* Lo que está a medio llenar o por enviar se ve dentro de cada tipo; aquí solo el aviso de envío pendiente. */}
      {porEnviar > 0 && (
        <p className="nota">
          {online ? (
            <>
              <CloudUpload size={16} aria-hidden="true" /> {plural(porEnviar, 'inspección', 'inspecciones')} por enviar.{' '}
              <button className="btn-link" type="button" onClick={() => void sincronizar(cuenta, true)}>Enviar ahora</button>
            </>
          ) : (
            <>
              <CloudOff size={16} aria-hidden="true" /> Sin señal: {plural(porEnviar, 'inspección', 'inspecciones')} {porEnviar === 1 ? 'espera' : 'esperan'} para enviarse. No cierres sesión en este equipo.
            </>
          )}
        </p>
      )}

      {conAtencion > 0 && (
        <p className="alert" role="alert">
          <CloudOff size={16} aria-hidden="true" /> <b>{conAtencion === 1 ? '1 inspección necesita' : `${conAtencion} inspecciones necesitan`} atención.</b> No se pudo enviar después de 12 intentos y dejó de reintentarse sola. Tus fotos y firmas siguen guardadas en este dispositivo. Abre el tipo de inspección y pulsa «Reintentar ahora».
        </p>
      )}

      {/* Las inspecciones se ordenan en subsecciones: Seguridad, Respuesta a emergencias y Salud (pedido del dueño, 09/11/2026). */}
      {!copia?.formatos.length ? (
        <Seccion titulo="Tipos de inspección">
          <p className="nota">Todavía no hay formatos para inspeccionar.</p>
        </Seccion>
      ) : (
        agruparPorCategoria(copia.formatos.map((f) => ({ id: f.plantilla.id, nombre: f.plantilla.nombre }))).map(({ categoria, items }) => (
          <Subseccion key={categoria.clave} clave={categoria.clave} nombre={categoria.nombre} cantidad={items.length}>
            {!items.length ? (
              <p className="nota">{categoria.vacio}</p>
            ) : (
              <ul className="tarjetas-tipos">
                {items.map((it) => {
                  const grupo = it.id === 'bombas'
                  const f = grupo ? GRUPO_BOMBAS(copia.formatos.filter((x) => esBombaIncendio(x.plantilla.nombre))) : copia.formatos.find((x) => x.plantilla.id === it.id)!
                  const ids = grupo ? copia.formatos.filter((x) => esBombaIncendio(x.plantilla.nombre)).map((x) => x.plantilla.id) : [f.plantilla.id]
                  const n = recibidas?.filter((i) => ids.includes(i.plantilla_id) && i.estado !== 'anulada').length
                  const medio = borradores.filter((b) => ids.includes(b.plantilla_id)).length
                  return (
                    <li key={f.plantilla.id}>
                      <button type="button" onClick={() => ir(`/inspecciones/tipo/${f.plantilla.id}`)}>
                        <ClipboardCheck aria-hidden="true" />
                        <b>{f.plantilla.nombre}</b>
                        <small>
                          {NOMBRE_FRECUENCIA[f.plantilla.frecuencia]}
                          {n != null ? ` · ${plural(n, 'recibida', 'recibidas')}` : ''}
                        </small>
                        {medio > 0 && <span className="chip chip-aviso">{medio} a medio llenar</span>}
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </Subseccion>
        ))
      )}
    </div>
  )
}

/** Una subsección de las inspecciones (Seguridad, Respuesta a emergencias, Salud…): se puede resumir o desplegar, y se recuerda en este equipo. */
function Subseccion({ clave, nombre, cantidad, children }: { clave: string; nombre: string; cantidad: number; children: ReactNode }) {
  const [abierta, setAbierta] = useState(() => {
    try {
      return localStorage.getItem(`crc-subseccion-${clave}`) !== 'resumida'
    } catch {
      return true
    }
  })
  const alternar = () => {
    setAbierta((x) => {
      try {
        localStorage.setItem(`crc-subseccion-${clave}`, x ? 'resumida' : 'abierta')
      } catch {
        /* sin almacenamiento: no se recuerda */
      }
      return !x
    })
  }
  return (
    <section className={`seccion categoria cat-${clave} ${abierta ? '' : 'resumida'}`}>
      <header className="seccion-cab">
        <button type="button" className="categoria-titulo" aria-expanded={abierta} onClick={alternar}>
          <ChevronDown size={20} aria-hidden="true" className="categoria-flecha" />
          <h2>{nombre}</h2>
        </button>
        <span className="chip">{plural(cantidad, 'inspección', 'inspecciones')}</span>
      </header>
      {abierta && children}
    </section>
  )
}

/** La tarjeta que reúne motobomba y electrobomba bajo «Inspección de bomba» (su pantalla propone las dos). */
const GRUPO_BOMBAS = (formatos: FormatoLocal[]): FormatoLocal => ({
  plantilla: { id: 'bombas', nombre: 'Inspección de bomba', aplica_a: 'activo', tipo_activo_id: null, frecuencia: formatos[0].plantilla.frecuencia },
  version: formatos[0].version,
  excel: null,
})

/** Las inspecciones ya recibidas por el servidor, de un tipo de formato (o de todos). */
export function ListaRecibidas({ recibidas, error, online }: { recibidas: ResumenInspeccion[] | null; error: string | null; online: boolean }) {
  if (!online) return <p className="nota">Se ven con señal.</p>
  if (!recibidas) return error ? null : <Esqueleto forma="lista" />
  if (!recibidas.length) return <p className="nota">Todavía no hay inspecciones recibidas.</p>
  return (
    <ul className="lista">
      {recibidas.map((i) => (
        <li key={i.id} className={i.estado === 'anulada' ? 'inactiva' : ''}>
          <ClipboardCheck aria-hidden="true" />
          <div>
            <b>
              N.º {i.numero} · {i.plantillas?.nombre}
            </b>
            {i.estado === 'anulada' && <span className="chip chip-gris">Anulada</span>}
            {i.resultado && <span className={`chip ${i.hallazgos.length ? 'chip-aviso' : 'chip-ok'}`}>{i.resultado}</span>}
            {i.hallazgos.length > 0 && <span className="chip chip-mal">{plural(i.hallazgos.length, 'plan de acción', 'planes de acción')}</span>}
            <small>
              {fechaCorta(i.fecha)} · {i.activo_foto ? i.activo_foto.codigo : (i.sedes?.nombre ?? '')}
              {i.puntaje != null ? ` · ${i.puntaje} %` : ''}
            </small>
          </div>
          <span className="lista-acciones">
            <button className="btn-link" type="button" onClick={() => ir(`/inspecciones/${i.id}`)}>
              <Eye size={16} aria-hidden="true" /> Ver
            </button>
          </span>
        </li>
      ))}
    </ul>
  )
}

export function FilaBorrador({ b }: { b: Borrador }) {
  return (
    <li>
      <PenLine aria-hidden="true" />
      <div>
        <b>{b.nombre_formato}</b>
        <span className="chip chip-aviso">A medio llenar</span>
        <small>
          {b.activo_foto ? b.activo_foto.codigo : 'Área'} · {fechaCorta(b.fecha)} · guardada {hora(b.actualizado_en)} · {plural(b.fotos.length, 'foto', 'fotos')}
        </small>
      </div>
      <span className="lista-acciones">
        <button className="btn-link" type="button" onClick={() => ir(`/inspecciones/llenar/${b.id}`)}>
          Continuar
        </button>
        <BotonEliminar etiqueta="Descartar el borrador" verbo="descartar" compacto onEliminar={() => void descartarBorrador(b)} />
      </span>
    </li>
  )
}

const NOMBRE_ESTADO_COLA: Record<EnCola['estado'], [string, string]> = {
  pendiente: ['Por enviar', 'chip-aviso'],
  enviando: ['Enviando…', 'chip-aviso'],
  enviada: ['Enviada', 'chip-ok'],
  rechazada: ['No aceptada', 'chip-mal'],
  atencion: ['Necesita atención', 'chip-mal'],
}

export function FilaCola({ c, online }: { c: EnCola; online: boolean }) {
  const [texto, clase] = NOMBRE_ESTADO_COLA[c.estado]
  return (
    <li>
      {c.estado === 'enviada' ? <ClipboardCheck aria-hidden="true" /> : <CloudUpload aria-hidden="true" />}
      <div>
        <b>
          {c.numero ? `N.º ${c.numero} · ` : ''}
          {c.borrador.nombre_formato}
        </b>
        <span className={`chip ${clase}`}>{texto}</span>
        <small>
          {c.borrador.activo_foto ? c.borrador.activo_foto.codigo : 'Área'} · cerrada {hora(c.cerrada_en)} · {plural(c.borrador.fotos.length, 'foto', 'fotos')}
          {c.estado === 'pendiente' && c.error ? ` · ${c.error}${online ? ' Se reintentará sola.' : ''}` : ''}
        </small>
        {c.estado === 'atencion' && (
          <small className="error-linea">
            No se pudo enviar después de 12 intentos{c.error ? `: ${c.error}` : ''}. Tus fotos y firmas siguen guardadas en este dispositivo.
          </small>
        )}
        {c.estado === 'rechazada' && (
          <small className="error-linea">
            {c.error}
            {c.faltan?.length ? `: ${c.faltan.slice(0, 3).join(' · ')}` : ''}
          </small>
        )}
      </div>
      <span className="lista-acciones">
        {c.estado === 'atencion' && (
          <button className="btn-sec" type="button" disabled={!online} onClick={() => void reintentarAhora(c.cuenta, c.id)}>
            <CloudUpload size={16} aria-hidden="true" /> Reintentar ahora
          </button>
        )}
        {c.estado === 'rechazada' && (
          <button className="btn-link" type="button" onClick={() => void volverABorrador(c).then(() => ir(`/inspecciones/llenar/${c.id}`))}>
            Revisar y corregir
          </button>
        )}
        {c.estado === 'enviada' && (
          <button className="btn-link" type="button" onClick={() => ir(`/inspecciones/${c.id}`)}>
            <Eye size={16} aria-hidden="true" /> Ver
          </button>
        )}
      </span>
    </li>
  )
}

/** Elegir formato y qué se inspecciona (un activo, o un área: sede, área y ubicación). Todo sale de la copia local. */
function NuevaInspeccion({ copia, cuenta, preset, onCancelar }: { copia: CopiaLocal; cuenta: string; preset?: { plantilla: string; unidad: string | null; activo?: string | null }; onCancelar: () => void }) {
  const [formatoId, setFormatoId] = useState(
    preset && copia.formatos.some((x) => x.plantilla.id === preset.plantilla) ? preset.plantilla : (copia.formatos[0]?.plantilla.id ?? ''),
  )
  const [activoId, setActivoId] = useState(preset?.activo ?? '')
  const [buscar, setBuscar] = useState('')
  // La sede sale sola: la única de la cuenta, o la que se eligió en el selector de la barra.
  const [sede, setSede] = useState(copia.sedes.length === 1 ? copia.sedes[0].id : copia.sedes.some((x) => x.id === sedeActiva()) ? sedeActiva() : '')
  const [unidad, setUnidad] = useState(preset?.unidad && copia.unidades.some((u) => u.id === preset.unidad) ? preset.unidad : '')
  const [ubicacion, setUbicacion] = useState('')
  const [error, setError] = useState<string | null>(null)
  const f = copia.formatos.find((x) => x.plantilla.id === formatoId)
  const deTipo = f?.plantilla.aplica_a === 'activo' ? copia.activos.filter((a) => a.tipo_id === f.plantilla.tipo_activo_id) : []
  const filtrados = deTipo.filter((a) => !buscar || a.codigo.toLowerCase().includes(buscar.toLowerCase())).slice(0, 100)
  // Áreas en árbol, con su nivel a la vista (gerencia, área o subárea).
  const unidades = ordenarUnidades(copia.unidades.filter((u) => u.vigente))
  const ubicaciones = copia.ubicaciones.filter((u) => !sede || u.sede_id === sede)
  // Formatos en orden alfabético, con su código y versión (revisión de diseño, obs. 12). Cada formato base está una
  // sola vez en la empresa, así que no hace falta numerar copias.
  const formatosOrdenados = useMemo(
    () =>
      [...copia.formatos]
        .sort((a, b) => a.plantilla.nombre.localeCompare(b.plantilla.nombre, 'es'))
        .map((x) => ({
          x,
          etiqueta: [x.plantilla.nombre, x.version.codigo_formato, x.version.version_formato && `versión ${x.version.version_formato}`].filter(Boolean).join(' · '),
        })),
    [copia.formatos],
  )

  const bombas = formatosOrdenados.filter(({ x }) => esBombaIncendio(x.plantilla.nombre))

  async function crear(e?: FormEvent) {
    e?.preventDefault()
    setError(null)
    if (!f) return setError('Elige el formato.')
    const activo = f.plantilla.aplica_a === 'activo' ? copia.activos.find((a) => a.id === activoId) : null
    if (f.plantilla.aplica_a === 'activo' && !activo) return setError('Elige el activo que vas a inspeccionar.')
    const sedeFinal = sede || copia.sedes[0]?.id || ''
    if (!activo && !sedeFinal) return setError('Elige la sede.')
    const tipo = activo ? copia.tipos.find((t) => t.id === activo.tipo_id) : null
    const ahora = new Date().toISOString()
    const b: Borrador = {
      id: crypto.randomUUID(),
      cuenta,
      empresa_id: copia.empresa_id,
      plantilla_id: f.plantilla.id,
      version_id: f.version.id,
      nombre_formato: f.plantilla.nombre,
      receta: f.version.receta,
      sede_id: activo ? activo.sede_id : sedeFinal,
      unidad_id: activo ? activo.unidad_id : unidad || null,
      ubicacion_id: activo ? activo.ubicacion_id : ubicacion || null,
      activo_id: activo?.id ?? null,
      activo_foto: activo
        ? { codigo: activo.codigo, numero: activo.numero, subtipo: activo.subtipo, datos: activo.datos, dotacion: activo.dotacion, tipo: tipo?.nombre ?? '' }
        : null,
      // Los puntos con valor por defecto (IPF: objetivo de la inspección) ya vienen escritos; se pueden cambiar.
      respuestas: Object.fromEntries(todosLosPuntos(f.version.receta).filter((x) => x.punto.valor_defecto && !x.seccion.repetible).map((x) => [x.punto.clave, { valor: x.punto.valor_defecto! }])),
      // Botiquín (03/12/2026): la inspección empieza con la lista de medicamentos del botiquín.
      filas: activo && f.version.receta.secciones.some((x) => x.repetible?.botiquin)
        ? Object.fromEntries(f.version.receta.secciones.filter((x) => x.repetible?.botiquin)
            .map((x) => [x.clave, (copia.insumos ?? []).filter((y) => y.activo_id === activo.id).sort((p, q) => p.orden - q.orden).map(filaDeInsumo)]))
        : {},
      observacion: '',
      fecha: hoyLocal(),
      iniciada_en: ahora,
      fotos: [],
      firmantes: [],
      mi_firma: null,
      actualizado_en: ahora,
    }
    try {
      await guardarBorrador(b)
      ir(`/inspecciones/llenar/${b.id}`)
    } catch (err) {
      setError((err as Error).message)
    }
  }

  // Con un equipo ya elegido (desde la pantalla de extintores), la inspección empieza sola.
  useEffect(() => {
    if ((preset?.activo && copia.activos.some((x) => x.id === preset.activo)) || (preset && f && esInspeccionDirecta(f.version.receta))) void crear()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <form className="form subform" onSubmit={crear} noValidate>
      <label className="field">
        <span>Formato</span>
        {/* Motobomba y electrobomba son un solo ítem, «Inspección de bomba»; dentro se elige el tipo (09/11/2026). */}
        <select value={f && esBombaIncendio(f.plantilla.nombre) ? 'bombas' : formatoId} onChange={(e) => (setFormatoId(e.target.value === 'bombas' ? (bombas[0]?.x.plantilla.id ?? '') : e.target.value), setActivoId(''))}>
          {formatosOrdenados.filter(({ x }) => !esBombaIncendio(x.plantilla.nombre)).map(({ x, etiqueta }) => (
            <option key={x.plantilla.id} value={x.plantilla.id}>
              {etiqueta}
            </option>
          ))}
          {bombas.length > 0 && <option value="bombas">Inspección de bomba</option>}
        </select>
      </label>
      {f && esBombaIncendio(f.plantilla.nombre) && (
        <label className="field">
          <span>Tipo de bomba</span>
          <select value={formatoId} onChange={(e) => (setFormatoId(e.target.value), setActivoId(''))}>
            {bombas.map(({ x }) => <option key={x.plantilla.id} value={x.plantilla.id}>{/electro/i.test(x.plantilla.nombre) ? 'Electrobomba' : 'Motobomba'}</option>)}
          </select>
        </label>
      )}
      {f?.plantilla.aplica_a === 'activo' ? (
        <div className="fila2">
          <label className="field">
            <span>Buscar por código</span>
            {/* Se completa y predice al escribir (lista de códigos que coinciden); al elegir un código exacto, queda elegido el activo. */}
            <input type="search" value={buscar} list="codigos-activos" autoComplete="off" placeholder="Ej.: EXT-001"
              onChange={(e) => {
                setBuscar(e.target.value)
                const exacto = deTipo.find((a) => a.codigo.toLowerCase() === e.target.value.trim().toLowerCase())
                if (exacto) setActivoId(exacto.id)
              }} />
            <datalist id="codigos-activos">
              {filtrados.slice(0, 30).map((a) => (
                <option key={a.id} value={a.codigo}>{a.ubicacion_id ? (copia.ubicaciones.find((u) => u.id === a.ubicacion_id)?.nombre ?? '') : ''}</option>
              ))}
            </datalist>
          </label>
          <label className="field">
            <span>Activo</span>
            <select value={activoId} onChange={(e) => setActivoId(e.target.value)}>
              <option value="">— Elige ({deTipo.length}) —</option>
              {filtrados.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.codigo}
                  {a.ubicacion_id ? ` · ${copia.ubicaciones.find((u) => u.id === a.ubicacion_id)?.nombre ?? ''}` : ''}
                </option>
              ))}
            </select>
            {!deTipo.length && <small className="ayuda">No hay activos de este tipo en este equipo.</small>}
          </label>
        </div>
      ) : (
        <div className="fila3">
          <label className="field">
            <span>Sede</span>
            <select value={sede} onChange={(e) => (setSede(e.target.value), setUbicacion(''))}>
              <option value="">— Elige —</option>
              {copia.sedes.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nombre}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>
              Área <em className="opcional">(opcional)</em>
            </span>
            <select value={unidad} onChange={(e) => setUnidad(e.target.value)}>
              <option value="">— Sin área —</option>
              {unidades.map((u) => (
                <option key={u.id} value={u.id}>
                  {'  '.repeat(u.profundidad)}
                  {NOMBRE_NIVEL[u.nivel as Nivel] ?? u.nivel}: {u.nombre}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>
              Ubicación <em className="opcional">(opcional)</em>
            </span>
            <select value={ubicacion} onChange={(e) => setUbicacion(e.target.value)}>
              <option value="">— Sin ubicación —</option>
              {ubicaciones.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.nombre}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      <Aviso>{error}</Aviso>
      <div className="acciones">
        <button className="btn" type="submit">
          Empezar
        </button>
        <button className="btn-link" type="button" onClick={onCancelar}>
          Cancelar
        </button>
      </div>
    </form>
  )
}
