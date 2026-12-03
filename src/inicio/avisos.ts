import { useEffect, useState } from 'react'
import { supabase } from '../supabase'

/** Lo que espera a la persona: planes de acción a su cargo, firmas pendientes, solicitudes de cambio y capacitaciones (01/12/2026). */
// Estadísticas (03/12/2026): sedes que puedo llenar con el mes anterior sin llenar o el último trimestre cerrado sin su análisis.
export type Avisos = { hallazgos: number; firmas: number; solicitudes: number; capacitaciones: number; capacitaciones_nuevas: number; estadisticas_meses: number; estadisticas_trimestres: number }
const NADA: Avisos = { hallazgos: 0, firmas: 0, solicitudes: 0, capacitaciones: 0, capacitaciones_nuevas: 0, estadisticas_meses: 0, estadisticas_trimestres: 0 }
const CADA_MS = 120_000

/**
 * Avisos de la campana en UNA sola llamada al servidor (antes eran 3 o 4 consultas cada 2 minutos).
 * Se revisa cada 2 minutos con señal; con la pestaña oculta no se consulta, y al volver a verla se pone al día.
 */
export function useAvisos(cuenta: string | null, online: boolean): Avisos {
  const [avisos, setAvisos] = useState<Avisos>(NADA)
  useEffect(() => {
    if (!supabase || !cuenta || !online) return
    const cliente = supabase
    let vivo = true
    let ultima = 0
    const leer = () => {
      if (document.hidden) return
      ultima = Date.now()
      cliente.rpc('mis_avisos').then(
        ({ data, error }) => {
          if (vivo && !error && data) setAvisos({ ...NADA, ...(data as Partial<Avisos>) })
        },
        () => {},
      )
    }
    const alVolver = () => {
      if (!document.hidden && Date.now() - ultima >= CADA_MS) leer()
    }
    leer()
    const cada = setInterval(leer, CADA_MS)
    document.addEventListener('visibilitychange', alVolver)
    return () => {
      vivo = false
      clearInterval(cada)
      document.removeEventListener('visibilitychange', alVolver)
    }
  }, [cuenta, online])
  return cuenta && online ? avisos : NADA
}
