// Entrega de archivos generados (pedido del dueño, 17/11/2026): al generar un Excel o un PDF ya no se descarga solo; se abre una ventana
// (src/salida.tsx) con «Imprimir», «Compartir» y «Guardar en el equipo». Este archivo solo avisa a esa ventana; no importa nada para
// que cualquier módulo pueda usarlo sin ciclos.
import type { VistaHoja } from './inspecciones/excelVista'

export type VistaListaParaHoja = { vista: VistaHoja; medias: Map<string, Uint8Array>; nombre: string }

/** Un archivo listo. `bytes`: el Excel de origen; `vista`: la hoja ya dibujada. Con cualquiera de los dos se puede imprimir la hoja. */
export type Entrega = { blob: Blob; nombre: string; tipo: 'pdf' | 'xlsx'; bytes?: Uint8Array; vista?: VistaListaParaHoja }
export type Aviso = { clase: 'entrega'; entrega: Entrega } | { clase: 'vista'; bytes: Uint8Array; nombre: string }

let oyente: ((a: Aviso) => void) | null = null

export function escucharEntregas(f: (a: Aviso) => void) {
  oyente = f
  return () => {
    if (oyente === f) oyente = null
  }
}

/** Guarda el archivo en el equipo directamente (cuando la ventana de entrega no está disponible). */
export function guardarEnEquipo(blob: Blob, nombre: string) {
  const enlace = document.createElement('a')
  enlace.href = URL.createObjectURL(blob)
  enlace.download = nombre
  enlace.click()
  setTimeout(() => URL.revokeObjectURL(enlace.href), 10_000)
}

export function entregarArchivo(entrega: Entrega) {
  if (oyente) oyente({ clase: 'entrega', entrega })
  else guardarEnEquipo(entrega.blob, entrega.nombre)
}

/** Abre la vista previa de cómo se vería el PDF de este Excel. */
export function previsualizarExcel(bytes: Uint8Array, nombre: string) {
  oyente?.({ clase: 'vista', bytes, nombre })
}
