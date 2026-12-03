import { Download, FileText, Globe, Lock, Pencil, Plus, QrCode, Settings, Tags, Trash2, Users } from 'lucide-react'
import { codigoRolPropio, ETIQUETAS, leerRolesPropios, type RolPropio } from '../usuarios/datos'
import { type FormEvent, useCallback, useEffect, useMemo, useState } from 'react'
import { Aviso, Campo, Seccion } from '../empresas/campos'
import { Ventana } from '../inspecciones/Ventana'
import type { Perfil } from '../sesion'
import './documentos.css'
import {
  type Acceso, type Clase, type DatosDocumento, type Documento, type Gestor, GRUPOS_CUENTA, MAXIMO_BYTES, borrarClase, darEdicion, descargarPdf,
  direccionQr, eliminarDocumento, estadoVencimiento, fechaPeru, guardarClase, guardarDocumento, hoyLima, leerClases, leerDocumentos,
  leerGestores, miAcceso, tokenQr,
} from './datos'

/** Quiénes ven Documentos (igual que la base de datos, app.doc_veo). */
export const veDocumentos = (p: Perfil) => ['admin_empresa', 'admin_sede', 'gestor'].includes(p.rolCodigo ?? '')

const TEXTO_VENCE = { no_aplica: 'No aplica', vigente: '', por_vencer: 'Por vencer', vencido: 'Vencido' } as const

/** Grupos con los que se puede compartir (03/12/2026): tipos de cuenta, roles de siempre y roles propios de la empresa. */
export function gruposDe(roles: RolPropio[]) {
  return [
    ...GRUPOS_CUENTA.map((g) => ({ codigo: g.codigo as string, titulo: g.titulo as string })),
    ...ETIQUETAS.map((e) => ({ codigo: e.codigo as string, titulo: e.titulo as string })),
    ...roles.map((r) => ({ codigo: codigoRolPropio(r.id), titulo: r.nombre })),
  ]
}

/**
 * Documentos (pedido del dueño, 01/12/2026), debajo de «Equipo de SST». Lista de documentos aprobados de la empresa.
 * La ven el administrador general, los administradores de sede y los gestores. Edita el administrador general y los
 * gestores a los que él da permiso con el engranaje. Cada documento puede ser público: se ve (sin descargar) desde el QR general.
 */
export function Documentos({ perfil, online }: { perfil: Perfil; online: boolean }) {
  const [acceso, setAcceso] = useState<Acceso | null>(null)
  const [docs, setDocs] = useState<Documento[] | null>(null)
  const [clases, setClases] = useState<Clase[]>([])
  const [error, setError] = useState<string | null>(null)
  const [ok, setOk] = useState<string | null>(null)
  const [buscar, setBuscar] = useState('')
  const [filtroClase, setFiltroClase] = useState('')
  const [abierto, setAbierto] = useState<Documento | null>(null)
  const [editando, setEditando] = useState<Documento | 'nuevo' | null>(null)
  const [ventana, setVentana] = useState<'clases' | 'permisos' | 'qr' | null>(null)
  const [roles, setRoles] = useState<RolPropio[]>([])

  const cargar = useCallback(() => {
    Promise.all([miAcceso(), leerDocumentos(), leerClases()]).then(
      ([a, d, c]) => (setAcceso(a), setDocs(d), setClases(c), setError(null)),
      (e) => setError((e as Error).message),
    )
    if (perfil.empresaId) leerRolesPropios(perfil.empresaId).then(setRoles, () => {})
  }, [perfil.empresaId])
  useEffect(() => {
    if (online) cargar() // eslint-disable-line react-hooks/set-state-in-effect
  }, [online, cargar])

  const nombreClase = useMemo(() => {
    const m = new Map(clases.map((c) => [c.id, c.nombre]))
    return (id: string) => m.get(id) ?? '—'
  }, [clases])
  const grupos = useMemo(() => gruposDe(roles), [roles])
  const nombresGrupos = (codigos: string[]) => codigos.map((c) => grupos.find((g) => g.codigo === c)?.titulo ?? 'Rol').join(', ')
  const visibles = useMemo(() => {
    const t = buscar.trim().toLowerCase()
    return (docs ?? []).filter(
      (d) => (!filtroClase || d.clase_id === filtroClase) && (!t || `${d.codigo} ${d.nombre}`.toLowerCase().includes(t)),
    )
  }, [docs, buscar, filtroClase])
  const edito = acceso?.edito ?? false

  function listo(texto: string) {
    setOk(texto)
    setEditando(null)
    setAbierto(null)
    cargar()
  }

  return (
    <div className="detalle documentos">
      <header className="detalle-cab">
        <h1>
          <FileText size={26} aria-hidden="true" /> Documentos
        </h1>
        <p>
          Documentos aprobados de la empresa. {edito ? 'Puedes agregarlos, actualizarlos y eliminarlos.' : 'Puedes verlos y descargarlos en PDF.'}{' '}
          Los públicos se pueden ver, sin descargar, desde el código QR general.
        </p>
      </header>
      {!online ? (
        <p className="nota">Documentos necesita señal.</p>
      ) : (
        <Seccion
          titulo="Documentos aprobados"
          accion={
            <div className="doc-acciones">
              <button className="btn-sec" type="button" onClick={() => setVentana('qr')}>
                <QrCode size={16} aria-hidden="true" /> Código QR
              </button>
              {edito && (
                <button className="btn-sec" type="button" onClick={() => setVentana('clases')}>
                  <Tags size={16} aria-hidden="true" /> Clases
                </button>
              )}
              {acceso?.general && (
                <button className="btn-sec doc-engranaje" type="button" onClick={() => setVentana('permisos')} aria-label="Quién puede editar" title="Quién puede editar">
                  <Settings size={18} aria-hidden="true" />
                </button>
              )}
              {edito && (
                <button className="btn" type="button" onClick={() => (setOk(null), setEditando('nuevo'))}>
                  <Plus size={18} aria-hidden="true" /> Agregar documento
                </button>
              )}
            </div>
          }
        >
          <Aviso>{error}</Aviso>
          <Aviso tipo="ok">{ok}</Aviso>
          {docs === null ? (
            !error && <p className="nota">Cargando…</p>
          ) : !docs.length ? (
            <p className="nota">
              Todavía no hay documentos.{' '}
              {edito && (clases.length ? 'Agrega el primero con «Agregar documento».' : 'Primero crea las clases (procedimiento, instructivo, manual…) con «Clases».')}
            </p>
          ) : (
            <>
              <div className="doc-filtros">
                <label className="field">
                  <span>Buscar</span>
                  <input type="search" value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Código o nombre" />
                </label>
                <label className="field">
                  <span>Clase</span>
                  <select value={filtroClase} onChange={(e) => setFiltroClase(e.target.value)}>
                    <option value="">Todas</option>
                    {clases.map((c) => (
                      <option key={c.id} value={c.id}>{c.nombre}</option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="tabla-scroll">
                <table className="tabla doc-tabla">
                  <thead>
                    <tr>
                      <th>Código</th>
                      <th>Nombre del documento</th>
                      <th>Versión</th>
                      <th>Fecha de aprobación</th>
                      <th>Vencimiento</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibles.map((d) => {
                      const v = estadoVencimiento(d.vence_el)
                      return (
                        <tr key={d.id}>
                          <td className="doc-codigo">{d.codigo}</td>
                          <td>
                            <button className="btn-link doc-abrir" type="button" onClick={() => (setOk(null), setAbierto(d))}>
                              {d.nombre}
                            </button>
                            <small className="doc-sub">
                              {nombreClase(d.clase_id)} · {d.publico ? <><Globe size={12} aria-hidden="true" /> Público</>
                                : d.compartido_con.length ? <><Users size={12} aria-hidden="true" /> Compartido con: {nombresGrupos(d.compartido_con)}</>
                                : <><Lock size={12} aria-hidden="true" /> Privado</>}
                            </small>
                          </td>
                          <td>{d.version}</td>
                          <td>{fechaPeru(d.aprobado_el)}</td>
                          <td>
                            {d.vence_el ? fechaPeru(d.vence_el) : 'No aplica'}
                            {(v === 'por_vencer' || v === 'vencido') && <span className={`doc-vence doc-${v}`}>{TEXTO_VENCE[v]}</span>}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
                {!visibles.length && <p className="nota">Ningún documento coincide con la búsqueda.</p>}
              </div>
            </>
          )}
        </Seccion>
      )}

      {abierto && (
        <DetalleDocumento
          doc={abierto}
          clase={nombreClase(abierto.clase_id)}
          grupos={nombresGrupos(abierto.compartido_con)}
          edito={edito}
          onEditar={() => (setEditando(abierto), setAbierto(null))}
          onEliminado={() => listo(`Se eliminó «${abierto.nombre}».`)}
          onCerrar={() => setAbierto(null)}
        />
      )}
      {editando && perfil.empresaId && (
        <FormDocumento
          empresaId={perfil.empresaId}
          doc={editando === 'nuevo' ? null : editando}
          clases={clases}
          grupos={grupos}
          onGuardado={(texto) => listo(texto)}
          onCerrar={() => setEditando(null)}
        />
      )}
      {ventana === 'clases' && <VentanaClases clases={clases} docs={docs ?? []} onCambio={cargar} onCerrar={() => setVentana(null)} />}
      {ventana === 'permisos' && <VentanaPermisos onCerrar={() => setVentana(null)} />}
      {ventana === 'qr' && <VentanaQr publicos={(docs ?? []).filter((d) => d.publico).length} onCerrar={() => setVentana(null)} />}
    </div>
  )
}

/** Al hacer clic en un documento: descargar en PDF o editar (y eliminar, para quien edita). */
function DetalleDocumento({ doc, clase, grupos, edito, onEditar, onEliminado, onCerrar }: {
  doc: Documento; clase: string; grupos: string; edito: boolean; onEditar: () => void; onEliminado: () => void; onCerrar: () => void
}) {
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmar, setConfirmar] = useState(false)

  async function hacer(accion: () => Promise<void>) {
    setOcupado(true)
    setError(null)
    try {
      await accion()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setOcupado(false)
    }
  }

  return (
    <Ventana titulo={doc.nombre} onCerrar={onCerrar}>
      <dl className="doc-datos">
        <div><dt>Código</dt><dd>{doc.codigo}</dd></div>
        <div><dt>Clase</dt><dd>{clase}</dd></div>
        <div><dt>Versión</dt><dd>{doc.version}</dd></div>
        <div><dt>Aprobación</dt><dd>{fechaPeru(doc.aprobado_el)}</dd></div>
        <div><dt>Vencimiento</dt><dd>{doc.vence_el ? fechaPeru(doc.vence_el) : 'No aplica'}</dd></div>
        <div><dt>Visibilidad</dt><dd>{doc.publico ? 'Público (se ve con el QR general)' : doc.compartido_con.length ? `Compartido con: ${grupos} (solo ver)` : 'Privado'}</dd></div>
      </dl>
      <Aviso>{error}</Aviso>
      {confirmar ? (
        <div className="doc-confirmar" role="alert">
          <p>¿Eliminar «{doc.nombre}»? Se borra el documento y su PDF para siempre.</p>
          <div className="doc-botones">
            <button className="btn-peligro" type="button" disabled={ocupado} onClick={() => void hacer(async () => (await eliminarDocumento(doc.id), onEliminado()))}>
              Sí, eliminar
            </button>
            <button className="btn-sec" type="button" onClick={() => setConfirmar(false)}>No</button>
          </div>
        </div>
      ) : (
        <div className="doc-botones">
          <button className="btn" type="button" disabled={ocupado} onClick={() => void hacer(() => descargarPdf(doc))}>
            <Download size={18} aria-hidden="true" /> {ocupado ? 'Bajando…' : 'Descargar en PDF'}
          </button>
          {edito && (
            <>
              <button className="btn-sec" type="button" onClick={onEditar}>
                <Pencil size={16} aria-hidden="true" /> Editar
              </button>
              <button className="btn-sec btn-sec-peligro" type="button" onClick={() => setConfirmar(true)}>
                <Trash2 size={16} aria-hidden="true" /> Eliminar
              </button>
            </>
          )}
        </div>
      )}
    </Ventana>
  )
}

type ModoArchivo = 'mantener' | 'actualizar' | 'nueva'

/** Agregar o editar: datos, vencimiento, público o privado y el PDF (actualizar el vigente o reemplazar por una versión nueva). */
function FormDocumento({ empresaId, doc, clases, grupos, onGuardado, onCerrar }: {
  empresaId: string; doc: Documento | null; clases: Clase[]; grupos: { codigo: string; titulo: string }[]; onGuardado: (texto: string) => void; onCerrar: () => void
}) {
  const [d, setD] = useState<DatosDocumento>(() =>
    doc
      ? { id: doc.id, clase_id: doc.clase_id, codigo: doc.codigo, nombre: doc.nombre, version: doc.version, aprobado_el: doc.aprobado_el, vence_el: doc.vence_el, publico: doc.publico, compartido_con: doc.compartido_con }
      : { id: crypto.randomUUID(), clase_id: clases.length === 1 ? clases[0].id : '', codigo: '', nombre: '', version: '1', aprobado_el: hoyLima(), vence_el: null, publico: false, compartido_con: [] },
  )
  const [vence, setVence] = useState(Boolean(doc?.vence_el))
  // Visibilidad (03/12/2026): privado, compartido con grupos o público.
  const [visible, setVisible] = useState<'privado' | 'grupos' | 'publico'>(doc?.publico ? 'publico' : doc?.compartido_con.length ? 'grupos' : 'privado')
  const [modo, setModo] = useState<ModoArchivo>(doc ? 'mantener' : 'nueva')
  const [archivo, setArchivo] = useState<File | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const cambiar = <K extends keyof DatosDocumento>(k: K, v: DatosDocumento[K]) => setD((x) => ({ ...x, [k]: v }))

  function elegirModo(m: ModoArchivo) {
    setModo(m)
    setArchivo(null)
    if (doc) setD((x) => ({ ...x, version: doc.version, aprobado_el: doc.aprobado_el }))
  }

  async function guardar(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (!d.clase_id) return setError('Elige la clase del documento.')
    if (vence && !d.vence_el) return setError('Escribe la fecha de vencimiento o marca «No aplica».')
    if (modo !== 'mantener' && !archivo) return setError('Elige el PDF.')
    if (archivo && archivo.size > MAXIMO_BYTES) return setError('El PDF pesa más de 20 MB.')
    if (doc && modo === 'nueva' && d.version.trim() === doc.version.trim()) return setError('Una versión nueva necesita otro número de versión.')
    if (visible === 'grupos' && !d.compartido_con.length) return setError('Elige al menos un grupo con quien compartirlo.')
    setOcupado(true)
    try {
      await guardarDocumento(empresaId, { ...d, vence_el: vence ? d.vence_el : null, publico: visible === 'publico', compartido_con: visible === 'grupos' ? d.compartido_con : [] }, modo === 'mantener' ? null : archivo)
      onGuardado(!doc ? `Se agregó «${d.nombre.trim()}».` : modo === 'nueva' ? `«${d.nombre.trim()}» pasó a la versión ${d.version.trim()}.` : `Se guardó «${d.nombre.trim()}».`)
    } catch (e) {
      setError((e as Error).message)
      setOcupado(false)
    }
  }

  const fijoPorVersion = Boolean(doc) && modo !== 'nueva' // versión y aprobación solo cambian con una versión nueva
  return (
    <Ventana titulo={doc ? `Editar «${doc.nombre}»` : 'Agregar documento'} onCerrar={onCerrar}>
      <form className="doc-form" onSubmit={(e) => void guardar(e)} noValidate>
        {!clases.length && <Aviso>Primero crea al menos una clase con el botón «Clases».</Aviso>}
        <div className="doc-rejilla">
          <Campo etiqueta="Código" value={d.codigo} maxLength={40} required onChange={(e) => cambiar('codigo', e.target.value)} placeholder="Ej.: PETS-SST-001" />
          <label className="field">
            <span>Clase</span>
            <select value={d.clase_id} required onChange={(e) => cambiar('clase_id', e.target.value)}>
              <option value="">Elige…</option>
              {clases.map((c) => (
                <option key={c.id} value={c.id}>{c.nombre}</option>
              ))}
            </select>
          </label>
        </div>
        <Campo etiqueta="Nombre del documento" value={d.nombre} maxLength={200} required onChange={(e) => cambiar('nombre', e.target.value)} />

        {doc && (
          <fieldset className="doc-modo">
            <legend>PDF</legend>
            <label><input type="radio" name="modo" checked={modo === 'mantener'} onChange={() => elegirModo('mantener')} /> Dejar el PDF actual (solo cambio datos)</label>
            <label><input type="radio" name="modo" checked={modo === 'actualizar'} onChange={() => elegirModo('actualizar')} /> Actualizar la versión actual (corregir el PDF, misma versión {doc.version})</label>
            <label><input type="radio" name="modo" checked={modo === 'nueva'} onChange={() => elegirModo('nueva')} /> Reemplazar por una versión nueva (la anterior se borra)</label>
          </fieldset>
        )}
        {modo !== 'mantener' && (
          <label className="field">
            <span>{modo === 'nueva' && doc ? 'PDF de la versión nueva' : 'PDF'}</span>
            <input type="file" accept="application/pdf,.pdf" required onChange={(e) => setArchivo(e.target.files?.[0] ?? null)} />
            <small className="ayuda">Solo PDF, hasta 20 MB.</small>
          </label>
        )}

        <div className="doc-rejilla">
          <Campo etiqueta="Versión" value={d.version} maxLength={20} required disabled={fijoPorVersion} onChange={(e) => cambiar('version', e.target.value)} />
          <Campo etiqueta="Fecha de aprobación" type="date" value={d.aprobado_el} max={hoyLima()} required disabled={fijoPorVersion} onChange={(e) => cambiar('aprobado_el', e.target.value)} />
        </div>
        {fijoPorVersion && <small className="ayuda">La versión y la fecha de aprobación cambian al reemplazar por una versión nueva.</small>}

        <fieldset className="doc-modo">
          <legend>Vencimiento</legend>
          <label><input type="radio" name="vence" checked={!vence} onChange={() => setVence(false)} /> No aplica</label>
          <label><input type="radio" name="vence" checked={vence} onChange={() => setVence(true)} /> Vence el…</label>
          {vence && (
            <input type="date" aria-label="Fecha de vencimiento" value={d.vence_el ?? ''} min={d.aprobado_el} onChange={(e) => cambiar('vence_el', e.target.value || null)} />
          )}
        </fieldset>

        <fieldset className="doc-modo">
          <legend>Visibilidad</legend>
          <label><input type="radio" name="publico" checked={visible === 'privado'} onChange={() => setVisible('privado')} /> <Lock size={14} aria-hidden="true" /> Privado: solo administradores y gestores</label>
          <label><input type="radio" name="publico" checked={visible === 'grupos'} onChange={() => setVisible('grupos')} /> <Users size={14} aria-hidden="true" /> Compartido con grupos: lo ven (sin descargar) las personas de los grupos que marques</label>
          {visible === 'grupos' && (
            <div className="doc-grupos">
              {grupos.map((g) => (
                <label key={g.codigo} className="doc-check">
                  <input type="checkbox" checked={d.compartido_con.includes(g.codigo)}
                    onChange={(e) => cambiar('compartido_con', e.target.checked ? [...d.compartido_con, g.codigo] : d.compartido_con.filter((x) => x !== g.codigo))} />
                  {g.titulo}
                </label>
              ))}
            </div>
          )}
          <label><input type="radio" name="publico" checked={visible === 'publico'} onChange={() => setVisible('publico')} /> <Globe size={14} aria-hidden="true" /> Público: cualquiera lo ve con el QR general (sin descargar)</label>
        </fieldset>

        <Aviso>{error}</Aviso>
        <div className="doc-botones">
          <button className="btn" type="submit" disabled={ocupado || !clases.length}>{ocupado ? 'Guardando…' : 'Guardar'}</button>
          <button className="btn-sec" type="button" onClick={onCerrar}>Cancelar</button>
        </div>
      </form>
    </Ventana>
  )
}

/** Clases de documento (procedimiento, instructivo, manual…): las que la empresa quiera. */
function VentanaClases({ clases, docs, onCambio, onCerrar }: { clases: Clase[]; docs: Documento[]; onCambio: () => void; onCerrar: () => void }) {
  const [nueva, setNueva] = useState('')
  const [nombres, setNombres] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const usadas = useMemo(() => new Set(docs.map((d) => d.clase_id)), [docs])

  async function hacer(accion: () => Promise<unknown>) {
    setOcupado(true)
    setError(null)
    try {
      await accion()
      onCambio()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setOcupado(false)
    }
  }

  return (
    <Ventana titulo="Clases de documento" onCerrar={onCerrar}>
      <p className="nota">Agrupan los documentos: procedimiento, instructivo, manual, o la que necesites.</p>
      <form className="doc-fila" onSubmit={(e) => (e.preventDefault(), nueva.trim() && void hacer(async () => (await guardarClase(null, nueva), setNueva(''))))}>
        <input aria-label="Nueva clase" value={nueva} maxLength={60} placeholder="Ej.: Procedimiento" onChange={(e) => setNueva(e.target.value)} />
        <button className="btn" type="submit" disabled={ocupado || nueva.trim().length < 2}><Plus size={16} aria-hidden="true" /> Agregar</button>
      </form>
      <Aviso>{error}</Aviso>
      <ul className="doc-lista">
        {clases.map((c) => {
          const valor = nombres[c.id] ?? c.nombre
          return (
            <li key={c.id} className="doc-fila">
              <input aria-label={`Nombre de la clase ${c.nombre}`} value={valor} maxLength={60} onChange={(e) => setNombres((x) => ({ ...x, [c.id]: e.target.value }))} />
              <button className="btn-sec" type="button" disabled={ocupado || valor.trim() === c.nombre || valor.trim().length < 2} onClick={() => void hacer(() => guardarClase(c.id, valor))}>
                Guardar
              </button>
              <button className="btn-sec btn-sec-peligro" type="button" disabled={ocupado || usadas.has(c.id)} title={usadas.has(c.id) ? 'Hay documentos de esta clase' : undefined} onClick={() => void hacer(() => borrarClase(c.id))}>
                Quitar
              </button>
            </li>
          )
        })}
      </ul>
      {!clases.length && <p className="nota">Todavía no hay clases.</p>}
    </Ventana>
  )
}

/** El engranaje: el administrador general elige qué gestores pueden editar los documentos. */
function VentanaPermisos({ onCerrar }: { onCerrar: () => void }) {
  const [gestores, setGestores] = useState<Gestor[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState<string | null>(null)

  const cargar = useCallback(() => {
    leerGestores().then(setGestores, (e) => setError((e as Error).message))
  }, [])
  useEffect(cargar, [cargar])

  async function cambiar(g: Gestor) {
    setOcupado(g.persona_id)
    setError(null)
    try {
      await darEdicion(g.persona_id, !g.puede_editar)
      cargar()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setOcupado(null)
    }
  }

  return (
    <Ventana titulo="Quién puede editar los documentos" onCerrar={onCerrar}>
      <p className="nota">Tú, como administrador general, siempre puedes. Marca a los gestores que también podrán agregar, actualizar y eliminar documentos.</p>
      <Aviso>{error}</Aviso>
      {gestores === null ? (
        !error && <p className="nota">Cargando…</p>
      ) : !gestores.length ? (
        <p className="nota">La empresa no tiene gestores activos.</p>
      ) : (
        <ul className="doc-lista">
          {gestores.map((g) => (
            <li key={g.persona_id}>
              <label className="doc-check">
                <input type="checkbox" checked={g.puede_editar} disabled={ocupado === g.persona_id} onChange={() => void cambiar(g)} />
                {g.apellidos_nombres}
              </label>
            </li>
          ))}
        </ul>
      )}
    </Ventana>
  )
}

/** QR general de la empresa: lleva a la lista de documentos públicos, sin cuenta y solo para ver. */
function VentanaQr({ publicos, onCerrar }: { publicos: number; onCerrar: () => void }) {
  const [url, setUrl] = useState<string | null>(null)
  const [imagen, setImagen] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [copiado, setCopiado] = useState(false)

  useEffect(() => {
    let vivo = true
    ;(async () => {
      const token = await tokenQr()
      const direccion = direccionQr(token)
      const QR = await import('qrcode')
      const png = await QR.toDataURL(direccion, { errorCorrectionLevel: 'M', margin: 2, width: 720 })
      if (vivo) (setUrl(direccion), setImagen(png))
    })().catch((e) => vivo && setError((e as Error).message))
    return () => {
      vivo = false
    }
  }, [])

  return (
    <Ventana titulo="Código QR de documentos públicos" onCerrar={onCerrar}>
      <p className="nota">
        Cualquier persona, con o sin cuenta, que escanee este código verá la lista de documentos públicos y podrá abrirlos para leerlos,
        sin descargarlos. Hoy hay {publicos === 1 ? '1 documento público' : `${publicos} documentos públicos`}.
      </p>
      <Aviso>{error}</Aviso>
      {imagen && url ? (
        <div className="doc-qr">
          <img src={imagen} alt="Código QR de los documentos públicos" width={260} height={260} />
          <div className="doc-botones">
            <a className="btn" href={imagen} download="QR documentos publicos.png">
              <Download size={18} aria-hidden="true" /> Descargar imagen del QR
            </a>
            <button className="btn-sec" type="button" onClick={() => void navigator.clipboard?.writeText(url).then(() => setCopiado(true))}>
              {copiado ? 'Enlace copiado' : 'Copiar enlace'}
            </button>
          </div>
        </div>
      ) : (
        !error && <p className="nota">Preparando el código…</p>
      )}
    </Ventana>
  )
}
