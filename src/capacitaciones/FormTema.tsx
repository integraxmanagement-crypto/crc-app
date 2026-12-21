import { ArrowDown, ArrowUp, Plus, Save, Trash2, Video } from 'lucide-react'
import { type FormEvent, useEffect, useMemo, useState } from 'react'
import { leerUnidades } from '../areas'
import { Aviso, Seccion } from '../empresas/campos'
import { ordenarUnidades } from '../inspecciones/ayudas'
import { ir } from '../ruta'
import type { Perfil } from '../sesion'
import type { Unidad } from '../usuarios/datos'
import {
  type Alcance, type DatosTema, type Grupo, type Opcion, type Pregunta, ROL_ADICIONAL, type RolAdicional, TIPO_PREGUNTA, type TipoPregunta,
  guardarGrupo, guardarTema, leerGrupos, leerTema,
} from './datos'

// Pregunta mientras se edita: «unir» se arma por pares y «opción múltiple» marca las correctas en cada opción.
type Par = { izq: string; der: string }
type Edicion = {
  llave: number
  tipo: TipoPregunta
  enunciado: string
  puntaje: string
  opcional: boolean
  opciones: (Opcion & { correcta: boolean })[]
  verdadero: boolean | null
  pares: Par[]
}

let siguiente = 1
const nueva = (tipo: TipoPregunta): Edicion => ({
  llave: siguiente++, tipo, enunciado: '', puntaje: tipo === 'libre' ? '4' : '2', opcional: false,
  opciones: [{ id: 'a', texto: '', correcta: false }, { id: 'b', texto: '', correcta: false }],
  verdadero: null, pares: [{ izq: '', der: '' }, { izq: '', der: '' }],
})
const LETRAS = 'abcdefghij'

function desdeServidor(p: Pregunta): Edicion {
  const e = nueva(p.tipo)
  e.enunciado = p.enunciado
  e.opcional = p.opcional
  e.puntaje = p.opcional ? '0' : String(p.puntaje)
  if (p.tipo === 'vf') e.verdadero = p.clave === true
  if (p.tipo === 'multiple' && Array.isArray(p.opciones)) {
    const correctas = Array.isArray(p.clave) ? p.clave : []
    e.opciones = p.opciones.map((o) => ({ ...o, correcta: correctas.includes(o.id) }))
  }
  if (p.tipo === 'unir' && p.opciones && !Array.isArray(p.opciones)) {
    const clave = (p.clave ?? {}) as Record<string, string>
    const der = p.opciones.derecha
    e.pares = p.opciones.izquierda.map((i) => ({ izq: i.texto, der: der.find((d) => d.id === clave[i.id])?.texto ?? '' }))
  }
  return e
}

function haciaServidor(e: Edicion): Pregunta {
  const base = { tipo: e.tipo, enunciado: e.enunciado.trim(), opcional: e.opcional, puntaje: e.opcional ? 0 : Number(e.puntaje.replace(',', '.')) || 0 }
  if (e.tipo === 'vf') return { ...base, opciones: null, clave: e.verdadero }
  if (e.tipo === 'multiple')
    return { ...base, opciones: e.opciones.map(({ id, texto }) => ({ id, texto: texto.trim() })), clave: e.opciones.filter((o) => o.correcta).map((o) => o.id) }
  if (e.tipo === 'unir')
    return {
      ...base,
      opciones: { izquierda: e.pares.map((p, i) => ({ id: `i${i + 1}`, texto: p.izq.trim() })), derecha: e.pares.map((p, i) => ({ id: `d${i + 1}`, texto: p.der.trim() })) },
      clave: Object.fromEntries(e.pares.map((_, i) => [`i${i + 1}`, `d${i + 1}`])),
    }
  return { ...base, opciones: null, clave: null }
}

/** Crear (id null) o editar un tema con su evaluación (pedido del dueño, 30/11/2026). */
export function FormTema({ id, perfil, online, anioInicial }: { id: string | null; perfil: Perfil; online: boolean; anioInicial?: number }) {
  const general = perfil.rolCodigo === 'admin_empresa'
  const [grupos, setGrupos] = useState<Grupo[]>([])
  const [unidades, setUnidades] = useState<Unidad[]>([])
  const [cargando, setCargando] = useState(true)
  const [bloqueado, setBloqueado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)

  const [titulo, setTitulo] = useState('')
  const [anio, setAnio] = useState(anioInicial ?? new Date().getFullYear())
  const [descripcion, setDescripcion] = useState('')
  const [grupo, setGrupo] = useState('')
  const [sede, setSede] = useState<string>(general ? '' : (perfil.sedes[0]?.id ?? ''))
  const [conVideo, setConVideo] = useState(false)
  const [url, setUrl] = useState('')
  const [obligatorio, setObligatorio] = useState(true)
  const [minima, setMinima] = useState('14')
  const [renueva, setRenueva] = useState(false)
  const [meses, setMeses] = useState('12')
  const [alcance, setAlcance] = useState<Alcance['tipo']>('todos')
  const [roles, setRoles] = useState<RolAdicional[]>([])
  const [areas, setAreas] = useState<string[]>([])
  const [preguntas, setPreguntas] = useState<Edicion[]>([])
  const [grupoNuevo, setGrupoNuevo] = useState<string | null>(null)

  useEffect(() => {
    if (!online || !perfil.empresaId) return
    let vivo = true
    Promise.all([leerGrupos(), leerUnidades(perfil.empresaId), id ? leerTema(id) : Promise.resolve(null)]).then(
      ([g, u, t]) => {
        if (!vivo) return
        setGrupos(g)
        setUnidades(u)
        if (t) {
          const x = t.tema
          setTitulo(x.titulo)
          setAnio(x.anio)
          setDescripcion(x.descripcion ?? '')
          setGrupo(x.grupo_id)
          setSede(x.sede_id ?? '')
          setConVideo(x.con_video)
          setUrl(x.video_url ?? '')
          setObligatorio(x.obligatorio)
          setMinima(String(Number(x.nota_minima)))
          setRenueva(x.vigencia_meses !== null)
          setMeses(String(x.vigencia_meses ?? 12))
          setAlcance(x.alcance_tipo)
          setRoles(x.alcance_roles)
          setAreas(x.alcance_areas)
          setPreguntas(t.preguntas.map(desdeServidor))
          setBloqueado(t.conIntentos)
        } else {
          setGrupo(g.find((x) => x.vigente)?.id ?? '')
        }
        setCargando(false)
      },
      (e) => vivo && (setError((e as Error).message), setCargando(false)),
    )
    return () => {
      vivo = false
    }
  }, [id, online, perfil.empresaId])

  const arbol = useMemo(() => ordenarUnidades(unidades.filter((u) => u.vigente || areas.includes(u.id))), [unidades, areas])
  const total = Math.round(100 * preguntas.reduce((s, p) => s + (p.opcional ? 0 : Number(p.puntaje.replace(',', '.')) || 0), 0)) / 100
  // La nota es de 0 a 20: la evaluación tiene que sumar 20 puntos (pedido del dueño, 01/12/2026). Si no, solo se guarda como borrador.
  const sumaCompleta = total === 20
  const [confirmarBorrador, setConfirmarBorrador] = useState(false)
  const [confirmarRecalificar, setConfirmarRecalificar] = useState(false)
  const puntos = (n: number) => n.toLocaleString('es-PE', { maximumFractionDigits: 2 })

  const cambiar = (llave: number, cambio: Partial<Edicion>) => setPreguntas((ps) => ps.map((p) => (p.llave === llave ? { ...p, ...cambio } : p)))
  const mover = (i: number, d: -1 | 1) =>
    setPreguntas((ps) => {
      const j = i + d
      if (j < 0 || j >= ps.length) return ps
      const copia = [...ps]
      ;[copia[i], copia[j]] = [copia[j], copia[i]]
      return copia
    })

  async function crearGrupo() {
    const nombre = (grupoNuevo ?? '').trim()
    if (nombre.length < 2) return setError('Escribe el nombre del grupo nuevo (al menos 2 letras).')
    try {
      const nuevoId = await guardarGrupo(null, nombre)
      setGrupos(await leerGrupos())
      setGrupo(nuevoId)
      setGrupoNuevo(null)
      setError(null)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  async function guardar(ev: FormEvent) {
    ev.preventDefault()
    if (!general && !sede) return setError('Elige la sede del tema.')
    if (!sumaCompleta && !confirmarBorrador) {
      setConfirmarBorrador(true)
      return
    }
    // Con intentos: al guardar se vuelve a calificar a todos con lo corregido (pedido del dueño, 01/12/2026). Se avisa antes.
    if (bloqueado && !confirmarRecalificar) {
      setConfirmarRecalificar(true)
      return
    }
    const datos: DatosTema = {
      titulo, anio, descripcion, grupo_id: grupo, sede_id: sede || null, con_video: conVideo, video_url: conVideo ? url.trim() : '',
      obligatorio, nota_minima: Number(minima.replace(',', '.')), vigencia_meses: renueva ? Number(meses) : null,
      alcance: alcance === 'roles' ? { tipo: 'roles', roles } : alcance === 'areas' ? { tipo: 'areas', areas } : { tipo: 'todos' },
      preguntas: preguntas.map(haciaServidor),
    }
    setGuardando(true)
    setError(null)
    try {
      await guardarTema(id, datos)
      ir('/capacitaciones/temas')
    } catch (e) {
      setError((e as Error).message)
      setGuardando(false)
    }
  }

  if (!online) return <p className="nota">Para crear o editar temas necesitas señal.</p>
  if (cargando) return <p className="nota">Cargando…</p>

  return (
    <form className="detalle cap-form" onSubmit={guardar} noValidate>
      <header className="detalle-cab">
        <button className="btn-link" type="button" onClick={() => ir('/capacitaciones/temas')}>
          ← Capacitaciones
        </button>
        <h1>{id ? 'Editar tema' : 'Nuevo tema'}</h1>
        <p>Arma el tema y su evaluación. Nace inactivo: cuando esté listo, lánzalo desde la lista de temas.</p>
      </header>

      <Seccion titulo="1. El tema">
        <label className="field">
          <span>Título</span>
          <input value={titulo} maxLength={120} onChange={(e) => setTitulo(e.target.value)} placeholder="Ej.: Uso de extintores" required />
        </label>
        <label className="field">
          <span>Año</span>
          <select value={anio} onChange={(e) => setAnio(Number(e.target.value))}>
            {[...new Set([anio, new Date().getFullYear() - 1, new Date().getFullYear(), new Date().getFullYear() + 1, new Date().getFullYear() + 2])].sort().map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Descripción (opcional)</span>
          <textarea value={descripcion} maxLength={1000} rows={2} onChange={(e) => setDescripcion(e.target.value)} />
        </label>
        <label className="field">
          <span>Grupo</span>
          <select value={grupo} onChange={(e) => (e.target.value === '+' ? setGrupoNuevo('') : setGrupo(e.target.value))}>
            {grupos.filter((g) => g.vigente || g.id === grupo).map((g) => (
              <option key={g.id} value={g.id}>{g.nombre}</option>
            ))}
            <option value="+">+ Crear un grupo nuevo…</option>
          </select>
        </label>
        {grupoNuevo !== null && (
          <div className="cap-fila">
            <label className="field">
              <span>Nombre del grupo nuevo</span>
              <input value={grupoNuevo} maxLength={60} autoFocus onChange={(e) => setGrupoNuevo(e.target.value)} placeholder="Ej.: Trabajos en altura" />
            </label>
            <button className="btn-sec" type="button" onClick={() => void crearGrupo()}>Crear grupo</button>
            <button className="btn-link" type="button" onClick={() => setGrupoNuevo(null)}>Cancelar</button>
          </div>
        )}
        <label className="field">
          <span>Dónde aplica</span>
          <select value={sede} onChange={(e) => setSede(e.target.value)}>
            {general && <option value="">Toda la empresa</option>}
            {perfil.sedes.map((s) => (
              <option key={s.id} value={s.id}>Solo la sede {s.nombre}</option>
            ))}
          </select>
        </label>
      </Seccion>

      <Seccion titulo="2. Capacitación">
        <label className="check-linea">
          <input type="radio" name="tipo-tema" checked={!conVideo} onChange={() => setConVideo(false)} /> Solo evaluación
        </label>
        <label className="check-linea">
          <input type="radio" name="tipo-tema" checked={conVideo} onChange={() => setConVideo(true)} /> Evaluación con video o enlace de capacitación
        </label>
        {conVideo && (
          <label className="field">
            <span><Video size={14} aria-hidden="true" /> Enlace del video (YouTube u otra plataforma)</span>
            <input type="url" inputMode="url" value={url} maxLength={500} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" />
            <small className="ayuda">La persona tendrá que abrir este enlace antes de que se le habilite el examen.</small>
          </label>
        )}
      </Seccion>

      <Seccion titulo="3. A quién aplica">
        <label className="check-linea">
          <input type="radio" name="alcance" checked={alcance === 'todos'} onChange={() => setAlcance('todos')} /> Todos los trabajadores
        </label>
        <label className="check-linea">
          <input type="radio" name="alcance" checked={alcance === 'roles'} onChange={() => setAlcance('roles')} /> Roles adicionales
        </label>
        {alcance === 'roles' && (
          <fieldset className="cap-sangria">
            <legend className="solo-lectores">Roles adicionales</legend>
            {(Object.keys(ROL_ADICIONAL) as RolAdicional[]).map((r) => (
              <label key={r} className="check-linea">
                <input type="checkbox" checked={roles.includes(r)} onChange={(e) => setRoles(e.target.checked ? [...roles, r] : roles.filter((x) => x !== r))} /> {ROL_ADICIONAL[r]}
              </label>
            ))}
          </fieldset>
        )}
        <label className="check-linea">
          <input type="radio" name="alcance" checked={alcance === 'areas'} onChange={() => setAlcance('areas')} /> Una o varias áreas (incluye sus subáreas)
        </label>
        {alcance === 'areas' && (
          <fieldset className="cap-sangria cap-areas">
            <legend className="solo-lectores">Áreas</legend>
            {arbol.map((u) => (
              <label key={u.id} className="check-linea" style={{ paddingLeft: `${u.profundidad * 1.25}rem` }}>
                <input type="checkbox" checked={areas.includes(u.id)} onChange={(e) => setAreas(e.target.checked ? [...areas, u.id] : areas.filter((x) => x !== u.id))} /> {u.nombre}
              </label>
            ))}
            {!arbol.length && <p className="nota">La empresa todavía no tiene áreas registradas.</p>}
          </fieldset>
        )}
        <div className="cap-fila">
          <label className="check-linea">
            <input type="radio" name="obligatorio" checked={obligatorio} onChange={() => setObligatorio(true)} /> Obligatorio
          </label>
          <label className="check-linea">
            <input type="radio" name="obligatorio" checked={!obligatorio} onChange={() => setObligatorio(false)} /> Opcional (no cuenta en el indicador)
          </label>
        </div>
      </Seccion>

      <Seccion titulo="4. Aprobación y vigencia">
        <label className="field cap-corto">
          <span>Nota mínima para aprobar (de 0 a 20)</span>
          <input type="text" inputMode="decimal" value={minima} maxLength={4} onChange={(e) => setMinima(e.target.value)} />
        </label>
        <label className="check-linea">
          <input type="radio" name="vigencia" checked={!renueva} onChange={() => setRenueva(false)} /> Se aprueba una sola vez
        </label>
        <label className="check-linea">
          <input type="radio" name="vigencia" checked={renueva} onChange={() => setRenueva(true)} /> Se renueva cada
          <input className="cap-meses" type="text" inputMode="numeric" value={meses} maxLength={3} aria-label="Meses" disabled={!renueva} onChange={(e) => setMeses(e.target.value.replace(/\D/g, ''))} /> meses
        </label>
        <p className="nota">Intentos libres: si no llega a la nota mínima puede volver a darlo, y cuenta su mejor nota.</p>
      </Seccion>

      <Seccion titulo={`5. Evaluación · ${preguntas.length} ${preguntas.length === 1 ? 'pregunta' : 'preguntas'}`}>
        <p className={`cap-suma ${sumaCompleta ? 'cap-suma-ok' : 'cap-suma-falta'}`} role="status">
          Suma de puntajes: <b>{puntos(total)} de 20</b>
          {sumaCompleta ? ' · lista para lanzar' : total < 20 ? ` · faltan ${puntos(20 - total)}` : ` · sobran ${puntos(total - 20)}`}
        </p>
        {bloqueado && (
          <p className="cap-aviso" role="note">
            Ya hay personas que dieron este examen. Puedes <b>corregir</b> los textos de las preguntas y opciones, cuál es la respuesta correcta, los puntajes y la nota mínima: al guardar se vuelven a calificar todos los intentos con lo corregido. No se pueden agregar, quitar ni reordenar preguntas u opciones, ni cambiar si una pregunta es opcional. Si necesitas otro examen, crea un tema nuevo.
          </p>
        )}
        <ol className="cap-preguntas">
          {preguntas.map((p, i) => (
            <li key={p.llave} className="cap-pregunta">
              <fieldset>
                <legend>Pregunta {i + 1} · {TIPO_PREGUNTA[p.tipo]}</legend>
                <label className="field">
                  <span>Enunciado</span>
                  <textarea value={p.enunciado} maxLength={1000} rows={2} onChange={(e) => cambiar(p.llave, { enunciado: e.target.value })} />
                </label>
                {p.tipo === 'vf' && (
                  <div className="cap-fila" role="radiogroup" aria-label="Respuesta correcta">
                    <span>Respuesta correcta:</span>
                    <label className="check-linea"><input type="radio" name={`vf-${p.llave}`} checked={p.verdadero === true} onChange={() => cambiar(p.llave, { verdadero: true })} /> Verdadero</label>
                    <label className="check-linea"><input type="radio" name={`vf-${p.llave}`} checked={p.verdadero === false} onChange={() => cambiar(p.llave, { verdadero: false })} /> Falso</label>
                  </div>
                )}
                {p.tipo === 'multiple' && (
                  <div className="cap-opciones">
                    <small className="ayuda">Marca la o las respuestas correctas. Para sumar puntos hay que marcar exactamente las correctas.</small>
                    {p.opciones.map((o, k) => (
                      <div key={o.id} className="cap-opcion">
                        <input type="checkbox" aria-label={`Opción ${k + 1} es correcta`} checked={o.correcta}
                          onChange={(e) => cambiar(p.llave, { opciones: p.opciones.map((x) => (x.id === o.id ? { ...x, correcta: e.target.checked } : x)) })} />
                        <input type="text" aria-label={`Texto de la opción ${k + 1}`} value={o.texto} maxLength={300} placeholder={`Opción ${k + 1}`}
                          onChange={(e) => cambiar(p.llave, { opciones: p.opciones.map((x) => (x.id === o.id ? { ...x, texto: e.target.value } : x)) })} />
                        {p.opciones.length > 2 && (
                          <button type="button" className="btn-icono" disabled={bloqueado} aria-label={`Quitar la opción ${k + 1}`} onClick={() => cambiar(p.llave, { opciones: p.opciones.filter((x) => x.id !== o.id) })}>
                            <Trash2 size={16} aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    ))}
                    {p.opciones.length < 10 && !bloqueado && (
                      <button type="button" className="btn-link" onClick={() => cambiar(p.llave, { opciones: [...p.opciones, { id: LETRAS.split('').find((l) => !p.opciones.some((o) => o.id === l)) ?? String(Date.now()), texto: '', correcta: false }] })}>
                        <Plus size={14} aria-hidden="true" /> Agregar opción
                      </button>
                    )}
                  </div>
                )}
                {p.tipo === 'unir' && (
                  <div className="cap-opciones">
                    <small className="ayuda">Escribe cada par correcto. En el examen, la columna derecha saldrá desordenada.</small>
                    {p.pares.map((par, k) => (
                      <div key={k} className="cap-opcion">
                        <input type="text" aria-label={`Par ${k + 1}, izquierda`} value={par.izq} maxLength={300} placeholder="Izquierda"
                          onChange={(e) => cambiar(p.llave, { pares: p.pares.map((x, j) => (j === k ? { ...x, izq: e.target.value } : x)) })} />
                        <span aria-hidden="true">↔</span>
                        <input type="text" aria-label={`Par ${k + 1}, derecha`} value={par.der} maxLength={300} placeholder="Derecha"
                          onChange={(e) => cambiar(p.llave, { pares: p.pares.map((x, j) => (j === k ? { ...x, der: e.target.value } : x)) })} />
                        {p.pares.length > 2 && (
                          <button type="button" className="btn-icono" disabled={bloqueado} aria-label={`Quitar el par ${k + 1}`} onClick={() => cambiar(p.llave, { pares: p.pares.filter((_, j) => j !== k) })}>
                            <Trash2 size={16} aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    ))}
                    {p.pares.length < 10 && !bloqueado && (
                      <button type="button" className="btn-link" onClick={() => cambiar(p.llave, { pares: [...p.pares, { izq: '', der: '' }] })}>
                        <Plus size={14} aria-hidden="true" /> Agregar par
                      </button>
                    )}
                  </div>
                )}
                {p.tipo === 'libre' && <small className="ayuda">La respuesta la escribe la persona y la califica después un administrador o gestor.</small>}
                <div className="cap-fila">
                  <label className="field cap-corto">
                    <span>Puntaje</span>
                    <input type="text" inputMode="decimal" value={p.opcional ? '0' : p.puntaje} maxLength={5} disabled={p.opcional} onChange={(e) => (cambiar(p.llave, { puntaje: e.target.value }), setConfirmarBorrador(false))} />
                  </label>
                  {p.tipo === 'unir' && !p.opcional && (
                    <small className="ayuda">
                      El puntaje se reparte entre los {p.pares.length} pares: cada par bien unido vale {puntos((Number(p.puntaje.replace(',', '.')) || 0) / p.pares.length)}{' '}
                      {(Number(p.puntaje.replace(',', '.')) || 0) / p.pares.length === 1 ? 'punto' : 'puntos'}.
                    </small>
                  )}
                  <label className="check-linea">
                    <input type="checkbox" checked={p.opcional} disabled={bloqueado} onChange={(e) => cambiar(p.llave, { opcional: e.target.checked })} /> Opcional: no se evalúa (sirve para mejora)
                  </label>
                </div>
                <div className="cap-fila cap-mover">
                  <button type="button" className="btn-icono" aria-label="Subir pregunta" disabled={bloqueado || i === 0} onClick={() => mover(i, -1)}><ArrowUp size={16} aria-hidden="true" /></button>
                  <button type="button" className="btn-icono" aria-label="Bajar pregunta" disabled={bloqueado || i === preguntas.length - 1} onClick={() => mover(i, 1)}><ArrowDown size={16} aria-hidden="true" /></button>
                  <button type="button" className="btn-link peligro" disabled={bloqueado} onClick={() => setPreguntas((ps) => ps.filter((x) => x.llave !== p.llave))}>
                    <Trash2 size={14} aria-hidden="true" /> Quitar pregunta
                  </button>
                </div>
              </fieldset>
            </li>
          ))}
        </ol>
        {!bloqueado && (
          <div className="cap-agregar" role="group" aria-label="Agregar pregunta">
            <span>Agregar pregunta:</span>
            {(Object.keys(TIPO_PREGUNTA) as TipoPregunta[]).map((t) => (
              <button key={t} type="button" className="btn-sec" onClick={() => setPreguntas((ps) => [...ps, nueva(t)])}>
                <Plus size={14} aria-hidden="true" /> {TIPO_PREGUNTA[t]}
              </button>
            ))}
          </div>
        )}
      </Seccion>

      <Aviso>{error}</Aviso>
      {confirmarRecalificar && (
        <p className="cap-aviso" role="alert">
          Al guardar se volverán a calificar <b>todos los intentos</b> ya enviados con estas preguntas, respuestas correctas, puntajes y nota mínima.
          Algunas personas pueden pasar de aprobado a desaprobado o al revés. Las respuestas libres ya calificadas conservan su proporción.
        </p>
      )}
      {confirmarBorrador && !sumaCompleta && (
        <p className="cap-aviso" role="alert">
          La evaluación suma {puntos(total)} puntos y la nota es sobre 20: {total < 20 ? `faltan ${puntos(20 - total)}` : `sobran ${puntos(total - 20)}`}. Puedes guardarlo como <b>borrador</b>{' '}
          (queda inactivo) para completarlo o revisarlo después, pero no se podrá lanzar hasta que sume 20.
        </p>
      )}
      <div className="acciones">
        <button className="btn" type="submit" disabled={guardando}>
          <Save size={18} aria-hidden="true" /> {guardando ? 'Guardando…' : confirmarBorrador && !sumaCompleta ? 'Guardar como borrador' : confirmarRecalificar ? 'Sí, guardar y recalificar' : 'Guardar tema'}
        </button>
        {confirmarBorrador && !sumaCompleta && (
          <button className="btn-sec" type="button" onClick={() => setConfirmarBorrador(false)}>
            Seguir editando
          </button>
        )}
        <button className="btn-link" type="button" onClick={() => ir('/capacitaciones/temas')}>Cancelar</button>
      </div>
    </form>
  )
}
