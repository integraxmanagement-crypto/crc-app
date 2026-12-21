import { GraduationCap, ListChecks, PieChart, UserCheck } from 'lucide-react'
import { type KeyboardEvent, type ReactNode, useCallback, useEffect, useMemo, useState } from 'react'
import { leerUnidades } from '../areas'
import { Aviso } from '../empresas/campos'
import { ir } from '../ruta'
import type { Perfil } from '../sesion'
import type { Unidad } from '../usuarios/datos'
import './capacitaciones.css'
import { type Tema, cambiarEstado, leerGrupos, listarTemas } from './datos'
import { Examen } from './Examen'
import { FormTema } from './FormTema'
import { Indicadores } from './Indicadores'
import { MisCapacitaciones, PorCalificarLista } from './MisCapacitaciones'
import { TablaTemas } from './TablaTemas'

/** Rol en Capacitaciones, igual que en la base de datos (app.rol_capacitaciones). */
export const gestionaCapacitaciones = (p: Perfil) => ['admin_empresa', 'admin_sede', 'gestor'].includes(p.rolCodigo ?? '')

/**
 * Capacitaciones (pedido del dueño, 30/11/2026). Rutas:
 *   #/capacitaciones[/indicadores|/temas|/mias]   pestañas según el rol (01/12/2026): Indicadores (por grupo; antes «Temario», 19/12/2026),
 *                                             Temas (por calificar y lista de temas) y Mis capacitaciones
 *   #/capacitaciones/tema/nuevo[/<año>] crear un tema (en el año indicado)
 *   #/capacitaciones/tema/<id>/editar   editar un tema
 *   #/capacitaciones/tema/<id>          dar el examen (es el enlace que se copia y se envía a cada trabajador)
 */
export function Capacitaciones({ perfil, ruta, online }: { perfil: Perfil; ruta: string[]; online: boolean }) {
  if (ruta[1] === 'tema' && ruta[2] === 'nuevo' && gestionaCapacitaciones(perfil)) return <FormTema key={`nuevo-${ruta[3] ?? ''}`} id={null} anioInicial={Number(ruta[3]) || undefined} perfil={perfil} online={online} />
  if (ruta[1] === 'tema' && ruta[2] && ruta[3] === 'editar' && gestionaCapacitaciones(perfil)) return <FormTema key={ruta[2]} id={ruta[2]} perfil={perfil} online={online} />
  if (ruta[1] === 'tema' && ruta[2] && !ruta[3]) return <Examen key={ruta[2]} temaId={ruta[2]} perfil={perfil} online={online} />
  return <Temas perfil={perfil} online={online} pestana={ruta[1]} />
}

type Pestana = 'indicadores' | 'temas' | 'mias'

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
    ...(veIndicadores ? [{ v: 'indicadores' as const, texto: 'Indicadores', icono: <PieChart size={16} aria-hidden="true" /> }] : []),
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
        {activa === 'indicadores' && (temas ? <Indicadores perfil={perfil} temas={temas} unidades={unidades} /> : error ? <Aviso>{error}</Aviso> : <p className="nota">Cargando…</p>)}
        {activa === 'temas' && gestiona && <PorCalificarLista yo={perfil.id} onCambio={cargar} />}
        {activa === 'temas' && gestiona && (
          <TablaTemas temas={temas} nombreArea={nombreArea} gestiona={gestiona} puedoEditar={puedoEditar} ocupado={ocupado} alternar={(t) => void alternar(t)} error={error} onCambio={cargar} />
        )}
        {activa === 'mias' && <MisCapacitaciones conAvance />}
        </div>
        </>
      )}
    </div>
  )
}
