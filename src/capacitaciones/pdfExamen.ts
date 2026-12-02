// PDF de un examen dado (pedido del dueño, 30/11/2026). Lleva los datos de la persona (apellidos y nombres, documento),
// el tema, la fecha, el resultado y, pregunta por pregunta, lo que respondió la persona y si fue correcta o incorrecta
// (pedido del dueño, 01/12/2026). NO incluye cuál era la respuesta correcta (la app nunca la conoce).
// Se dibuja directamente con jsPDF (texto real, se puede copiar y buscar); la librería se carga solo al pedir el PDF.
import { db } from '../empresas/datos'
import type { DetalleRespuesta, Intento, Opcion, PreguntaExamen, Respuesta } from './datos'

export type DatosPdf = {
  intento: Intento
  numeroIntento: number
  persona: { apellidos_nombres: string; tipo_documento: string; numero_documento: string }
  empresa: { razon_social: string; ruc: string | null; logo_positivo: string | null } | null
  tema: { titulo: string; grupo: string | null; sede: string | null }
}

const DOC: Record<string, string> = { dni: 'DNI', ce: 'Carnet de extranjería', pas: 'Pasaporte' }
const COLOR = {
  marca: [43, 26, 15] as const, // marrón oscuro de la app
  verde: [47, 122, 42] as const,
  rojo: [180, 67, 47] as const,
  ambar: [178, 106, 0] as const,
  gris: [107, 84, 67] as const,
  tinta: [43, 26, 15] as const,
  linea: [226, 214, 197] as const,
  fondo: [251, 246, 238] as const,
}
type Rgb = readonly [number, number, number]

const fechaHora = (iso: string) => new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', dateStyle: 'long', timeStyle: 'short' }).format(new Date(iso))
const num = (n: number | null | undefined) => (n === null || n === undefined ? '-' : Number(n).toLocaleString('es-PE', { maximumFractionDigits: 2 }))
// Las letras de la fuente estándar del PDF cubren el castellano; se cambian solo los signos que no tiene.
const limpio = (t: string) => t.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/…/g, '...').replace(/[^\x20-\xFF\n]/g, '')

async function logoComoImagen(ruta: string | null): Promise<{ datos: string; ancho: number; alto: number } | null> {
  if (!ruta) return null
  try {
    const r = await db().storage.from('logos').download(ruta)
    if (r.error || !r.data) return null
    const imagen = await createImageBitmap(r.data)
    const lienzo = document.createElement('canvas')
    lienzo.width = imagen.width
    lienzo.height = imagen.height
    lienzo.getContext('2d')!.drawImage(imagen, 0, 0)
    return { datos: lienzo.toDataURL('image/png'), ancho: imagen.width, alto: imagen.height }
  } catch {
    return null
  }
}

/** Lo que respondió la persona, en texto. */
function respuestaEnTexto(p: PreguntaExamen, r: Respuesta | undefined): string {
  if (r === undefined || r === null || r === '') return 'Sin responder'
  if (p.tipo === 'vf') return r === true ? 'Verdadero' : r === false ? 'Falso' : 'Sin responder'
  if (p.tipo === 'multiple' && Array.isArray(p.opciones) && Array.isArray(r)) {
    const textos = (p.opciones as Opcion[]).filter((o) => r.includes(o.id)).map((o) => o.texto)
    return textos.length ? textos.join('; ') : 'Sin responder'
  }
  if (p.tipo === 'unir' && p.opciones && !Array.isArray(p.opciones) && typeof r === 'object' && !Array.isArray(r)) {
    const der = new Map(p.opciones.derecha.map((d) => [d.id, d.texto]))
    const pares = p.opciones.izquierda.map((iz) => `${iz.texto}: ${der.get((r as Record<string, string>)[iz.id]) ?? 'sin elegir'}`)
    return pares.join('; ')
  }
  return typeof r === 'string' ? r : 'Sin responder'
}

function resultadoDe(d: DetalleRespuesta | undefined): { texto: string; color: Rgb } {
  if (!d || d.opcional) return { texto: 'Opcional (no suma)', color: COLOR.gris }
  if (d.pendiente) return { texto: 'En revisión', color: COLOR.ambar }
  if (d.correcta) return { texto: 'Correcta', color: COLOR.verde }
  if (d.parcial) return { texto: 'Parcialmente correcta', color: COLOR.ambar }
  return { texto: 'Incorrecta', color: COLOR.rojo }
}

/** Arma el PDF y lo descarga. */
export async function descargarPdfExamen(d: DatosPdf) {
  const [{ jsPDF }, logo] = await Promise.all([import('jspdf'), logoComoImagen(d.empresa?.logo_positivo ?? null)])
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', compress: true })
  const W = 210
  const M = 16
  const util = W - 2 * M
  const H = 297
  let y = 0

  const color = (c: Rgb) => pdf.setTextColor(c[0], c[1], c[2])
  const relleno = (c: Rgb) => pdf.setFillColor(c[0], c[1], c[2])
  const trazo = (c: Rgb) => pdf.setDrawColor(c[0], c[1], c[2])
  const texto = (t: string, x: number, yy: number, op?: Parameters<typeof pdf.text>[3]) => pdf.text(limpio(t), x, yy, op)

  // ───── Encabezado ─────
  relleno(COLOR.marca)
  pdf.rect(0, 0, W, 30, 'F')
  let xTitulo = M
  if (logo) {
    const alto = 16
    const ancho = Math.min(40, (logo.ancho / logo.alto) * alto)
    relleno([255, 255, 255])
    pdf.roundedRect(M, 7, ancho + 4, alto, 2, 2, 'F')
    pdf.addImage(logo.datos, 'PNG', M + 2, 7, ancho, alto, undefined, 'FAST')
    xTitulo = M + ancho + 10
  }
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(16)
  color([255, 255, 255])
  texto('Evaluación de capacitación', xTitulo, 14)
  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(9.5)
  color([216, 199, 180])
  texto(d.empresa ? `${d.empresa.razon_social}${d.empresa.ruc ? ` · RUC ${d.empresa.ruc}` : ''}` : '', xTitulo, 20.5)
  pdf.setFontSize(8)
  texto('CRC · Centinel Risk Control', W - M, 25, { align: 'right' })
  y = 40

  // ───── Datos de la persona y del tema ─────
  const campos: [string, string][] = [
    ['Apellidos y nombres', d.persona.apellidos_nombres],
    ['Documento', `${DOC[d.persona.tipo_documento] ?? d.persona.tipo_documento.toUpperCase()} ${d.persona.numero_documento}`],
    ['Tema', d.tema.titulo],
    ['Grupo', d.tema.grupo ?? '-'],
    ['Dónde aplica', d.tema.sede ?? 'Toda la empresa'],
    ['Fecha y hora', `${fechaHora(d.intento.enviado_en)} (intento n.° ${d.numeroIntento})`],
  ]
  const colAncho = util / 2
  pdf.setFontSize(8)
  campos.forEach(([etiqueta, valor], i) => {
    const col = i % 2
    const fila = Math.floor(i / 2)
    const x = M + col * colAncho
    const yy = y + fila * 13
    color(COLOR.gris)
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(7.5)
    texto(etiqueta.toUpperCase(), x, yy)
    color(COLOR.tinta)
    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(10.5)
    const lineas = pdf.splitTextToSize(limpio(valor), colAncho - 6) as string[]
    pdf.text(lineas.slice(0, 2), x, yy + 5)
  })
  y += Math.ceil(campos.length / 2) * 13 + 2

  // ───── Resultado ─────
  const i = d.intento
  const estado =
    i.estado === 'aprobado' ? { t: 'APROBADO', c: COLOR.verde } : i.estado === 'desaprobado' ? { t: 'DESAPROBADO', c: COLOR.rojo } : { t: 'EN REVISIÓN', c: COLOR.ambar }
  relleno(COLOR.fondo)
  trazo(COLOR.linea)
  pdf.setLineWidth(0.3)
  pdf.roundedRect(M, y, util, 24, 3, 3, 'FD')
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(26)
  color(estado.c)
  if (i.estado === 'en_revision') {
    pdf.setFontSize(13)
    texto('Por calificar', M + 8, y + 14)
  } else {
    const valor = num(i.nota)
    texto(valor, M + 8, y + 15.5)
    const anchoValor = pdf.getTextWidth(valor)
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(10)
    color(COLOR.gris)
    texto('de 20', M + 8 + anchoValor + 2, y + 15.5)
  }
  pdf.setFont('helvetica', 'bold')
  // Etiqueta del estado
  pdf.setFontSize(10)
  const ancho = pdf.getTextWidth(estado.t) + 8
  relleno(estado.c)
  pdf.roundedRect(M + 52, y + 6, ancho, 7.5, 3.5, 3.5, 'F')
  color([255, 255, 255])
  texto(estado.t, M + 52 + ancho / 2, y + 11.2, { align: 'center' })
  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(9)
  color(COLOR.tinta)
  texto(
    i.estado === 'en_revision'
      ? 'Falta calificar las respuestas libres.'
      : `${num(i.puntaje_obtenido)} de ${num(i.puntaje_maximo)} puntos · nota mínima para aprobar: ${num(i.nota_minima)}`,
    M + 52,
    y + 19.5,
  )
  y += 32

  // ───── Detalle por pregunta ─────
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(11)
  color(COLOR.tinta)
  texto('Detalle por pregunta', M, y)
  y += 5
  const col = { n: M, pregunta: M + 9, resultado: M + util - 62, puntos: M + util }
  const encabezado = () => {
    relleno(COLOR.marca)
    pdf.rect(M, y, util, 7, 'F')
    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(8)
    color([255, 255, 255])
    texto('N.°', col.n + 2, y + 4.8)
    texto('Pregunta', col.pregunta, y + 4.8)
    texto('Resultado', col.resultado, y + 4.8)
    texto('Puntos', col.puntos - 2, y + 4.8, { align: 'right' })
    y += 7
  }
  encabezado()
  const porId = new Map(i.detalle.map((x) => [x.id, x]))
  i.preguntas.forEach((p, k) => {
    const det = porId.get(p.id)
    const r = resultadoDe(det)
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(9)
    const anchoTexto = col.resultado - col.pregunta - 4
    const lineas = pdf.splitTextToSize(limpio(p.enunciado), anchoTexto) as string[]
    pdf.setFontSize(8.5)
    const resp = pdf.splitTextToSize(limpio(`Respuesta: ${respuestaEnTexto(p, i.respuestas?.[p.id])}`), anchoTexto) as string[]
    pdf.setFontSize(9)
    const alto = Math.max(8, lineas.length * 4.2 + resp.length * 3.9 + 4.6)
    if (y + alto > H - 22) {
      pdf.addPage()
      y = 16
      encabezado()
    }
    if (k % 2 === 1) {
      relleno(COLOR.fondo)
      pdf.rect(M, y, util, alto, 'F')
    }
    color(COLOR.gris)
    texto(String(k + 1), col.n + 2, y + 5.2)
    color(COLOR.tinta)
    pdf.text(lineas, col.pregunta, y + 5.2)
    pdf.setFont('helvetica', 'italic')
    pdf.setFontSize(8.5)
    color(COLOR.gris)
    pdf.text(resp, col.pregunta, y + 5.2 + lineas.length * 4.2 + 0.6)
    pdf.setFontSize(9)
    pdf.setFont('helvetica', 'bold')
    color(r.color)
    texto(r.texto, col.resultado, y + 5.2)
    pdf.setFont('helvetica', 'normal')
    color(COLOR.tinta)
    const puntos = !det || det.opcional ? '-' : det.pendiente ? `? / ${num(det.puntaje)}` : `${num(det.obtenido)} / ${num(det.puntaje)}`
    texto(puntos, col.puntos - 2, y + 5.2, { align: 'right' })
    trazo(COLOR.linea)
    pdf.line(M, y + alto, M + util, y + alto)
    y += alto
  })

  y += 7
  if (y > H - 30) {
    pdf.addPage()
    y = 20
  }
  pdf.setFont('helvetica', 'italic')
  pdf.setFontSize(8)
  color(COLOR.gris)
  const nota = pdf.splitTextToSize(
    limpio('Este documento muestra lo que respondió la persona y si cada pregunta fue correcta o incorrecta. No indica cuál era la respuesta correcta. La nota se calcula en escala de 0 a 20.'),
    util,
  ) as string[]
  pdf.text(nota, M, y)

  // ───── Pie de cada página ─────
  const paginas = pdf.getNumberOfPages()
  const generado = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', dateStyle: 'short', timeStyle: 'short' }).format(new Date())
  for (let n = 1; n <= paginas; n++) {
    pdf.setPage(n)
    trazo(COLOR.linea)
    pdf.line(M, H - 12, W - M, H - 12)
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(7.5)
    color(COLOR.gris)
    texto(`Generado con CRC · Centinel Risk Control el ${generado}`, M, H - 7)
    texto(`Página ${n} de ${paginas}`, W - M, H - 7, { align: 'right' })
  }

  const nombre = limpio(`Evaluacion - ${d.tema.titulo} - ${d.persona.apellidos_nombres}`).replace(/[\\/:*?"<>|]+/g, '-').slice(0, 120)
  const enlace = document.createElement('a')
  enlace.href = URL.createObjectURL(pdf.output('blob'))
  enlace.download = `${nombre}.pdf`
  document.body.appendChild(enlace)
  enlace.click()
  enlace.remove()
  setTimeout(() => URL.revokeObjectURL(enlace.href), 60_000)
}

/** Reúne lo que el PDF necesita de la base de datos (persona, empresa y tema) y lo descarga. */
export async function pdfDeIntento(intento: Intento, numeroIntento: number, personaId: string, temaId: string, tituloRespaldo: string) {
  const [persona, vinculo, t] = await Promise.all([
    db().from('personas').select('apellidos_nombres, tipo_documento, numero_documento').eq('id', personaId).single(),
    db().from('vinculos').select('empresas(razon_social, ruc, logo_positivo)').eq('persona_id', personaId).eq('estado', 'activo').maybeSingle(),
    db().from('cap_temas').select('titulo, cap_grupos(nombre), sedes(nombre)').eq('id', temaId).maybeSingle(),
  ])
  if (persona.error || !persona.data) throw new Error('No se pudieron leer los datos de la persona para el PDF.')
  const empresa = (vinculo.data as unknown as { empresas: DatosPdf['empresa'] } | null)?.empresas ?? null
  const tt = t.data as unknown as { titulo: string; cap_grupos: { nombre: string } | null; sedes: { nombre: string } | null } | null
  const tema = { titulo: tt?.titulo ?? tituloRespaldo, grupo: tt?.cap_grupos?.nombre ?? null, sede: tt?.sedes?.nombre ?? null }
  await descargarPdfExamen({ intento, numeroIntento, persona: persona.data, empresa, tema })
}
