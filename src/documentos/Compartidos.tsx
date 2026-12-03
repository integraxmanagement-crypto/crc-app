import { Eye, FileText } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Aviso } from '../empresas/campos'
import { Ventana } from '../inspecciones/Ventana'
import './documentos.css'
import { type Clase, type Documento, bytesDelPdf, fechaPeru, leerClases, leerDocumentos } from './datos'
import { VisorPdf } from './VisorPdf'

/**
 * Documentos para quien no es administrador ni gestor (pedido del dueño, 03/12/2026): los públicos y los compartidos con sus grupos
 * (tipo de cuenta o roles adicionales). Solo para ver en pantalla, sin descargar. Lo que ve lo decide la base de datos.
 */
export function DocumentosCompartidos({ online }: { online: boolean }) {
  const [docs, setDocs] = useState<Documento[] | null>(null)
  const [clases, setClases] = useState<Clase[]>([])
  const [error, setError] = useState<string | null>(null)
  const [viendo, setViendo] = useState<{ doc: Documento; datos: ArrayBuffer | null; error?: string } | null>(null)

  useEffect(() => {
    if (!online) return
    Promise.all([leerDocumentos(), leerClases()]).then(([d, c]) => (setDocs(d), setClases(c)), (e) => setError((e as Error).message))
  }, [online])

  const grupos = useMemo(() => {
    const nombre = new Map(clases.map((c) => [c.id, c.nombre]))
    const m = new Map<string, Documento[]>()
    for (const d of docs ?? []) {
      const k = nombre.get(d.clase_id) ?? 'Otros'
      m.set(k, [...(m.get(k) ?? []), d])
    }
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0], 'es'))
  }, [docs, clases])

  async function ver(doc: Documento) {
    setViendo({ doc, datos: null })
    try {
      const datos = await bytesDelPdf(doc)
      setViendo((v) => (v?.doc.id === doc.id ? { doc, datos } : v))
    } catch (e) {
      setViendo((v) => (v?.doc.id === doc.id ? { doc, datos: null, error: (e as Error).message } : v))
    }
  }

  return (
    <div className="detalle documentos">
      <header className="detalle-cab">
        <h1>
          <FileText size={26} aria-hidden="true" /> Documentos
        </h1>
        <p>Documentos de la empresa compartidos contigo o con tus grupos. Se ven en pantalla, sin descargar.</p>
      </header>
      {!online ? (
        <p className="nota">Documentos necesita señal.</p>
      ) : (
        <>
          <Aviso>{error}</Aviso>
          {docs === null ? (
            !error && <p className="nota">Cargando…</p>
          ) : !docs.length ? (
            <p className="nota">Por ahora no hay documentos compartidos contigo.</p>
          ) : (
            grupos.map(([clase, lista]) => (
              <section key={clase} className="doc-publico-grupo">
                <h2>{clase}</h2>
                <ul className="doc-publico-lista">
                  {lista.map((d) => (
                    <li key={d.id}>
                      <div>
                        <b>{d.nombre}</b>
                        <small className="doc-sub">{d.codigo} · Versión {d.version} · {fechaPeru(d.aprobado_el)}</small>
                      </div>
                      <button className="btn-sec" type="button" onClick={() => void ver(d)}>
                        <Eye size={16} aria-hidden="true" /> Visualizar
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))
          )}
        </>
      )}
      {viendo && (
        <Ventana titulo={viendo.doc.nombre} onCerrar={() => setViendo(null)}>
          <Aviso>{viendo.error}</Aviso>
          {viendo.datos ? <VisorPdf datos={viendo.datos} titulo={viendo.doc.nombre} /> : !viendo.error && <p className="nota" role="status">Abriendo el documento…</p>}
        </Ventana>
      )}
    </div>
  )
}
