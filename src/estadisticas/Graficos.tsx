import { useId, useState } from 'react'
import { MESES, MESES_CORTOS, fmt } from './calculo'

/**
 * Gráficos de Estadísticas dibujados a mano en SVG (sin librerías nuevas). Colores validados para tema claro y oscuro
 * (variables --serie-1..3 en estadisticas.css); el texto usa los colores de texto de la app, nunca el de la serie.
 * Siempre hay leyenda con 2 o más series y la tabla de la pestaña «Registro» es la vista en tabla.
 */
export type Serie = { nombre: string; valores: (number | null)[]; clase: 'serie-1' | 'serie-2' | 'serie-3' }

const AN = 640
const AL = 240
const M = { izq: 48, der: 16, arr: 14, aba: 28 }
const ancho = AN - M.izq - M.der
const alto = AL - M.arr - M.aba

/** Escala «bonita» del eje: 0 al máximo redondeado, con 4 divisiones. */
function escala(max: number) {
  if (!(max > 0)) return { tope: 1, pasos: [0, 0.25, 0.5, 0.75, 1] }
  const crudo = max / 4
  const p = 10 ** Math.floor(Math.log10(crudo))
  const paso = [1, 2, 2.5, 5, 10].map((k) => k * p).find((k) => k >= crudo) ?? crudo
  const tope = paso * 4
  return { tope, pasos: [0, 1, 2, 3, 4].map((i) => i * paso) }
}
const xMes = (m: number) => M.izq + (ancho * (m + 0.5)) / 12
const etiquetaEje = (v: number) => (v >= 1000 ? `${Math.round(v / 100) / 10} mil` : fmt(v, v < 10 && v % 1 ? 1 : 0))

function Leyenda({ series, objetivo }: { series: Serie[]; objetivo?: number | null }) {
  if (series.length < 2 && objetivo == null) return null
  return (
    <ul className="est-leyenda">
      {series.length > 1 && series.map((s) => (
        <li key={s.nombre}>
          <span className={`est-muestra ${s.clase}`} aria-hidden="true" /> {s.nombre}
        </li>
      ))}
      {objetivo != null && (
        <li>
          <span className="est-muestra est-muestra-obj" aria-hidden="true" /> Objetivo: {fmt(objetivo)}
        </li>
      )}
    </ul>
  )
}

/** Línea por mes (índices acumulados), con línea de objetivo punteada y tooltip al pasar el dedo o el ratón. */
export function Lineas({ titulo, series, objetivo, dec = 2 }: { titulo: string; series: Serie[]; objetivo?: number | null; dec?: number }) {
  const [sobre, setSobre] = useState<number | null>(null)
  const id = useId()
  const max = Math.max(objetivo ?? 0, ...series.flatMap((s) => s.valores.map((v) => v ?? 0)))
  const { tope, pasos } = escala(max * 1.1)
  const y = (v: number) => M.arr + alto - (alto * v) / tope
  const conDatos = series.some((s) => s.valores.some((v) => v !== null))
  return (
    <figure className="est-grafico" aria-labelledby={id}>
      <figcaption id={id}>{titulo}</figcaption>
      <Leyenda series={series} objetivo={objetivo} />
      <div className="est-lienzo">
        <svg viewBox={`0 0 ${AN} ${AL}`} role="img" aria-label={`${titulo}. ${conDatos ? 'Detalle en la tabla del registro.' : 'Sin datos todavía.'}`}
          onMouseLeave={() => setSobre(null)}>
          {pasos.map((p) => (
            <g key={p}>
              <line className="est-rejilla" x1={M.izq} x2={AN - M.der} y1={y(p)} y2={y(p)} />
              <text className="est-eje" x={M.izq - 6} y={y(p) + 4} textAnchor="end">{etiquetaEje(p)}</text>
            </g>
          ))}
          {MESES_CORTOS.map((m, i) => (
            <text key={m} className="est-eje" x={xMes(i)} y={AL - 8} textAnchor="middle">{m}</text>
          ))}
          {objetivo != null && <line className="est-objetivo" x1={M.izq} x2={AN - M.der} y1={y(objetivo)} y2={y(objetivo)} />}
          {sobre !== null && <line className="est-guia" x1={xMes(sobre)} x2={xMes(sobre)} y1={M.arr} y2={M.arr + alto} />}
          {/* La primera serie (el año elegido) se dibuja al final para que quede encima. */}
          {[...series].reverse().map((s) => {
            const tramos: string[] = []
            let actual = ''
            s.valores.forEach((v, i) => {
              if (v === null) { if (actual) tramos.push(actual); actual = ''; return }
              actual += `${actual ? 'L' : 'M'}${xMes(i)},${y(v)}`
            })
            if (actual) tramos.push(actual)
            return (
              <g key={s.nombre} className={s.clase}>
                {tramos.map((d) => <path key={d} className="est-linea" d={d} />)}
                {s.valores.map((v, i) => v !== null && <circle key={i} className="est-punto" cx={xMes(i)} cy={y(v)} r={sobre === i ? 5 : 3.5} />)}
              </g>
            )
          })}
          {MESES.map((_, i) => (
            <rect key={i} x={M.izq + (ancho * i) / 12} y={M.arr} width={ancho / 12} height={alto} fill="transparent"
              onMouseEnter={() => setSobre(i)} onClick={() => setSobre(i)} />
          ))}
        </svg>
        {sobre !== null && (
          <div className="est-tooltip" style={{ left: `${(xMes(sobre) / AN) * 100}%` }} role="status">
            <b>{MESES[sobre]}</b>
            {series.map((s) => (
              <span key={s.nombre}>
                <i className={`est-muestra ${s.clase}`} aria-hidden="true" /> {series.length > 1 ? `${s.nombre}: ` : ''}{fmt(s.valores[sobre], dec)}
              </span>
            ))}
            {objetivo != null && <span>Objetivo: {fmt(objetivo, dec)}</span>}
          </div>
        )}
      </div>
    </figure>
  )
}

/** Barras agrupadas por mes (cantidades), con tooltip por mes. */
export function Barras({ titulo, series }: { titulo: string; series: Serie[] }) {
  const [sobre, setSobre] = useState<number | null>(null)
  const id = useId()
  const max = Math.max(0, ...series.flatMap((s) => s.valores.map((v) => v ?? 0)))
  const { tope, pasos } = escala(Math.max(4, max))
  const y = (v: number) => M.arr + alto - (alto * v) / tope
  const grupo = ancho / 12
  const barra = Math.min(14, (grupo - 8 - 2 * (series.length - 1)) / series.length)
  return (
    <figure className="est-grafico" aria-labelledby={id}>
      <figcaption id={id}>{titulo}</figcaption>
      <Leyenda series={series} />
      <div className="est-lienzo">
        <svg viewBox={`0 0 ${AN} ${AL}`} role="img" aria-label={`${titulo}. Detalle en la tabla del registro.`} onMouseLeave={() => setSobre(null)}>
          {pasos.map((p) => (
            <g key={p}>
              <line className="est-rejilla" x1={M.izq} x2={AN - M.der} y1={y(p)} y2={y(p)} />
              <text className="est-eje" x={M.izq - 6} y={y(p) + 4} textAnchor="end">{etiquetaEje(p)}</text>
            </g>
          ))}
          {MESES_CORTOS.map((m, i) => (
            <text key={m} className="est-eje" x={xMes(i)} y={AL - 8} textAnchor="middle">{m}</text>
          ))}
          {MESES.map((_, i) => {
            const total = series.length * barra + (series.length - 1) * 2
            return (
              <g key={i}>
                {sobre === i && <rect className="est-sombra" x={M.izq + grupo * i + 2} y={M.arr} width={grupo - 4} height={alto} />}
                {series.map((s, k) => {
                  const v = s.valores[i] ?? 0
                  if (!v) return null
                  const x = xMes(i) - total / 2 + k * (barra + 2)
                  const h = Math.max(1, alto - (y(v) - M.arr))
                  const r = Math.min(4, barra / 2, h)
                  // Barra con las puntas de arriba redondeadas (4 px) y apoyada en la base.
                  const d = `M${x},${M.arr + alto} V${y(v) + r} Q${x},${y(v)} ${x + r},${y(v)} H${x + barra - r} Q${x + barra},${y(v)} ${x + barra},${y(v) + r} V${M.arr + alto} Z`
                  return <path key={s.nombre} className={`est-barra ${s.clase}`} d={d} />
                })}
                <rect x={M.izq + grupo * i} y={M.arr} width={grupo} height={alto} fill="transparent" onMouseEnter={() => setSobre(i)} onClick={() => setSobre(i)} />
              </g>
            )
          })}
        </svg>
        {sobre !== null && (
          <div className="est-tooltip" style={{ left: `${(xMes(sobre) / AN) * 100}%` }} role="status">
            <b>{MESES[sobre]}</b>
            {series.map((s) => (
              <span key={s.nombre}>
                <i className={`est-muestra ${s.clase}`} aria-hidden="true" /> {s.nombre}: {s.valores[sobre] ?? '—'}
              </span>
            ))}
          </div>
        )}
      </div>
    </figure>
  )
}
