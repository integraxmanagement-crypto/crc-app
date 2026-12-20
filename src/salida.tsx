import { Download, Printer, Share2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { type Aviso, type Entrega, type VistaListaParaHoja, entregarArchivo, escucharEntregas, guardarEnEquipo } from './entrega'
import { partes } from './inspecciones/excel'
import { vistaDeExcel } from './inspecciones/excelVista'
import { pdfDeHoja } from './inspecciones/pdf'
import { Ventana } from './inspecciones/Ventana'
import { VistaExcel } from './inspecciones/VistaExcel'

/*
 * Salida de archivos (pedido del dueño, 17/11/2026): al generar un Excel o un PDF se abre esta ventana con «Imprimir», «Compartir»
 * (las opciones normales del equipo para compartir un archivo) y «Guardar en el equipo». «Previsualizar» muestra cómo se vería el PDF.
 */

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Dibuja la hoja aparte de la pantalla y la pasa por `usar` (para imprimirla o fotografiarla). */
async function conHojaAparte<T>(v: VistaListaParaHoja, claseCaja: string, usar: (caja: HTMLElement) => Promise<T>): Promise<T> {
  const caja = document.createElement('div')
  caja.className = claseCaja
  document.body.appendChild(caja)
  const raiz = createRoot(caja)
  raiz.render(<VistaExcel vista={v.vista} medias={v.medias} />)
  await esperar(450) // un momento para que la hoja y sus imágenes terminen de dibujarse
  try {
    return await usar(caja)
  } finally {
    raiz.unmount()
    caja.remove()
  }
}

async function vistaDe(e: { bytes?: Uint8Array; vista?: VistaListaParaHoja; nombre: string }): Promise<VistaListaParaHoja | null> {
  if (e.vista) return e.vista
  if (e.bytes) return vistaDeExcel(await partes(e.bytes), e.nombre)
  return null
}

/** El PDF de un Excel (misma hoja que se ve en la vista previa). */
export async function pdfDeExcel(bytes: Uint8Array, nombre: string): Promise<Blob> {
  const v = vistaDeExcel(await partes(bytes), nombre)
  return conHojaAparte(v, 'hoja-aparte', async (caja) => {
    const hoja = caja.querySelector<HTMLElement>('.hoja-excel')
    if (!hoja) throw new Error('No se encontró la hoja para el PDF.')
    return pdfDeHoja(hoja)
  })
}

/** Abre el diálogo de impresión del equipo con la hoja del archivo (o el PDF, si no hay hoja). */
async function imprimir(e: Pick<Entrega, 'bytes' | 'vista' | 'nombre' | 'blob' | 'tipo'>) {
  const v = await vistaDe(e)
  if (v) {
    // La hoja va como hijo directo de <body> (así lo pide el estilo de impresión) y se retira al cerrar la ventana de impresión.
    await conHojaAparte(v, 'hoja-entrega', async () => {
      await new Promise<void>((fin) => {
        window.addEventListener('afterprint', () => fin(), { once: true })
        setTimeout(fin, 120_000)
        window.print()
        // Algunos navegadores del celular no avisan al cerrar: se deja la hoja un rato.
        setTimeout(fin, 15_000)
      })
    })
    return
  }
  if (e.tipo === 'pdf') window.open(URL.createObjectURL(e.blob), '_blank')
}

const MIME = { pdf: 'application/pdf', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' } as const

function puedeCompartir(e: Entrega): boolean {
  try {
    return typeof navigator.canShare === 'function' && navigator.canShare({ files: [new File([e.blob], e.nombre, { type: MIME[e.tipo] })] })
  } catch {
    return false
  }
}

/** Ventana que sale al generar un archivo. Va montada una sola vez, en la pantalla principal. */
export function SalidaArchivo() {
  const [aviso, setAviso] = useState<Aviso | null>(null)
  useEffect(() => escucharEntregas(setAviso), [])
  if (!aviso) return null
  if (aviso.clase === 'vista') return <VistaPrevia bytes={aviso.bytes} nombre={aviso.nombre} onCerrar={() => setAviso(null)} />
  return <VentanaEntrega entrega={aviso.entrega} onCerrar={() => setAviso(null)} />
}

function VentanaEntrega({ entrega: e, onCerrar }: { entrega: Entrega; onCerrar: () => void }) {
  const [ocupado, setOcupado] = useState<'imprimir' | 'compartir' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const compartible = puedeCompartir(e)
  const kb = Math.max(1, Math.round(e.blob.size / 1024))

  async function compartir() {
    setError(null)
    setOcupado('compartir')
    try {
      await navigator.share({ files: [new File([e.blob], e.nombre, { type: MIME[e.tipo] })], title: e.nombre })
    } catch (err) {
      // Cerrar la hoja de compartir sin elegir nada no es un error.
      if ((err as Error).name !== 'AbortError') setError('No se pudo compartir el archivo. Guárdalo en el equipo y compártelo desde ahí.')
    } finally {
      setOcupado(null)
    }
  }

  async function imprimirYa() {
    setError(null)
    setOcupado('imprimir')
    try {
      await imprimir(e)
    } catch (err) {
      setError(`No se pudo preparar la impresión: ${(err as Error).message}`)
    } finally {
      setOcupado(null)
    }
  }

  return (
    <Ventana titulo={e.tipo === 'pdf' ? 'Tu PDF está listo' : 'Tu Excel está listo'} onCerrar={onCerrar}>
      <div className="subform salida-archivo">
        <p>
          <b>{e.nombre}</b> <small>({kb} KB)</small>
        </p>
        <p className="nota">¿Qué quieres hacer con el archivo?</p>
        {error && <p className="alert" role="alert">{error}</p>}
        <div className="acciones">
          <button className="btn" type="button" disabled={ocupado !== null} onClick={() => void imprimirYa()}>
            <Printer size={18} aria-hidden="true" /> {ocupado === 'imprimir' ? 'Preparando…' : 'Imprimir'}
          </button>
          {compartible && (
            <button className="btn" type="button" disabled={ocupado !== null} onClick={() => void compartir()}>
              <Share2 size={18} aria-hidden="true" /> Compartir
            </button>
          )}
          <button className="btn-sec" type="button" onClick={() => guardarEnEquipo(e.blob, e.nombre)}>
            <Download size={18} aria-hidden="true" /> Guardar en el equipo
          </button>
        </div>
        {!compartible && <p className="nota">Este equipo no permite compartir archivos desde aquí. Guárdalo y compártelo desde tu galería o tus descargas.</p>}
      </div>
    </Ventana>
  )
}

/** Cómo se vería el archivo en papel (una hoja A4 con sus márgenes), antes de imprimirlo o compartirlo. */
function VistaPrevia({ bytes, nombre, onCerrar }: { bytes: Uint8Array; nombre: string; onCerrar: () => void }) {
  const [v, setV] = useState<VistaListaParaHoja | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const caja = useRef<HTMLDivElement>(null)
  const [ancho, setAncho] = useState(() => window.innerWidth)

  useEffect(() => {
    let vivo = true
    partes(bytes).then(
      (p) => vivo && setV(vistaDeExcel(p, nombre)),
      (e) => vivo && setError((e as Error).message),
    )
    const alCambiar = () => setAncho(window.innerWidth)
    window.addEventListener('resize', alCambiar)
    return () => {
      vivo = false
      window.removeEventListener('resize', alCambiar)
    }
  }, [bytes, nombre])

  // La hoja se achica para entrar en la pantalla (el celular es angosto); en papel sale a su tamaño.
  const natural = v ? (v.vista.horizontal ? (281 / 25.4) * 96 : (194 / 25.4) * 96) + 32 : 760
  const zoom = Math.min(1, (Math.min(ancho, 960) - 130) / natural)

  async function hacerPdf() {
    setError(null)
    setOcupado(true)
    try {
      const nombrePdf = nombre.replace(/[\\/:*?"<>|]+/g, '-').replace(/\.pdf$/i, '') + '.pdf'
      const hoja = caja.current?.querySelector<HTMLElement>('.hoja-excel')
      const blob = hoja ? await pdfDeHoja(hoja) : await pdfDeExcel(bytes, nombre)
      onCerrar()
      entregarArchivo({ blob, nombre: nombrePdf, tipo: 'pdf', bytes, vista: v ?? undefined })
    } catch (e) {
      setError(`No se pudo armar el PDF: ${(e as Error).message}`)
      setOcupado(false)
    }
  }

  return (
    <Ventana titulo="Vista previa del PDF" onCerrar={onCerrar}>
      <div className="vista-previa-barra">
        <small>Así se verá el archivo en papel (A4{v?.vista.horizontal ? ', horizontal' : ', vertical'}).</small>
        <button className="btn" type="button" disabled={!v || ocupado} onClick={() => void hacerPdf()}>
          <Printer size={18} aria-hidden="true" /> {ocupado ? 'Armando…' : 'Imprimir o compartir'}
        </button>
      </div>
      {error && <p className="alert" role="alert">{error}</p>}
      {!v && !error && <p className="nota">Armando la vista previa…</p>}
      <div className="vista-previa" ref={caja}>
        {v && (
          <div className="vista-previa-hoja" style={{ zoom }}>
            <VistaExcel vista={v.vista} medias={v.medias} />
          </div>
        )}
      </div>
    </Ventana>
  )
}
