// Programa anual en Documentos (pedido del dueño, 02/12/2026): la hoja de «línea base» (solo lo programado) ya dibujada en pantalla
// se convierte en PDF y se sube como el documento «Programa anual de SST», clase «Programas». Lo publica quien aprueba el programa.
import { useEffect } from 'react'
import { publicarProgramaEnDocumentos } from '../documentos/datos'
import { pdfDeHoja } from '../inspecciones/pdf'

/** Cuando la hoja ya está dibujada, arma el PDF, lo sube a Documentos y avisa. `limpiar` la quita de la pantalla. */
export function usePublicarEnDocumentos(vista: { programa: string } | null, limpiar: () => void, avisar: (texto: string, mal?: boolean) => void) {
  useEffect(() => {
    if (!vista) return
    let vivo = true
    // Un momento para que la hoja y sus imágenes terminen de dibujarse (igual que el PDF que se descarga).
    const t = setTimeout(() => {
      const hojas = document.querySelectorAll<HTMLElement>('body > .hoja-excel')
      const hoja = hojas[hojas.length - 1]
      ;(async () => {
        if (!hoja) throw new Error('No se encontró la hoja del programa.')
        await publicarProgramaEnDocumentos(vista.programa, await pdfDeHoja(hoja))
      })()
        .then(() => vivo && avisar('El programa se publicó en Documentos (clase «Programas»), solo con lo programado.'))
        .catch((e) => vivo && avisar(`No se pudo publicar en Documentos: ${(e as Error).message}`, true))
        .finally(() => vivo && limpiar())
    }, 400)
    return () => {
      vivo = false
      clearTimeout(t)
    }
    // limpiar y avisar cambian en cada pintado; solo importa cuando aparece una hoja nueva.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vista])
}
