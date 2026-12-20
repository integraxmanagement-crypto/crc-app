// Documentos de la elección (17/12/2026): un mismo modelo se entrega en PDF (jsPDF, texto real) o en Word (.docx armado aquí, sin
// librerías nuevas). El encabezado lleva el logo y el nombre de la empresa que lo descarga; nada de Negusa queda fijo.
import { crearZip, escaparXml } from '../carga/xlsx'
import { entregarArchivo, guardarEnEquipo } from '../entrega'

export type Trozo = { texto: string; negrita?: boolean; subrayado?: boolean }
export type Texto = string | Trozo[]
export type Bloque =
  | { t: 'titulo'; texto: string }
  | { t: 'subtitulo'; texto: string }
  | { t: 'parrafo'; texto: Texto; alinear?: 'izquierda' | 'centro' | 'derecha' | 'justificado'; pequeno?: boolean }
  | { t: 'lista'; items: Texto[] }
  | { t: 'tabla'; anchos: number[]; filas: Texto[][]; cabecera?: boolean }
  | { t: 'firmas'; personas: { nombre: string; cargo: string }[] }
  | { t: 'espacio'; alto?: number }
  | { t: 'salto' }

export type Logo = { bytes: Uint8Array; tipo: 'png' | 'jpeg'; ancho: number; alto: number }
export type Documento = { nombre: string; empresa: string; ruc: string; logo: Logo | null; bloques: Bloque[] }

const trozos = (t: Texto): Trozo[] => (typeof t === 'string' ? [{ texto: t }] : t)
const limpio = (s: string) => s.replace(/[\\/:*?"<>|]+/g, '-').trim()

// ═════════════════ PDF ═════════════════
export async function descargarPdf(doc: Documento) {
  const { jsPDF } = await import('jspdf')
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', compress: true })
  const M = 20
  const ANCHO = 210 - 2 * M
  const ALTO_UTIL = 297 - M
  let y = 0
  const lh = (tam: number) => tam * 0.42 // alto de línea en mm

  function encabezado() {
    y = 12
    let x = M
    if (doc.logo) {
      const h = 14
      const w = Math.min(40, (doc.logo.ancho / doc.logo.alto) * h)
      const hh = (w / doc.logo.ancho) * doc.logo.alto
      pdf.addImage(doc.logo.bytes, doc.logo.tipo === 'png' ? 'PNG' : 'JPEG', x, y, w, hh)
      x += w + 4
    }
    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(9)
    const nombreEmpresa: string[] = pdf.splitTextToSize(doc.empresa, Math.max(40, 210 - M - x)).slice(0, 2)
    nombreEmpresa.forEach((t, k) => pdf.text(t, 210 - M, y + 4 + k * 4, { align: 'right' }))
    pdf.setFont('helvetica', 'normal')
    pdf.text(`RUC ${doc.ruc}`, 210 - M, y + 4 + nombreEmpresa.length * 4, { align: 'right' })
    pdf.setDrawColor(180)
    pdf.line(M, y + 17, 210 - M, y + 17)
    y += 24
  }
  function nueva() {
    pdf.addPage()
    encabezado()
  }
  function hayLugar(alto: number) {
    if (y + alto > ALTO_UTIL) nueva()
  }

  // Escribe texto con partes en negrita, partido en líneas del ancho dado. Devuelve las líneas (para medir) o las dibuja.
  type Palabra = { s: string; b: boolean; u: boolean; w: number }
  function palabras(t: Texto, tam: number): Palabra[] {
    pdf.setFontSize(tam)
    const res: Palabra[] = []
    for (const tr of trozos(t)) {
      pdf.setFont('helvetica', tr.negrita ? 'bold' : 'normal')
      for (const [i, linea] of tr.texto.split('\n').entries()) {
        if (i > 0) res.push({ s: '\n', b: false, u: false, w: 0 })
        for (const p of linea.split(/(\s+)/)) if (p) res.push({ s: p, b: !!tr.negrita, u: !!tr.subrayado, w: pdf.getTextWidth(p) })
      }
    }
    return res
  }
  function lineas(t: Texto, tam: number, ancho: number): Palabra[][] {
    const ls: Palabra[][] = [[]]
    let w = 0
    for (const p of palabras(t, tam)) {
      if (p.s === '\n') { ls.push([]); w = 0; continue }
      const espacio = /^\s+$/.test(p.s)
      if (!espacio && w + p.w > ancho && ls[ls.length - 1].length) { ls.push([]); w = 0 }
      if (espacio && !ls[ls.length - 1].length) continue
      ls[ls.length - 1].push(p)
      w += p.w
    }
    return ls.map((l) => { while (l.length && /^\s+$/.test(l[l.length - 1].s)) l.pop(); return l })
  }
  function dibujarLinea(l: Palabra[], x: number, yy: number, tam: number, ancho: number, alinear: string, ultima: boolean) {
    pdf.setFontSize(tam)
    const total = l.reduce((s, p) => s + p.w, 0)
    const huecos = l.filter((p) => /^\s+$/.test(p.s)).length
    let extra = 0
    let cx = x
    if (alinear === 'centro') cx = x + (ancho - total) / 2
    else if (alinear === 'derecha') cx = x + ancho - total
    else if (alinear === 'justificado' && !ultima && huecos) extra = (ancho - total) / huecos
    for (const p of l) {
      if (/^\s+$/.test(p.s)) { cx += p.w + extra; continue }
      pdf.setFont('helvetica', p.b ? 'bold' : 'normal')
      pdf.text(p.s, cx, yy)
      if (p.u) pdf.line(cx, yy + 0.6, cx + p.w, yy + 0.6)
      cx += p.w
    }
  }
  function parrafo(t: Texto, tam: number, alinear: string, x = M, ancho = ANCHO) {
    const ls = lineas(t, tam, ancho)
    for (const [i, l] of ls.entries()) {
      hayLugar(lh(tam) + 1)
      y += lh(tam)
      dibujarLinea(l, x, y, tam, ancho, alinear, i === ls.length - 1)
    }
  }

  encabezado()
  for (const b of doc.bloques) {
    if (b.t === 'titulo') {
      y += 2
      parrafo([{ texto: b.texto, negrita: true }], 11.5, 'centro')
      y += 4
    } else if (b.t === 'subtitulo') {
      y += 2
      parrafo([{ texto: b.texto, negrita: true }], 10.5, 'izquierda')
      y += 1.5
    } else if (b.t === 'parrafo') {
      parrafo(b.texto, b.pequeno ? 8.5 : 10, b.alinear ?? 'justificado')
      y += 2.5
    } else if (b.t === 'lista') {
      for (const it of b.items) {
        hayLugar(5)
        pdf.setFont('helvetica', 'normal')
        pdf.setFontSize(10)
        pdf.text('•', M + 2, y + lh(10))
        parrafo(it, 10, 'izquierda', M + 7, ANCHO - 7)
        y += 1
      }
      y += 1.5
    } else if (b.t === 'tabla') {
      const suma = b.anchos.reduce((s, a) => s + a, 0)
      const cols = b.anchos.map((a) => (a / suma) * ANCHO)
      for (const [fi, fila] of b.filas.entries()) {
        const negr = b.cabecera && fi === 0
        const contenido = fila.map((c, ci) => lineas(negr ? [{ texto: typeof c === 'string' ? c : c.map((t) => t.texto).join(''), negrita: true }] : c, 9, cols[ci] - 3))
        const alto = Math.max(...contenido.map((ls) => ls.length)) * lh(9) + 3
        hayLugar(alto)
        let x = M
        for (const [ci, ls] of contenido.entries()) {
          if (negr) { pdf.setFillColor(235, 238, 242); pdf.rect(x, y, cols[ci], alto, 'F') }
          pdf.setDrawColor(120)
          pdf.rect(x, y, cols[ci], alto)
          ls.forEach((l, k) => dibujarLinea(l, x + 1.5, y + 1.5 + lh(9) * (k + 1) - 0.6, 9, cols[ci] - 3, negr ? 'centro' : 'izquierda', true))
          x += cols[ci]
        }
        y += alto
      }
      y += 4
    } else if (b.t === 'firmas') {
      // Nombre y cargo se parten en líneas del ancho de la firma y se dibujan una debajo de otra: nunca se montan.
      const AN = 70
      for (let i = 0; i < b.personas.length; i += 2) {
        const par = b.personas.slice(i, i + 2).map((p) => {
          pdf.setFontSize(9)
          pdf.setFont('helvetica', 'bold')
          const nombre: string[] = pdf.splitTextToSize(p.nombre || ' ', AN)
          pdf.setFont('helvetica', 'normal')
          const cargo: string[] = pdf.splitTextToSize(p.cargo, AN)
          return { nombre, cargo }
        })
        const lineas = Math.max(...par.map((q) => q.nombre.length + q.cargo.length))
        hayLugar(18 + 5 + lineas * 4)
        y += 18
        for (const [k, q] of par.entries()) {
          const cx = M + (k === 0 ? ANCHO / 4 : (3 * ANCHO) / 4)
          pdf.setDrawColor(60)
          pdf.line(cx - AN / 2, y, cx + AN / 2, y)
          pdf.setFontSize(9)
          let yy = y + 4.5
          pdf.setFont('helvetica', 'bold')
          for (const t of q.nombre) { pdf.text(t, cx, yy, { align: 'center' }); yy += 4 }
          pdf.setFont('helvetica', 'normal')
          for (const t of q.cargo) { pdf.text(t, cx, yy, { align: 'center' }); yy += 4 }
        }
        y += 4.5 + lineas * 4
      }
      y += 3
    } else if (b.t === 'espacio') {
      y += b.alto ?? 6
    } else if (b.t === 'salto') {
      nueva()
    }
  }
  // Pie con número de página.
  const n = pdf.getNumberOfPages()
  for (let i = 1; i <= n; i++) {
    pdf.setPage(i)
    pdf.setFontSize(8)
    pdf.setFont('helvetica', 'normal')
    pdf.setTextColor(120)
    pdf.text(`Página ${i} de ${n}`, 210 - M, 290, { align: 'right' })
    pdf.setTextColor(0)
  }
  entregarArchivo({ blob: pdf.output('blob'), nombre: `${limpio(doc.nombre)}.pdf`, tipo: 'pdf' })
}

// ═════════════════ Word (.docx) ═════════════════
const X = escaparXml
function runs(t: Texto, tam = 22): string {
  return trozos(t)
    .map((tr) =>
      tr.texto.split('\n').map((s, i) =>
        `${i > 0 ? '<w:r><w:br/></w:r>' : ''}<w:r><w:rPr>${tr.negrita ? '<w:b/>' : ''}${tr.subrayado ? '<w:u w:val="single"/>' : ''}<w:sz w:val="${tam}"/></w:rPr><w:t xml:space="preserve">${X(s)}</w:t></w:r>`,
      ).join(''),
    )
    .join('')
}
const ALINEA = { izquierda: 'left', centro: 'center', derecha: 'right', justificado: 'both' } as const
const par = (contenido: string, alinear: keyof typeof ALINEA = 'justificado', despues = 120, extra = '') =>
  `<w:p><w:pPr>${extra}<w:spacing w:after="${despues}"/><w:jc w:val="${ALINEA[alinear]}"/></w:pPr>${contenido}</w:p>`

function cuerpoWord(doc: Documento): string {
  const ANCHO = 9026 // twips útiles en A4 con márgenes de 2,5 cm
  const partes: string[] = []
  for (const b of doc.bloques) {
    if (b.t === 'titulo') partes.push(par(runs([{ texto: b.texto, negrita: true }], 24), 'centro', 240))
    else if (b.t === 'subtitulo') partes.push(par(runs([{ texto: b.texto, negrita: true }], 22), 'izquierda', 80))
    else if (b.t === 'parrafo') partes.push(par(runs(b.texto, b.pequeno ? 17 : 22), b.alinear ?? 'justificado'))
    else if (b.t === 'lista') for (const it of b.items) partes.push(par(`<w:r><w:t xml:space="preserve">•  </w:t></w:r>${runs(it)}`, 'izquierda', 60, '<w:ind w:left="360" w:hanging="240"/>'))
    else if (b.t === 'tabla') {
      const suma = b.anchos.reduce((s, a) => s + a, 0)
      const cols = b.anchos.map((a) => Math.round((a / suma) * ANCHO))
      const filas = b.filas.map((fila, fi) => {
        const cab = b.cabecera && fi === 0
        return `<w:tr>${fila.map((c, ci) => `<w:tc><w:tcPr><w:tcW w:w="${cols[ci]}" w:type="dxa"/>${cab ? '<w:shd w:val="clear" w:color="auto" w:fill="EBEEF2"/>' : ''}</w:tcPr>${par(runs(cab ? [{ texto: typeof c === 'string' ? c : c.map((x) => x.texto).join(''), negrita: true }] : c, 18), cab ? 'centro' : 'izquierda', 0)}</w:tc>`).join('')}</w:tr>`
      })
      const borde = (l: string) => `<w:${l} w:val="single" w:sz="4" w:space="0" w:color="777777"/>`
      partes.push(`<w:tbl><w:tblPr><w:tblW w:w="${ANCHO}" w:type="dxa"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(borde).join('')}</w:tblBorders><w:tblCellMar><w:left w:w="80" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${cols.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${filas.join('')}</w:tbl>`)
      partes.push(par('', 'izquierda', 120))
    } else if (b.t === 'firmas') {
      const filas: string[] = []
      for (let i = 0; i < b.personas.length; i += 2) {
        const celdas = [0, 1].map((k) => {
          const p = b.personas[i + k]
          const contenido = p
            ? par('', 'centro', 0) + par('', 'centro', 0) + par('', 'centro', 0) + par(runs('______________________________', 20), 'centro', 0) + par(runs([{ texto: p.nombre || ' ', negrita: true }], 18), 'centro', 0) + par(runs(p.cargo, 18), 'centro', 120)
            : par('', 'centro', 0)
          return `<w:tc><w:tcPr><w:tcW w:w="${ANCHO / 2}" w:type="dxa"/></w:tcPr>${contenido}</w:tc>`
        })
        filas.push(`<w:tr>${celdas.join('')}</w:tr>`)
      }
      partes.push(`<w:tbl><w:tblPr><w:tblW w:w="${ANCHO}" w:type="dxa"/></w:tblPr><w:tblGrid><w:gridCol w:w="${ANCHO / 2}"/><w:gridCol w:w="${ANCHO / 2}"/></w:tblGrid>${filas.join('')}</w:tbl>`)
      partes.push(par('', 'izquierda', 120))
    } else if (b.t === 'espacio') partes.push(par('', 'izquierda', 120))
    else if (b.t === 'salto') partes.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>')
  }
  return partes.join('')
}

export function descargarWord(doc: Documento) {
  const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"'
  // Logo en el encabezado: 4 cm de ancho como máximo y 1,6 cm de alto.
  let dibujo = ''
  if (doc.logo) {
    const EMU = 360000 // 1 cm
    let h = 1.6 * EMU
    let w = (doc.logo.ancho / doc.logo.alto) * h
    if (w > 4 * EMU) { w = 4 * EMU; h = (doc.logo.alto / doc.logo.ancho) * w }
    w = Math.round(w); h = Math.round(h)
    dibujo = `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${w}" cy="${h}"/><wp:docPr id="1" name="Logo"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="1" name="logo.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rLogo"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${w}" cy="${h}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`
  }
  const cabecera = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr ${NS}><w:tbl><w:tblPr><w:tblW w:w="9026" w:type="dxa"/><w:tblBorders><w:bottom w:val="single" w:sz="6" w:space="0" w:color="B4B4B4"/></w:tblBorders></w:tblPr><w:tblGrid><w:gridCol w:w="4513"/><w:gridCol w:w="4513"/></w:tblGrid><w:tr><w:tc><w:tcPr><w:tcW w:w="4513" w:type="dxa"/></w:tcPr><w:p>${dibujo}</w:p></w:tc><w:tc><w:tcPr><w:tcW w:w="4513" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>${par(runs([{ texto: doc.empresa, negrita: true }], 18), 'derecha', 0)}${par(runs(`RUC ${doc.ruc}`, 18), 'derecha', 60)}</w:tc></w:tr></w:tbl><w:p/></w:hdr>`
  const pie = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr ${NS}><w:p><w:pPr><w:jc w:val="right"/></w:pPr><w:r><w:rPr><w:sz w:val="16"/></w:rPr><w:t xml:space="preserve">Página </w:t></w:r><w:r><w:rPr><w:sz w:val="16"/></w:rPr><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:rPr><w:sz w:val="16"/></w:rPr><w:instrText>PAGE</w:instrText></w:r><w:r><w:rPr><w:sz w:val="16"/></w:rPr><w:fldChar w:fldCharType="end"/></w:r></w:p></w:ftr>`
  const documento = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NS}><w:body>${cuerpoWord(doc)}<w:sectPr><w:headerReference w:type="default" r:id="rCab"/><w:footerReference w:type="default" r:id="rPie"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1418" w:right="1440" w:bottom="1134" w:left="1440" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>`
  const estilos = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial" w:eastAsia="Arial"/><w:sz w:val="22"/><w:lang w:val="es-PE"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults></w:styles>`
  const archivos: ({ nombre: string; texto: string } | { nombre: string; bytes: Uint8Array })[] = [
    { nombre: '[Content_Types].xml', texto: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/></Types>` },
    { nombre: '_rels/.rels', texto: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>` },
    { nombre: 'word/document.xml', texto: documento },
    { nombre: 'word/styles.xml', texto: estilos },
    { nombre: 'word/header1.xml', texto: cabecera },
    { nombre: 'word/footer1.xml', texto: pie },
    { nombre: 'word/_rels/document.xml.rels', texto: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rEst" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rCab" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/><Relationship Id="rPie" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/></Relationships>` },
    { nombre: 'word/_rels/header1.xml.rels', texto: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${doc.logo ? `<Relationship Id="rLogo" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/logo.${doc.logo.tipo}"/>` : ''}</Relationships>` },
  ]
  if (doc.logo) archivos.push({ nombre: `word/media/logo.${doc.logo.tipo}`, bytes: doc.logo.bytes })
  const bytes = crearZip(archivos)
  guardarEnEquipo(new Blob([bytes as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }), `${limpio(doc.nombre)}.docx`)
}
