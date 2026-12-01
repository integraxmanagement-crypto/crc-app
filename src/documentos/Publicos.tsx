import { ArrowLeft, Eye, FileText } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Aviso } from '../empresas/campos'
import './documentos.css'
import { type DocPublico, fechaPeru, listaPublica, pdfPublico } from './datos'
import { VisorPdf } from './VisorPdf'

/**
 * Página del QR general (#/qr/<código>), pedido del dueño 01/12/2026. Se abre sin cuenta: lista de documentos públicos
 * de la empresa, agrupados por clase, con la opción de visualizarlos. No hay botón de descarga.
 */
export function DocumentosPublicos({ token }: { token: string }) {
  const [lista, setLista] = useState<{ empresa: string; documentos: DocPublico[] } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [viendo, setViendo] = useState<{ doc: DocPublico; datos: ArrayBuffer | null; error?: string } | null>(null)

  useEffect(() => {
    listaPublica(token).then(setLista, (e) => setError((e as Error).message))
  }, [token])

  const grupos = useMemo(() => {
    const m = new Map<string, DocPublico[]>()
    for (const d of lista?.documentos ?? []) m.set(d.clase, [...(m.get(d.clase) ?? []), d])
    return [...m.entries()]
  }, [lista])

  async function ver(doc: DocPublico) {
    setViendo({ doc, datos: null })
    window.scrollTo(0, 0)
    try {
      const datos = await pdfPublico(token, doc.id)
      setViendo((v) => (v?.doc.id === doc.id ? { doc, datos } : v))
    } catch (e) {
      setViendo((v) => (v?.doc.id === doc.id ? { doc, datos: null, error: (e as Error).message } : v))
    }
  }

  if (viendo) {
    const d = viendo.doc
    return (
      <div className="doc-publico">
        <button className="btn-link" type="button" onClick={() => setViendo(null)}>
          <ArrowLeft size={16} aria-hidden="true" /> Volver a la lista
        </button>
        <h1 className="doc-publico-titulo">{d.nombre}</h1>
        <p className="doc-sub">{d.codigo} · Versión {d.version} · Aprobado el {fechaPeru(d.aprobado_el)}{d.vence_el ? ` · Vence el ${fechaPeru(d.vence_el)}` : ''}</p>
        <Aviso>{viendo.error}</Aviso>
        {viendo.datos ? <VisorPdf datos={viendo.datos} titulo={d.nombre} /> : !viendo.error && <p className="nota" role="status">Abriendo el documento…</p>}
      </div>
    )
  }

  return (
    <div className="doc-publico">
      <h1 className="doc-publico-titulo">
        <FileText size={24} aria-hidden="true" /> Documentos{lista ? ` de ${lista.empresa}` : ''}
      </h1>
      <Aviso>{error}</Aviso>
      {!lista ? (
        !error && <p className="nota" role="status">Cargando…</p>
      ) : !lista.documentos.length ? (
        <p className="nota">Por ahora no hay documentos publicados.</p>
      ) : (
        grupos.map(([clase, docs]) => (
          <section key={clase} className="doc-publico-grupo">
            <h2>{clase}</h2>
            <ul className="doc-publico-lista">
              {docs.map((d) => (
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
    </div>
  )
}
