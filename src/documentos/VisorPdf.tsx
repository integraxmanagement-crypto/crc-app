import { useEffect, useRef, useState } from 'react'

/**
 * Muestra un PDF página por página como imagen, sin botón de descarga ni enlace al archivo (pedido del dueño, 01/12/2026:
 * los documentos públicos solo se ven). Usa pdf.js (Mozilla, gratuito), que se carga solo cuando se abre un documento.
 * Se usa la versión «legacy» para que funcione también en celulares antiguos. Una captura de pantalla no se puede impedir.
 */
export function VisorPdf({ datos, titulo }: { datos: ArrayBuffer; titulo: string }) {
  const caja = useRef<HTMLDivElement>(null)
  const [estado, setEstado] = useState<string | null>('Abriendo el documento…')

  useEffect(() => {
    let cancelado = false
    const contenedor = caja.current
    if (!contenedor) return
    contenedor.replaceChildren()
    let destruir: (() => void) | null = null

    ;(async () => {
      const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
      const trabajador = await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')
      pdfjs.GlobalWorkerOptions.workerSrc = trabajador.default
      // Se pasa una copia: pdf.js se queda con los datos y el original sirve si se vuelve a dibujar.
      const tarea = pdfjs.getDocument({ data: new Uint8Array(datos.slice(0)), isEvalSupported: false })
      destruir = () => void tarea.destroy()
      const pdf = await tarea.promise
      if (cancelado) return
      setEstado(null)
      const ancho = Math.max(280, contenedor.clientWidth)
      const densidad = Math.min(window.devicePixelRatio || 1, 2)
      for (let n = 1; n <= pdf.numPages && !cancelado; n++) {
        const pagina = await pdf.getPage(n)
        const base = pagina.getViewport({ scale: 1 })
        const vista = pagina.getViewport({ scale: (ancho / base.width) * densidad })
        const lienzo = document.createElement('canvas')
        lienzo.width = Math.floor(vista.width)
        lienzo.height = Math.floor(vista.height)
        lienzo.style.width = `${Math.floor(vista.width / densidad)}px`
        lienzo.setAttribute('role', 'img')
        lienzo.setAttribute('aria-label', `${titulo}, página ${n} de ${pdf.numPages}`)
        lienzo.oncontextmenu = (e) => e.preventDefault()
        contenedor.append(lienzo)
        await pagina.render({ canvasContext: lienzo.getContext('2d')!, viewport: vista }).promise
      }
    })().catch(() => {
      if (!cancelado) setEstado('No se pudo mostrar el documento.')
    })

    return () => {
      cancelado = true
      destruir?.()
    }
  }, [datos, titulo])

  return (
    <div className="doc-visor" onContextMenu={(e) => e.preventDefault()}>
      {estado && <p className="nota" role="status">{estado}</p>}
      <div ref={caja} className="doc-visor-paginas" />
    </div>
  )
}
