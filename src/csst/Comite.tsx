import { ChevronRight, Plus, Settings, ShieldCheck, Upload, UserX, Vote } from 'lucide-react'
import { type KeyboardEvent, useCallback, useEffect, useMemo, useState } from 'react'
import { Aviso, Seccion } from '../empresas/campos'
import { Ventana } from '../inspecciones/Ventana'
import { ir } from '../ruta'
import type { Perfil } from '../sesion'
import './csst.css'
import {
  type Config, type Modalidad, type Organo, type PersonaCrc, type Plazos, type Proceso, crearProceso, fechaCorta, guardarConfig, leerConfig,
  leerPersonas, leerProcesos, marcar, marcarDocumentos, PASOS, periodoTexto, TEXTO_PLAZOS,
} from './datos'
import { ProcesoElectoral } from './Proceso'

/**
 * Comité de Seguridad y Salud en el Trabajo (pedido del dueño, 17/12/2026). Primera pestaña: «Elecciones del comité de SST»,
 * según la RM 245-2021-TR. La llevan el administrador y los gestores con el permiso «Comité de SST»; la Junta Electoral no entra a la app.
 */
export function ComiteSst({ perfil, ruta, online }: { perfil: Perfil; ruta: string[]; online: boolean }) {
  const pestana = ruta[1] === 'personas' ? 'personas' : 'elecciones'
  if (ruta[1] && ruta[1] !== 'personas') return <ProcesoElectoral key={ruta[1]} id={ruta[1]} online={online} />
  const pestanas = [
    { v: 'elecciones', texto: 'Elecciones del comité de SST', icono: <Vote size={16} aria-hidden="true" /> },
    { v: 'personas', texto: 'Alta dirección y personal de confianza', icono: <UserX size={16} aria-hidden="true" /> },
  ] as const
  const elegir = (v: string) => ir(v === 'elecciones' ? '/comite' : '/comite/personas')
  const teclas = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
    e.preventDefault()
    const otra = pestana === 'elecciones' ? 'personas' : 'elecciones'
    elegir(otra)
    requestAnimationFrame(() => document.getElementById(`csst-pest-${otra}`)?.focus())
  }
  return (
    <div className="detalle csst">
      <header className="detalle-cab">
        <h1>
          <ShieldCheck size={26} aria-hidden="true" /> Comité de Seguridad y Salud en el Trabajo
        </h1>
        <p>Elección de los representantes de los trabajadores (o del Supervisor de SST, si la empresa tiene menos de 20 trabajadores), paso a paso y con sus documentos, según la RM 245-2021-TR.</p>
      </header>
      {!online ? (
        <p className="nota">El Comité de SST necesita señal.</p>
      ) : (
        <>
          <div className="pestanas" role="tablist" aria-label="Secciones del Comité de SST" onKeyDown={teclas}>
            {pestanas.map((p) => (
              <button key={p.v} id={`csst-pest-${p.v}`} type="button" role="tab" aria-selected={pestana === p.v} aria-controls="csst-panel" tabIndex={pestana === p.v ? 0 : -1} onClick={() => elegir(p.v)}>
                {p.icono} {p.texto}
              </button>
            ))}
          </div>
          <div className="pestana-panel" id="csst-panel" role="tabpanel" aria-labelledby={`csst-pest-${pestana}`}>
            {pestana === 'elecciones' ? <Elecciones empresaId={perfil.empresaId!} /> : <Excluidos />}
          </div>
        </>
      )}
    </div>
  )
}

function Elecciones({ empresaId }: { empresaId: string }) {
  const [procesos, setProcesos] = useState<Proceso[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [ventana, setVentana] = useState<'nuevo' | 'engranaje' | null>(null)
  const cargar = useCallback(() => {
    leerProcesos(empresaId).then((p) => (setProcesos(p), setError(null)), (e) => setError((e as Error).message))
  }, [empresaId])
  useEffect(() => cargar(), [cargar])
  const enCurso = procesos?.find((p) => !p.anulado && p.paso < 9)

  return (
    <Seccion
      titulo="Procesos de elección"
      accion={
        <div className="csst-acciones">
          <button className="btn-sec csst-engranaje" type="button" onClick={() => setVentana('engranaje')} aria-label="Plazos, feriados y forma de votar" title="Plazos, feriados y forma de votar">
            <Settings size={18} aria-hidden="true" />
          </button>
          <button className="btn" type="button" disabled={!!enCurso} title={enCurso ? 'Ya hay un proceso en curso' : undefined} onClick={() => setVentana('nuevo')}>
            <Plus size={18} aria-hidden="true" /> Nuevo proceso de elección
          </button>
        </div>
      }
    >
      <Aviso>{error}</Aviso>
      {procesos === null ? (
        !error && <p className="nota">Cargando…</p>
      ) : !procesos.length ? (
        <p className="nota">Todavía no hay procesos. Crea el primero con «Nuevo proceso de elección». Antes, revisa en el engranaje los plazos, los feriados y si se vota en la app o de forma presencial.</p>
      ) : (
        <ul className="lista csst-procesos">
          {procesos.map((p) => (
            <li key={p.id}>
              <button type="button" className="csst-proceso" onClick={() => ir(`/comite/${p.id}`)}>
                <div>
                  <b>{p.organo === 'comite' ? 'Comité de SST' : 'Supervisor de SST'} · periodo {periodoTexto(p)}</b>
                  <small>
                    Creado el {fechaCorta(p.creado_en.slice(0, 10))} · {p.modalidad === 'en_linea' ? 'Votación en la app' : 'Votación presencial'}
                    {p.cronograma.eleccion ? ` · Elección: ${fechaCorta(p.cronograma.eleccion)}` : ''}
                  </small>
                </div>
                <span className={`chip ${p.anulado ? 'chip-mal' : p.paso >= 9 ? 'chip-ok' : 'chip-aviso'}`}>
                  {p.anulado ? 'Anulado' : p.paso >= 9 ? 'Terminado' : `Paso ${p.paso} de 8: ${PASOS[p.paso - 1]}`}
                </span>
                <ChevronRight size={18} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {ventana === 'nuevo' && <NuevoProceso onCerrar={() => setVentana(null)} onCreado={(id) => ir(`/comite/${id}`)} />}
      {ventana === 'engranaje' && <Engranaje onCerrar={() => setVentana(null)} />}
    </Seccion>
  )
}

function NuevoProceso({ onCerrar, onCreado }: { onCerrar: () => void; onCreado: (id: string) => void }) {
  const [organo, setOrgano] = useState<Organo>('comite')
  const [anios, setAnios] = useState(2)
  const [anio, setAnio] = useState(new Date().getFullYear() + 1)
  const [titulares, setTitulares] = useState(2)
  const [suplentes, setSuplentes] = useState(2)
  const [error, setError] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  async function crear() {
    setOcupado(true)
    setError(null)
    try {
      onCreado(await crearProceso({ organo, anios, anio_inicio: anio, titulares: organo === 'supervisor' ? 1 : titulares, suplentes: organo === 'supervisor' ? Math.min(suplentes, 1) : suplentes }))
    } catch (e) {
      setError((e as Error).message)
      setOcupado(false)
    }
  }
  return (
    <Ventana titulo="Nuevo proceso de elección" onCerrar={onCerrar}>
      <div className="form">
        <fieldset>
          <legend>¿Qué se elige?</legend>
          <label className="check">
            <input type="radio" name="organo" checked={organo === 'comite'} onChange={() => setOrgano('comite')} />
            <span><b>Comité de SST</b> — empresas con 20 trabajadores o más</span>
          </label>
          <label className="check">
            <input type="radio" name="organo" checked={organo === 'supervisor'} onChange={() => setOrgano('supervisor')} />
            <span><b>Supervisor de SST</b> — empresas con menos de 20 trabajadores</span>
          </label>
        </fieldset>
        <div className="fila2">
          <label className="field">
            <span>Periodo del mandato</span>
            <select value={anios} onChange={(e) => setAnios(Number(e.target.value))}>
              <option value={1}>1 año</option>
              <option value={2}>2 años</option>
            </select>
          </label>
          <label className="field">
            <span>Año en que empieza</span>
            <input type="number" min={2020} max={2100} value={anio} onChange={(e) => setAnio(Number(e.target.value))} />
          </label>
        </div>
        {organo === 'comite' ? (
          <div className="fila2">
            <label className="field">
              <span>Representantes titulares de los trabajadores</span>
              <select value={titulares} onChange={(e) => setTitulares(Number(e.target.value))}>
                {[2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n} (comité de {n * 2} miembros)</option>)}
              </select>
            </label>
            <label className="field">
              <span>Suplentes</span>
              <select value={suplentes} onChange={(e) => setSuplentes(Number(e.target.value))}>
                {[0, 1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
          </div>
        ) : (
          <label className="field">
            <span>Suplente del supervisor</span>
            <select value={Math.min(suplentes, 1)} onChange={(e) => setSuplentes(Number(e.target.value))}>
              <option value={0}>Sin suplente</option>
              <option value={1}>1 suplente</option>
            </select>
          </label>
        )}
        <p className="nota">
          {organo === 'comite'
            ? 'El comité es paritario: tantos representantes del empleador como de los trabajadores, de 4 a 12 miembros. Con más de 100 trabajadores y sin acuerdo, son al menos 6, y 2 más por cada 100 trabajadores. Lo puedes cambiar hasta que empiece la votación.'
            : 'El supervisor lo eligen los trabajadores igual que al comité. La Junta Electoral es opcional.'}
        </p>
        <Aviso>{error}</Aviso>
        <div className="acciones">
          <button className="btn" type="button" disabled={ocupado} onClick={() => void crear()}>Crear proceso</button>
          <button className="btn-link" type="button" onClick={onCerrar}>Cancelar</button>
        </div>
      </div>
    </Ventana>
  )
}

/** Engranaje: plazos de la norma (como base), feriados, forma de votar y máximo de marcas. */
function Engranaje({ onCerrar }: { onCerrar: () => void }) {
  const [cfg, setCfg] = useState<Config | null>(null)
  const [plazos, setPlazos] = useState<Partial<Plazos>>({})
  const [feriados, setFeriados] = useState<string[]>([])
  const [nuevo, setNuevo] = useState('')
  const [modalidad, setModalidad] = useState<Modalidad>('en_linea')
  const [max, setMax] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [ok, setOk] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  useEffect(() => {
    leerConfig().then((c) => {
      if (!c) return setError('No tienes el permiso «Comité de SST».')
      setCfg(c)
      setPlazos(c.plazos)
      setFeriados(c.feriados)
      setModalidad(c.modalidad)
      setMax(c.max_marcas ? String(c.max_marcas) : '')
    }, (e) => setError((e as Error).message))
  }, [])
  async function guardar() {
    setOcupado(true)
    setError(null)
    setOk(null)
    try {
      // Solo se guardan los plazos que difieren de la norma: si la base cambia, lo demás la sigue.
      const distintos = Object.fromEntries(Object.entries(plazos).filter(([k, v]) => cfg && cfg.plazos_base[k as keyof Plazos] !== v))
      await guardarConfig({ plazos: distintos, feriados, modalidad, max_marcas: max ? Number(max) : null })
      setOk('Guardado. Se aplica a los procesos nuevos (los plazos, también a los cronogramas que guardes desde ahora).')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setOcupado(false)
    }
  }
  const anios = useMemo(() => [...new Set(feriados.map((f) => f.slice(0, 4)))].sort(), [feriados])
  return (
    <Ventana titulo="Plazos, feriados y forma de votar" onCerrar={onCerrar}>
      {!cfg ? (
        error ? <Aviso>{error}</Aviso> : <p className="nota">Cargando…</p>
      ) : (
        <div className="form csst-engranaje-form">
          <fieldset>
            <legend>Forma de votar</legend>
            <label className="check">
              <input type="radio" name="modalidad" checked={modalidad === 'en_linea'} onChange={() => setModalidad('en_linea')} />
              <span><b>En la app</b> (recomendado): cada trabajador vota desde su cuenta o desde un enlace con su número de documento.</span>
            </label>
            <label className="check">
              <input type="radio" name="modalidad" checked={modalidad === 'presencial'} onChange={() => setModalidad('presencial')} />
              <span><b>Presencial</b>: con cédulas en papel; al final se anotan aquí quiénes votaron y los votos de cada candidato.</span>
            </label>
            <label className="field">
              <span>¿Cuántos candidatos puede marcar cada trabajador, como máximo?</span>
              <select value={max} onChange={(e) => setMax(e.target.value)}>
                <option value="">Tantos como titulares se eligen</option>
                {[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
          </fieldset>
          <fieldset>
            <legend>Plazos (la norma es la base)</legend>
            <div className="csst-plazos">
              {TEXTO_PLAZOS.map((t) => (
                <label key={t.clave} className="field">
                  <span>{t.texto}</span>
                  <span className="csst-plazo">
                    <input type="number" min={0} max={365} value={plazos[t.clave] ?? ''} onChange={(e) => setPlazos({ ...plazos, [t.clave]: Number(e.target.value) })} />
                    <small>
                      {t.unidad}
                      {plazos[t.clave] !== cfg.plazos_base[t.clave] && <> · norma: {cfg.plazos_base[t.clave]}</>}
                    </small>
                  </span>
                </label>
              ))}
            </div>
            <button className="btn-link" type="button" onClick={() => setPlazos(cfg.plazos_base)}>Volver a los plazos de la norma</button>
          </fieldset>
          <fieldset>
            <legend>Feriados (no cuentan como días hábiles)</legend>
            <p className="nota">Vienen cargados los feriados nacionales del Perú. Agrega los regionales o días no laborables de tu empresa.</p>
            {anios.map((a) => (
              <div key={a} className="csst-feriados">
                <b>{a}</b>
                <div className="chips">
                  {feriados.filter((f) => f.startsWith(a)).map((f) => (
                    <span key={f} className="chip">
                      {fechaCorta(f)}
                      <button type="button" className="csst-quitar" aria-label={`Quitar el feriado ${fechaCorta(f)}`} onClick={() => setFeriados(feriados.filter((x) => x !== f))}>×</button>
                    </span>
                  ))}
                </div>
              </div>
            ))}
            <div className="fila2">
              <label className="field">
                <span>Agregar feriado</span>
                <input type="date" value={nuevo} onChange={(e) => setNuevo(e.target.value)} />
              </label>
              <button className="btn-sec" type="button" disabled={!nuevo || feriados.includes(nuevo)} onClick={() => (setFeriados([...feriados, nuevo].sort()), setNuevo(''))}>Agregar</button>
            </div>
          </fieldset>
          <Aviso>{error}</Aviso>
          <Aviso tipo="ok">{ok}</Aviso>
          <div className="acciones">
            <button className="btn" type="button" disabled={ocupado} onClick={() => void guardar()}>Guardar</button>
            <button className="btn-link" type="button" onClick={onCerrar}>Cerrar</button>
          </div>
        </div>
      )}
    </Ventana>
  )
}

/** Marcadores «Alta dirección» y «Personal de confianza»: no votan ni postulan. Búsqueda manual o lista de documentos. */
function Excluidos() {
  const [personas, setPersonas] = useState<PersonaCrc[] | null>(null)
  const [buscar, setBuscar] = useState('')
  const [solo, setSolo] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [ok, setOk] = useState<string | null>(null)
  const [masivo, setMasivo] = useState(false)
  const [texto, setTexto] = useState('')
  const [etiqueta, setEtiqueta] = useState<'alta_direccion' | 'personal_confianza'>('alta_direccion')
  const [ocupado, setOcupado] = useState<string | null>(null)
  const cargar = useCallback(() => {
    leerPersonas().then((p) => setPersonas(p ?? []), (e) => setError((e as Error).message))
  }, [])
  useEffect(() => cargar(), [cargar])
  const visibles = useMemo(() => {
    const t = buscar.trim().toLowerCase()
    return (personas ?? []).filter((p) => (!solo || p.alta_direccion || p.personal_confianza) && (!t || `${p.nombre} ${p.numero_documento} ${p.puesto ?? ''}`.toLowerCase().includes(t)))
  }, [personas, buscar, solo])
  async function cambiar(p: PersonaCrc, et: 'alta_direccion' | 'personal_confianza', poner: boolean) {
    setOcupado(p.vinculo_id)
    setError(null)
    try {
      await marcar(p.vinculo_id, et, poner)
      setPersonas((lista) => lista?.map((x) => (x.vinculo_id === p.vinculo_id ? { ...x, [et]: poner } : x)) ?? null)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setOcupado(null)
    }
  }
  async function cargarLista() {
    setOcupado('masivo')
    setError(null)
    setOk(null)
    try {
      const docs = texto.split(/[\s,;]+/).map((d) => d.trim()).filter(Boolean)
      const r = await marcarDocumentos(etiqueta, docs)
      setOk(`Se marcaron ${r.marcados} persona(s).${r.no_encontrados.length ? ` No se encontraron en la empresa: ${r.no_encontrados.join(', ')}.` : ''}`)
      setTexto('')
      setMasivo(false)
      cargar()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setOcupado(null)
    }
  }
  const n = (personas ?? []).filter((p) => p.alta_direccion || p.personal_confianza).length
  return (
    <Seccion
      titulo="Alta dirección y personal de confianza"
      accion={
        <button className="btn-sec" type="button" onClick={() => setMasivo(true)}>
          <Upload size={16} aria-hidden="true" /> Marcar por lista de documentos
        </button>
      }
    >
      <p className="nota">
        Según la RM 245-2021-TR, la alta dirección y el personal de confianza no eligen ni pueden ser elegidos, ni ser miembros de la Junta Electoral o personeros.
        Las personas marcadas aquí quedan fuera del padrón automáticamente. Estas marcas también aparecen en «Roles adicionales» de cada usuario. Marcadas: <b>{n}</b>.
      </p>
      <Aviso>{error}</Aviso>
      <Aviso tipo="ok">{ok}</Aviso>
      <div className="doc-filtros csst-filtros">
        <label className="field">
          <span>Buscar</span>
          <input type="search" value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Nombre, documento o puesto" />
        </label>
        <label className="check">
          <input type="checkbox" checked={solo} onChange={(e) => setSolo(e.target.checked)} />
          <span>Solo las marcadas</span>
        </label>
      </div>
      {personas === null ? (
        !error && <p className="nota">Cargando…</p>
      ) : (
        <div className="tabla-scroll">
          <table className="tabla">
            <thead>
              <tr>
                <th>Persona</th>
                <th>Documento</th>
                <th>Puesto</th>
                <th>Alta dirección</th>
                <th>Personal de confianza</th>
              </tr>
            </thead>
            <tbody>
              {visibles.slice(0, 300).map((p) => (
                <tr key={p.vinculo_id}>
                  <td>{p.nombre}</td>
                  <td>{p.numero_documento}</td>
                  <td>{p.puesto ?? '—'}</td>
                  {(['alta_direccion', 'personal_confianza'] as const).map((et) => (
                    <td key={et}>
                      <input type="checkbox" aria-label={`${et === 'alta_direccion' ? 'Alta dirección' : 'Personal de confianza'}: ${p.nombre}`} checked={p[et]} disabled={ocupado === p.vinculo_id} onChange={(e) => void cambiar(p, et, e.target.checked)} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {visibles.length > 300 && <p className="nota">Se muestran 300 de {visibles.length}. Usa el buscador.</p>}
        </div>
      )}
      {masivo && (
        <Ventana titulo="Marcar por lista de documentos" onCerrar={() => setMasivo(false)}>
          <div className="form">
            <label className="field">
              <span>Marcar como</span>
              <select value={etiqueta} onChange={(e) => setEtiqueta(e.target.value as typeof etiqueta)}>
                <option value="alta_direccion">Alta dirección</option>
                <option value="personal_confianza">Personal de confianza</option>
              </select>
            </label>
            <label className="field">
              <span>Números de documento (DNI, carné de extranjería o pasaporte), uno por línea o separados por comas. Puedes pegarlos desde Excel.</span>
              <textarea rows={8} value={texto} onChange={(e) => setTexto(e.target.value)} />
            </label>
            <div className="acciones">
              <button className="btn" type="button" disabled={!texto.trim() || ocupado === 'masivo'} onClick={() => void cargarLista()}>Marcar</button>
              <button className="btn-link" type="button" onClick={() => setMasivo(false)}>Cancelar</button>
            </div>
          </div>
        </Ventana>
      )}
    </Seccion>
  )
}
