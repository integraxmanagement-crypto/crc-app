import { GraduationCap, ListChecks, Pencil, PieChart, Play, Plus, Power, UserCheck, Video } from 'lucide-react'
import { type KeyboardEvent, type ReactNode, useCallback, useEffect, useMemo, useState } from 'react'
import { leerUnidades } from '../areas'
import { Aviso, Seccion } from '../empresas/campos'
import { ir } from '../ruta'
import type { Perfil } from '../sesion'
import type { Unidad } from '../usuarios/datos'
import './capacitaciones.css'
import { type Tema, cambiarEstado, leerGrupos, listarTemas, textoAlcance } from './datos'
import { Examen } from './Examen'
import { FormTema } from './FormTema'
import { Indicadores } from './Indicadores'
import { MisCapacitaciones, PorCalificarLista } from './MisCapacitaciones'

/** Rol en Capacitaciones, igual que en la base de datos (app.rol_capacitaciones). */
export const gestionaCapacitaciones = (p: Perfil) => ['admin_empresa', 'admin_sede', 'gestor'].includes(p.rolCodigo ?? '')

/**
 * Capacitaciones (pedido del dueño, 30/11/2026). Rutas:
 *   #/capacitaciones[/temario|/temas|/mias]   pestañas según el rol (01/12/2026): Temario (indicadores por grupo),
 *                                             Temas (por calificar y lista de temas) y Mis capacitaciones
 *   #/capacitaciones/tema/nuevo         crear un tema
 *   #/capacitaciones/tema/<id>/editar   editar un tema
 *   #/capacitaciones/tema/<id>          dar el examen (es el enlace que se copia y se envía a cada trabajador)
 */
export function Capacitaciones({ perfil, ruta, online }: { perfil: Perfil; ruta: string[]; online: boolean }) {
  if (ruta[1] === 'tema' && ruta[2] === 'nuevo' && gestionaCapacitaciones(perfil)) return <FormTema key="nuevo" id={null} perfil={perfil} online={online} />
  if (ruta[1] === 'tema' && ruta[2] && ruta[3] === 'editar' && gestionaCapacitaciones(perfil)) return <FormTema key={ruta[2]} id={ruta[2]} perfil={perfil} online={online} />
  if (ruta[1] === 'tema' && ruta[2] && !ruta[3]) return <Examen key={ruta[2]} temaId={ruta[2]} perfil={perfil} online={online} />
  return <Temas perfil={perfil} online={online} pestana={ruta[1]} />
}

type Pestana = 'temario' | 'temas' | 'mias'

function Temas({ perfil, online, pestana }: { perfil: Perfil; online: boolean; pestana?: string }) {
  const [temas, setTemas] = useState<Tema[] | null>(null)
  const [unidades, setUnidades] = useState<Unidad[]>([])
  const [error, setError] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState<string | null>(null)
  const general = perfil.rolCodigo === 'admin_empresa'
  const gestiona = gestionaCapacitaciones(perfil)
  // Usuario gestor: ve los indicadores (sin crear ni editar). Usuario: solo su avance y sus temas (decisión del dueño, 30/11/2026).
  const veIndicadores = gestiona || perfil.rolCodigo === 'usuario_gestor'

  const cargar = useCallback(() => {
    if (!perfil.empresaId || !veIndicadores) return
    Promise.all([gestiona ? leerGrupos() : Promise.resolve([]), listarTemas(), leerUnidades(perfil.empresaId)]).then(
      ([, t, u]) => (setTemas(t), setUnidades(u), setError(null)),
      (e) => setError((e as Error).message),
    )
  }, [perfil.empresaId, veIndicadores, gestiona])
  useEffect(() => {
    if (online) cargar() // eslint-disable-line react-hooks/set-state-in-effect
  }, [online, cargar])

  const nombreArea = useMemo(() => {
    const m = new Map(unidades.map((u) => [u.id, u.nombre]))
    return (id: string) => m.get(id) ?? 'área retirada'
  }, [unidades])
  // Puedo editar un tema de toda la empresa si soy administrador general; uno de sede, si tengo esa sede.
  const puedoEditar = (t: Tema) => gestiona && (general || (t.sede_id !== null && perfil.sedes.some((s) => s.id === t.sede_id)))

  async function alternar(t: Tema) {
    setOcupado(t.id)
    setError(null)
    try {
      await cambiarEstado(t.id, t.estado === 'lanzado' ? 'inactivo' : 'lanzado')
      cargar()
    } catch (e) {
      setError(`«${t.titulo}»: ${(e as Error).message}`)
    } finally {
      setOcupado(null)
    }
  }

  // Pestañas como en «Inspección de bomba» (pedido del dueño, 01/12/2026). Cada rol ve las suyas.
  const pestanas: { v: Pestana; texto: string; icono: ReactNode }[] = [
    ...(veIndicadores ? [{ v: 'temario' as const, texto: 'Temario', icono: <PieChart size={16} aria-hidden="true" /> }] : []),
    ...(gestiona ? [{ v: 'temas' as const, texto: 'Temas', icono: <ListChecks size={16} aria-hidden="true" /> }] : []),
    { v: 'mias', texto: 'Mis capacitaciones', icono: <UserCheck size={16} aria-hidden="true" /> },
  ]
  const activa: Pestana = pestanas.find((p) => p.v === pestana)?.v ?? pestanas[0].v
  const elegir = (v: Pestana) => ir(`/capacitaciones/${v}`)
  // Flechas, inicio y fin mueven la pestaña (teclado), igual que en las bombas.
  const teclas = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = pestanas.findIndex((p) => p.v === activa)
    const j = e.key === 'ArrowRight' ? (i + 1) % pestanas.length : e.key === 'ArrowLeft' ? (i + pestanas.length - 1) % pestanas.length : e.key === 'Home' ? 0 : e.key === 'End' ? pestanas.length - 1 : -1
    if (j < 0) return
    e.preventDefault()
    elegir(pestanas[j].v)
    requestAnimationFrame(() => document.getElementById(`cap-pest-${pestanas[j].v}`)?.focus())
  }

  return (
    <div className="detalle capacitaciones">
      <header className="detalle-cab">
        <h1>
          <GraduationCap size={26} aria-hidden="true" /> Capacitaciones
        </h1>
        <p>
          {gestiona
            ? 'Temas de capacitación con su evaluación. Un tema inactivo no le aparece a nadie; al lanzarlo, le aparece a quienes aplica.'
            : veIndicadores
              ? 'El avance de las capacitaciones de tus sedes y tus propios temas.'
              : 'Tu avance y los temas de capacitación que te tocan.'}
        </p>
      </header>
      {!online ? (
        <p className="nota">Capacitaciones necesita señal.</p>
      ) : !veIndicadores ? (
        <MisCapacitaciones conAvance />
      ) : (
        <>
        <div className="pestanas" role="tablist" aria-label="Secciones de Capacitaciones" onKeyDown={teclas}>
          {pestanas.map((p) => (
            <button key={p.v} id={`cap-pest-${p.v}`} type="button" role="tab" aria-selected={activa === p.v} aria-controls="cap-pest-panel" tabIndex={activa === p.v ? 0 : -1} onClick={() => elegir(p.v)}>
              {p.icono} {p.texto}
            </button>
          ))}
        </div>
        <div className="pestana-panel" id="cap-pest-panel" role="tabpanel" aria-labelledby={`cap-pest-${activa}`}>
        {activa === 'temario' && (temas ? <Indicadores perfil={perfil} temas={temas} unidades={unidades} /> : error ? <Aviso>{error}</Aviso> : <p className="nota">Cargando…</p>)}
        {activa === 'temas' && gestiona && <PorCalificarLista yo={perfil.id} onCambio={cargar} />}
        {activa === 'temas' && gestiona && (
        <Seccion
          titulo="Temas"
          accion={
            gestiona && (
              <button className="btn" type="button" onClick={() => ir('/capacitaciones/tema/nuevo')}>
                <Plus size={18} aria-hidden="true" /> Agregar nuevo tema
              </button>
            )
          }
        >
          <Aviso>{error}</Aviso>
          {temas === null ? (
            <p className="nota">Cargando…</p>
          ) : !temas.length ? (
            <p className="nota">Todavía no hay temas. {gestiona ? 'Crea el primero con «Agregar nuevo tema».' : ''}</p>
          ) : (
            <div className="tabla-scroll">
              <table className="tabla cap-tabla">
                <thead>
                  <tr>
                    <th>Tema</th>
                    <th>Grupo</th>
                    <th>Dónde</th>
                    <th>A quién</th>
                    <th>Preguntas</th>
                    <th>Estado</th>
                    {gestiona && <th><span className="solo-lectores">Acciones</span></th>}
                  </tr>
                </thead>
                <tbody>
                  {temas.map((t) => (
                    <tr key={t.id}>
                      <td>
                        <b>{t.titulo}</b>
                        <small className="cap-sub">
                          {t.obligatorio ? 'Obligatorio' : 'Opcional'} · Nota mínima {Number(t.nota_minima)}
                          {t.vigencia_meses ? ` · Se renueva cada ${t.vigencia_meses} meses` : ' · Una sola vez'}
                          {t.con_video && (
                            <>
                              {' · '}
                              <Video size={12} aria-hidden="true" /> Con video
                            </>
                          )}
                        </small>
                      </td>
                      <td>{t.cap_grupos?.nombre ?? '—'}</td>
                      <td>{t.sede_id ? t.sedes?.nombre : 'Toda la empresa'}</td>
                      <td>{textoAlcance(t, nombreArea)}</td>
                      <td>{t.cap_preguntas?.[0]?.count ?? 0}</td>
                      <td>
                        <span className={`cap-estado cap-${t.estado}`}>{t.estado === 'lanzado' ? 'Lanzado' : 'Inactivo'}</span>
                        {puedoEditar(t) && t.puntos && (() => {
                          const suma = Math.round(100 * t.puntos.reduce((s, x) => s + (x.opcional ? 0 : Number(x.puntaje)), 0)) / 100
                          return suma !== 20 ? <small className="cap-sub cap-borrador">{t.estado === 'inactivo' ? 'Borrador · ' : ''}suma {suma.toLocaleString('es-PE')} de 20</small> : null
                        })()}
                      </td>
                      {gestiona && (
                        <td className="cap-acciones">
                          {puedoEditar(t) && (
                            <>
                              <button className="btn-link" type="button" onClick={() => ir(`/capacitaciones/tema/${t.id}/editar`)}>
                                <Pencil size={14} aria-hidden="true" /> Editar
                              </button>
                              <button className="btn-link" type="button" disabled={ocupado === t.id} onClick={() => void alternar(t)}>
                                {t.estado === 'lanzado' ? <Power size={14} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}{' '}
                                {t.estado === 'lanzado' ? 'Pasar a inactivo' : 'Lanzar'}
                              </button>
                            </>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Seccion>
        )}
        {activa === 'mias' && <MisCapacitaciones conAvance />}
        </div>
        </>
      )}
    </div>
  )
}
