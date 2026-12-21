import { colorPct } from './colores'

/** Gráficos de los indicadores de Capacitaciones (pedido del dueño, 20/12/2026): sin librerías, con las variables de color de la app. */

const R = 54
const CIRC = 2 * Math.PI * R

/** Anillo de cumplimiento total: aprobadas, en revisión y pendientes, con el porcentaje al centro. */
export function GraficoTotal({ asignados, aprobados, revision }: { asignados: number; aprobados: number; revision: number }) {
  const pendientes = Math.max(0, asignados - aprobados - revision)
  const p = asignados ? Math.round((100 * aprobados) / asignados) : null
  const trozos = [
    { n: aprobados, color: 'var(--ok-fuerte)', texto: 'Aprobadas' },
    { n: revision, color: 'var(--aviso-solid)', texto: 'En revisión' },
    { n: pendientes, color: 'var(--surface-3)', texto: 'Pendientes' },
  ]
  let acumulado = 0
  return (
    <figure className="cap-gr-total">
      <svg viewBox="0 0 140 140" role="img" aria-label={p === null ? 'Sin capacitaciones obligatorias asignadas' : `Cumplimiento total ${p}%: ${aprobados} aprobadas, ${revision} en revisión y ${pendientes} pendientes de ${asignados}`}>
        <circle cx="70" cy="70" r={R} className="cap-gr-pista" />
        {asignados > 0 &&
          trozos.map((t) => {
            const largo = (t.n / asignados) * CIRC
            const el = t.n > 0 && (
              <circle key={t.texto} cx="70" cy="70" r={R} className="cap-gr-trozo" style={{ stroke: t.color }} strokeDasharray={`${largo} ${CIRC - largo}`} strokeDashoffset={-acumulado} transform="rotate(-90 70 70)" />
            )
            acumulado += largo
            return el
          })}
        <text x="70" y="68" textAnchor="middle" className="cap-gr-pct">{p === null ? '—' : `${p}%`}</text>
        <text x="70" y="88" textAnchor="middle" className="cap-gr-sub">cumplimiento</text>
      </svg>
      <figcaption>
        <ul className="cap-gr-leyenda">
          {trozos.map((t) => (
            <li key={t.texto}>
              <i style={{ background: t.color }} aria-hidden="true" /> {t.texto} <b>{t.n}</b>
            </li>
          ))}
        </ul>
        <small>{asignados ? `${aprobados} de ${asignados} capacitaciones obligatorias aprobadas` : 'Con estos filtros no hay capacitaciones obligatorias asignadas.'}</small>
      </figcaption>
    </figure>
  )
}

export type FilaBarra = { id: string; titulo: string; sub?: string; asignados: number; aprobados: number; revision: number }

/** Barras horizontales de cumplimiento: una fila por tema, gerencia o área. */
export function GraficoBarras({ filas, vacio }: { filas: FilaBarra[]; vacio: string }) {
  if (!filas.length) return <p className="nota">{vacio}</p>
  return (
    <ul className="cap-gr-barras">
      {filas.map((f) => {
        const p = f.asignados ? Math.round((100 * f.aprobados) / f.asignados) : null
        return (
          <li key={f.id}>
            <div className="cap-gr-fila-cab">
              <span className="cap-gr-nombre">
                <b>{f.titulo}</b>
                {f.sub && <small>{f.sub}</small>}
              </span>
              <span className="cap-gr-valor">
                <b>{p === null ? '—' : `${p}%`}</b>
                <small>{f.aprobados} de {f.asignados}{f.revision ? ` · ${f.revision} en revisión` : ''}</small>
              </span>
            </div>
            <span className={`cap-gr-pista-h ${colorPct(p)}`} role="img" aria-label={p === null ? `${f.titulo}: sin asignados` : `${f.titulo}: ${p}%`}>
              <span style={{ width: `${p ?? 0}%` }} />
            </span>
          </li>
        )
      })}
    </ul>
  )
}
