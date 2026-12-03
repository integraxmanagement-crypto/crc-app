// PDF del registro de estadísticas (03/12/2026): las hojas de Hoja.tsx, una por página A4 apaisada. Librerías cargadas al pedirlo.
/** Fotografía cada hoja y arma un PDF A4 apaisado, una hoja por página (ajustada a la página). */
export async function pdfDeHojas(contenedor: HTMLElement): Promise<Blob> {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import('html2canvas-pro'), import('jspdf')])
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true })
  const hojas = [...contenedor.querySelectorAll<HTMLElement>('.est-hoja')]
  const util = { w: 297 - 16, h: 210 - 16 }
  for (let i = 0; i < hojas.length; i++) {
    const foto = await html2canvas(hojas[i], { scale: 2, backgroundColor: '#fff', logging: false })
    const k = Math.min(util.w / foto.width, util.h / foto.height)
    const w = foto.width * k
    const h = foto.height * k
    if (i > 0) pdf.addPage()
    pdf.addImage(foto.toDataURL('image/jpeg', 0.95), 'JPEG', 8 + (util.w - w) / 2, 8, w, h, undefined, 'FAST')
  }
  return pdf.output('blob')
}
