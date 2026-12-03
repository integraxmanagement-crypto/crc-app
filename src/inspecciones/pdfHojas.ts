// PDF con varias hojas (botiquines, 03/12/2026): una hoja `.hoja-excel` dibujada en pantalla por cada botiquín inspeccionado, cada una
// desde una página nueva, en A4 vertical o apaisado según su Excel. Misma forma que pdfDeHoja (pdf.ts), repetida por hoja.
const MARGEN_MM = 8
const A4 = { vertical: [210, 297], horizontal: [297, 210] } as const

export async function pdfDeHojas(hojas: HTMLElement[]): Promise<Blob> {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import('html2canvas-pro'), import('jspdf')])
  let pdf: InstanceType<typeof jsPDF> | null = null
  for (const hoja of hojas) {
    const horizontal = hoja.classList.contains('hoja-excel-h')
    const lienzo = hoja.querySelector<HTMLElement>('.hoja-excel-lienzo')
    if (!lienzo) continue
    const ancho = parseFloat(lienzo.style.width) || lienzo.offsetWidth
    const alto = parseFloat(lienzo.style.height) || lienzo.offsetHeight
    // Se fotografía a su tamaño natural, aparte de la pantalla, sin el «zoom» que usa para ajustarse al papel.
    const aparte = document.createElement('div')
    aparte.style.cssText = `position:fixed;left:-100000px;top:0;width:${ancho}px;background:#fff;`
    const copia = hoja.cloneNode(true) as HTMLElement
    copia.style.display = 'block'
    const lienzoCopia = copia.querySelector<HTMLElement>('.hoja-excel-lienzo')!
    lienzoCopia.style.zoom = 'normal'
    aparte.appendChild(copia)
    document.body.appendChild(aparte)
    try {
      const escala = Math.min(3, Math.max(2, 2400 / ancho))
      const foto = await html2canvas(lienzoCopia, { scale: escala, backgroundColor: '#fff', useCORS: true, logging: false, width: ancho, height: alto })
      const orientacion = horizontal ? 'landscape' : 'portrait'
      const [pw, ph] = A4[horizontal ? 'horizontal' : 'vertical']
      const util = { w: pw - 2 * MARGEN_MM, h: ph - 2 * MARGEN_MM }
      if (!pdf) pdf = new jsPDF({ orientation: orientacion, unit: 'mm', format: 'a4', compress: true })
      else pdf.addPage('a4', orientacion)
      const altoAjustado = (util.w * foto.height) / foto.width
      if (altoAjustado <= util.h * 1.35) {
        // Cabe en una página (si pasa poco del alto, se reduce para que quepa entera).
        const k = Math.min(1, util.h / altoAjustado)
        const w = util.w * k
        pdf.addImage(foto.toDataURL('image/jpeg', 0.95), 'JPEG', MARGEN_MM + (util.w - w) / 2, MARGEN_MM, w, altoAjustado * k, undefined, 'FAST')
        continue
      }
      const pxPorMm = foto.width / util.w
      const altoPaginaPx = Math.floor(util.h * pxPorMm)
      for (let y = 0, pagina = 0; y < foto.height; y += altoPaginaPx, pagina++) {
        const h = Math.min(altoPaginaPx, foto.height - y)
        const trozo = document.createElement('canvas')
        trozo.width = foto.width
        trozo.height = h
        const g = trozo.getContext('2d')!
        g.fillStyle = '#fff'
        g.fillRect(0, 0, trozo.width, trozo.height)
        g.drawImage(foto, 0, y, foto.width, h, 0, 0, foto.width, h)
        if (pagina > 0) pdf.addPage('a4', orientacion)
        pdf.addImage(trozo.toDataURL('image/jpeg', 0.95), 'JPEG', MARGEN_MM, MARGEN_MM, util.w, h / pxPorMm, undefined, 'FAST')
      }
    } finally {
      aparte.remove()
    }
  }
  if (!pdf) throw new Error('No se encontraron hojas para el PDF.')
  return pdf.output('blob')
}

/** Ofrece un archivo para guardar en el equipo. */
export function descargarBlob(blob: Blob, nombre: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nombre.replace(/[\\/:*?"<>|]+/g, '-')
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
