import { plural } from '../plural'
import { Bell, GraduationCap, Inbox, LineChart, ListChecks, PenLine } from 'lucide-react'
import { useMenu } from '../hooks'
import { ir } from '../ruta'
import type { Avisos } from './avisos'

/**
 * Campana de avisos de la barra (revisión de diseño, obs. 8a). El círculo rojo cuenta lo que espera a la persona:
 * firmas pendientes y hallazgos asignados. Los eventos del PASST, los mensajes y el «sin leer» (obs. 8b, 8c y 8e)
 * esperan la decisión del dueño con Cowork, porque son alcance nuevo o necesitan tablas.
 */
export function Campana({ avisos, resuelve = false }: { avisos: Avisos; resuelve?: boolean }) {
  const { abierto, setAbierto, caja } = useMenu<HTMLDivElement>()
  // Los números llegan juntos del servidor (una llamada cada 2 minutos; ver avisos.ts).
  const { firmas, hallazgos, solicitudes, capacitaciones = 0, capacitaciones_nuevas: nuevas = 0, estadisticas_meses: estMes = 0, estadisticas_trimestres: estTrim = 0 } = avisos
  const total = firmas + hallazgos + solicitudes + capacitaciones + estMes + estTrim

  const elegir = (ruta: string) => () => {
    setAbierto(false)
    ir(ruta)
  }

  return (
    <div className="perfil-menu campana" ref={caja}>
      <button type="button" aria-haspopup="menu" aria-expanded={abierto} title="Avisos" aria-label={total ? `Avisos: ${plural(total, 'pendiente', 'pendientes')}` : 'Avisos'} onClick={() => setAbierto((a) => !a)}>
        <Bell size={18} aria-hidden="true" />
        {total > 0 && <span className="campana-numero">{total > 99 ? '99+' : total}</span>}
      </button>
      {abierto && (
        <div className="perfil-lista" role="menu">
          <p className="perfil-quien">
            <b>Avisos</b>
          </p>
          {hallazgos > 0 && (
            <button type="button" role="menuitem" onClick={elegir('/hallazgos')}>
              <ListChecks size={18} aria-hidden="true" /> Tienes {hallazgos === 1 ? '1 plan de acción asignado' : `${hallazgos} planes de acción asignados`} por cerrar
            </button>
          )}
          {solicitudes > 0 && (
            <button type="button" role="menuitem" onClick={elegir('/solicitudes')}>
              <Inbox size={18} aria-hidden="true" /> {resuelve ? `Tienes ${solicitudes === 1 ? '1 solicitud o aviso' : `${solicitudes} solicitudes o avisos`} de los gestores` : `Tienes ${solicitudes} respuesta(s) a tus solicitudes`}
            </button>
          )}
          {/* Capacitaciones (01/12/2026): al lanzar un tema, le aparece a cada persona a la que le toca. «Nueva»: lanzada hace 7 días o menos. */}
          {capacitaciones > 0 && (
            <button type="button" role="menuitem" onClick={elegir('/capacitaciones')}>
              <GraduationCap size={18} aria-hidden="true" />{' '}
              {nuevas > 0
                ? `${nuevas === 1 ? 'Se agregó 1 capacitación nueva' : `Se agregaron ${nuevas} capacitaciones nuevas`} · tienes ${capacitaciones === 1 ? '1 pendiente' : `${capacitaciones} pendientes`}`
                : `Tienes ${capacitaciones === 1 ? '1 capacitación pendiente' : `${capacitaciones} capacitaciones pendientes`}`}
            </button>
          )}
          {/* Estadísticas (03/12/2026): mensual (1era parte del mes anterior) y trimestral (2da parte del último trimestre cerrado). */}
          {estMes > 0 && (
            <button type="button" role="menuitem" onClick={elegir('/estadisticas')}>
              <LineChart size={18} aria-hidden="true" /> {estMes === 1 ? 'Falta llenar las estadísticas del mes pasado' : `Faltan las estadísticas del mes pasado en ${estMes} sedes`}
            </button>
          )}
          {estTrim > 0 && (
            <button type="button" role="menuitem" onClick={elegir('/estadisticas')}>
              <LineChart size={18} aria-hidden="true" /> {estTrim === 1 ? 'Falta el análisis trimestral de estadísticas' : `Falta el análisis trimestral de estadísticas en ${estTrim} sedes`}
            </button>
          )}
          {firmas > 0 && (
            <button type="button" role="menuitem" onClick={elegir('/firmas')}>
              <PenLine size={18} aria-hidden="true" /> Tienes {firmas === 1 ? '1 firma pendiente' : `${firmas} firmas pendientes`}
            </button>
          )}
          {total === 0 && <p className="campana-vacia">No tienes avisos.</p>}
        </div>
      )}
    </div>
  )
}
