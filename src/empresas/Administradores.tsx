import { Esqueleto } from '../Esqueleto'
import { Search, UserCheck, UserPlus } from 'lucide-react'
import { type FormEvent, useEffect, useMemo, useState } from 'react'
import { TIPOS_DOCUMENTO, type TipoDocumento, normalizarDocumento } from '../sesion'
import { type Listas, leerListas, unidadesAsignables } from '../usuarios/datos'
import { Aviso, Campo, ClaveUnica, Seccion, SelectorLista } from './campos'
import {
  type Administrador, type Sede, type TrabajadorParaAdmin, crearAdministrador, hacerAdministrador, listarAdministradores, trabajadoresParaAdministrador,
} from './datos'
import './administradores.css'

const hoy = () => new Date().toLocaleDateString('en-CA')
const NOMBRE_ROL: Record<string, string> = { gestor: 'Gestor', usuario_gestor: 'Usuario gestor', usuario: 'Usuario' }

/**
 * Administradores de la empresa: el general (ve todas las sedes) y los de cada sede. Solo el dueño de la plataforma los crea
 * (con la función crear-cuenta de la 3.1); al de sede se le eligen las sedes que administra.
 * Desde el 02/12/2026 también se puede elegir a un trabajador activo de la empresa (subido por Excel o creado a mano):
 * pasa a administrador y conserva su cuenta, su contraseña y su historial, sin crear otra persona.
 */
export function Administradores({ empresaId, puedeCrear, sedes }: { empresaId: string; puedeCrear: boolean; sedes: Sede[] }) {
  const [lista, setLista] = useState<Administrador[] | null>(null)
  const [abierto, setAbierto] = useState(false)
  const [rol, setRol] = useState<'admin_empresa' | 'admin_sede'>('admin_empresa')
  const [sedeIds, setSedeIds] = useState<string[]>([])
  const activas = sedes.filter((s) => s.activa)
  const [tipo, setTipo] = useState<TipoDocumento>('dni')
  const [numero, setNumero] = useState('')
  const [nombres, setNombres] = useState('')
  const [fecha, setFecha] = useState(hoy)
  const [puestoId, setPuestoId] = useState('')
  const [unidadId, setUnidadId] = useState('')
  const [listas, setListas] = useState<Listas>({ puestos: [], unidades: [] })
  const [error, setError] = useState<string | null>(null)
  const [resultado, setResultado] = useState<{ nombre: string; clave?: string; ascendido?: boolean } | null>(null)
  const [ocupado, setOcupado] = useState(false)
  // Origen: un trabajador que ya está en la empresa o una persona nueva.
  const [origen, setOrigen] = useState<'existente' | 'nueva'>('existente')
  const [trabajadores, setTrabajadores] = useState<TrabajadorParaAdmin[] | null>(null)
  const [buscar, setBuscar] = useState('')
  const [elegido, setElegido] = useState<TrabajadorParaAdmin | null>(null)

  const [vuelta, setVuelta] = useState(0)
  const cargar = () => setVuelta((v) => v + 1)
  useEffect(() => {
    listarAdministradores(empresaId).then(setLista).catch(() => setLista([]))
    leerListas(empresaId).then(setListas).catch(() => undefined)
  }, [empresaId, vuelta])

  const tipoDoc = TIPOS_DOCUMENTO.find((t) => t.codigo === tipo)!

  // Al abrir el formulario se leen los trabajadores activos que todavía no son administradores.
  useEffect(() => {
    if (!abierto || !puedeCrear) return
    trabajadoresParaAdministrador(empresaId).then(
      (t) => {
        setTrabajadores(t)
        if (!t.length) setOrigen('nueva')
      },
      () => setTrabajadores([]),
    )
  }, [abierto, puedeCrear, empresaId, vuelta])

  const coincidencias = useMemo(() => {
    const t = buscar.trim().toLowerCase()
    const lista = trabajadores ?? []
    return (t ? lista.filter((x) => `${x.apellidos_nombres} ${x.numero_documento}`.toLowerCase().includes(t)) : lista).slice(0, 50)
  }, [trabajadores, buscar])

  function elegir(t: TrabajadorParaAdmin) {
    setElegido(t)
    setError(null)
    // Si será de sede, se proponen las sedes que ya tiene (se pueden cambiar).
    setSedeIds(t.sedes.filter((id) => activas.some((s) => s.id === id)))
  }

  async function ascender(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (!elegido) return setError('Elige al trabajador que será administrador.')
    if (rol === 'admin_sede' && !sedeIds.length) return setError('Elige al menos una sede que administrará.')
    setOcupado(true)
    try {
      await hacerAdministrador(elegido.vinculo_id, rol, sedeIds)
      setResultado({ nombre: elegido.apellidos_nombres, ascendido: true })
      setAbierto(false)
      setElegido(null)
      setBuscar('')
      setSedeIds([])
      cargar()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setOcupado(false)
    }
  }

  async function crear(e: FormEvent) {
    e.preventDefault()
    setError(null)
    const n = normalizarDocumento(numero)
    if (!tipoDoc.patron.test(n)) return setError(`Revisa el número de documento (${tipoDoc.ayuda}).`)
    if (nombres.trim().length < 3) return setError('Escribe apellidos y nombres.')
    if (rol === 'admin_sede' && !sedeIds.length) return setError('Elige al menos una sede que administrará.')
    setOcupado(true)
    try {
      const r = await crearAdministrador(empresaId, {
        tipo_documento: tipo, numero_documento: n, apellidos_nombres: nombres, fecha_ingreso: fecha,
        puesto: listas.puestos.find((i) => i.id === puestoId)?.nombre ?? null,
        unidad_id: unidadId || null,
      }, rol, sedeIds)
      setResultado({ nombre: nombres.trim(), clave: r.contrasena_inicial })
      setAbierto(false)
      setNumero('')
      setNombres('')
      setPuestoId('')
      setUnidadId('')
      setSedeIds([])
      cargar()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setOcupado(false)
    }
  }

  return (
    <Seccion
      titulo="Administradores de la empresa"
      accion={
        puedeCrear && !abierto ? (
          <button className="btn-sec" type="button" onClick={() => { setResultado(null); setError(null); setElegido(null); setBuscar(''); setOrigen('existente'); setAbierto(true) }}>
            <UserPlus size={18} aria-hidden="true" /> Crear administrador
          </button>
        ) : null
      }
    >
      {lista === null ? (
        <Esqueleto forma="lista" filas={2} />
      ) : lista.length === 0 ? (
        <p className="nota">Todavía no tiene administrador.</p>
      ) : (
        <ul className="lista">
          {lista.map((a) => (
            <li key={a.id} className={a.estado === 'activo' ? '' : 'inactiva'}>
              <div>
                <b>{a.personas?.apellidos_nombres}</b>
                <span className="chip chip-gris">{a.rol === 'admin_sede' ? 'De sede' : 'General'}</span>
                {a.estado !== 'activo' && <span className="chip chip-gris">Cesado</span>}
                <small>
                  {a.personas?.tipo_documento.toUpperCase()} {a.personas?.numero_documento}
                  {a.puesto ? ` · ${a.puesto}` : ''}
                  {a.rol === 'admin_sede' ? ` · ${a.vinculos_sedes.map((x) => x.sedes?.nombre).filter(Boolean).join(', ') || 'sin sede'}` : ' · todas las sedes'}
                </small>
              </div>
            </li>
          ))}
        </ul>
      )}

      {resultado &&
        (resultado.ascendido ? (
          <p className="aviso-ok" role="status">
            <b>{resultado.nombre}</b> ahora es administrador de la empresa. Sigue entrando con su misma cuenta y su contraseña de siempre.
          </p>
        ) : resultado.clave ? (
          <ClaveUnica
            clave={resultado.clave}
            onOcultar={() => setResultado(null)}
            texto={
              <>
                Cuenta creada para <b>{resultado.nombre}</b>. Esta es su <b>contraseña inicial</b>. Se muestra <b>una sola vez</b>: entrégasela en persona o por un medio seguro. Deberá cambiarla al ingresar.
              </>
            }
          />
        ) : (
          <p className="aviso-ok" role="status">
            <b>{resultado.nombre}</b> ya tenía cuenta en CRC (cambió de empresa): se le dio de alta aquí y sigue usando su contraseña de siempre.
          </p>
        ))}

      {abierto && (
        <form className="form subform" onSubmit={origen === 'existente' ? ascender : crear} noValidate>
        <fieldset className="field">
          <legend>¿Quién será administrador?</legend>
          <label className="check-linea">
            <input type="radio" name="origen" checked={origen === 'existente'} disabled={trabajadores !== null && !trabajadores.length} onChange={() => (setOrigen('existente'), setError(null))} />{' '}
            Un trabajador que ya está en la empresa{trabajadores !== null && !trabajadores.length ? ' (la empresa todavía no tiene trabajadores)' : ''}
          </label>
          <label className="check-linea">
            <input type="radio" name="origen" checked={origen === 'nueva'} onChange={() => (setOrigen('nueva'), setError(null))} /> Una persona nueva (se le crea su cuenta)
          </label>
        </fieldset>
        <label className="field">
          <span>Tipo de administrador</span>
          <select value={rol} onChange={(e) => setRol(e.target.value as 'admin_empresa' | 'admin_sede')}>
            <option value="admin_empresa">General (ve todas las sedes)</option>
            <option value="admin_sede">De sede (solo las sedes que elijas)</option>
          </select>
        </label>
        {rol === 'admin_sede' && (
          <fieldset className="field">
            <legend>Sedes que administra</legend>
            {activas.map((s) => (
              <label key={s.id} className="check-linea">
                <input type="checkbox" checked={sedeIds.includes(s.id)} onChange={(e) => setSedeIds(e.target.checked ? [...sedeIds, s.id] : sedeIds.filter((x) => x !== s.id))} /> {s.nombre}
              </label>
            ))}
          </fieldset>
        )}
        {origen === 'existente' ? (
          <div className="admin-elegir">
            <label className="field">
              <span>Buscar trabajador</span>
              <span className="admin-buscar">
                <Search size={16} aria-hidden="true" />
                <input type="search" value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Apellidos, nombres o número de documento" autoComplete="off" />
              </span>
            </label>
            {trabajadores === null ? (
              <Esqueleto forma="lista" filas={3} />
            ) : !coincidencias.length ? (
              <p className="nota">Ningún trabajador activo coincide con la búsqueda.</p>
            ) : (
              <ul className="admin-candidatos" role="radiogroup" aria-label="Trabajadores de la empresa">
                {coincidencias.map((t) => (
                  <li key={t.vinculo_id}>
                    <label className={elegido?.vinculo_id === t.vinculo_id ? 'elegido' : ''}>
                      <input type="radio" name="trabajador" checked={elegido?.vinculo_id === t.vinculo_id} onChange={() => elegir(t)} />
                      <span>
                        <b>{t.apellidos_nombres}</b>
                        <small>
                          {t.tipo_documento.toUpperCase()} {t.numero_documento} · {NOMBRE_ROL[t.rol] ?? t.rol}
                          {t.puesto ? ` · ${t.puesto}` : ''}
                        </small>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
            {trabajadores && trabajadores.length > coincidencias.length && !buscar.trim() && (
              <small className="ayuda">Se muestran los primeros 50; escribe para buscar a los demás.</small>
            )}
          </div>
        ) : (
          <>
          <div className="fila2">
            <label className="field">
              <span>Tipo de documento</span>
              <select value={tipo} onChange={(e) => setTipo(e.target.value as TipoDocumento)}>
                {TIPOS_DOCUMENTO.map((t) => (
                  <option key={t.codigo} value={t.codigo}>
                    {t.nombre}
                  </option>
                ))}
              </select>
            </label>
            <Campo
              etiqueta="Número"
              value={numero}
              onChange={(e) => setNumero(tipo === 'dni' ? e.target.value.replace(/\D/g, '') : e.target.value.toUpperCase())}
              inputMode={tipo === 'dni' ? 'numeric' : 'text'}
              maxLength={tipo === 'dni' ? 8 : 12}
              placeholder={tipoDoc.ayuda}
              autoComplete="off"
            />
          </div>
          <Campo etiqueta="Apellidos y nombres" value={nombres} onChange={(e) => setNombres(e.target.value)} maxLength={200} autoComplete="off" />
          <div className="fila3">
            <Campo etiqueta="Fecha de ingreso" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} />
            <SelectorLista etiqueta="Puesto" items={listas.puestos} valor={puestoId} onCambio={setPuestoId} />
            <SelectorLista etiqueta="Área o subárea" items={unidadesAsignables(listas.unidades)} valor={unidadId} onCambio={setUnidadId} />
          </div>
          </>
        )}
          <Aviso>{error}</Aviso>
          <div className="acciones">
            {origen === 'existente' ? (
              <button className="btn" type="submit" disabled={ocupado || !elegido}>
                <UserCheck size={20} aria-hidden="true" /> {ocupado ? 'Guardando…' : 'Hacer administrador'}
              </button>
            ) : (
              <button className="btn" type="submit" disabled={ocupado}>
                <UserPlus size={20} aria-hidden="true" /> {ocupado ? 'Creando…' : 'Crear cuenta'}
              </button>
            )}
            <button className="btn-link" type="button" onClick={() => setAbierto(false)}>
              Cancelar
            </button>
          </div>
        </form>
      )}
    </Seccion>
  )
}
