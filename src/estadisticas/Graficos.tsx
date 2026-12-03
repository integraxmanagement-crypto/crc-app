import { useId, useState } from 'react'
import { MESES, MESES_CORTOS, fmt } from './calculo'

/**
 * Gráficos de Estadísticas dibujados a mano en SVG (sin librerías nuevas). Colores validados para tema claro y oscuro
 * (variables --serie-1..3 en estadisticas.css); el texto usa los colores de texto de la app, nunca el de la serie.
 * Siempre hay leyenda (con 2 o más cosas dibujadas) y la tabla de la pestaña es la vista en tabla.
 * El año que se compara va con línea punteada (líneas) o rayado (barras), del mismo color que su serie.
 * Los objetivos van como línea horizontal de trazos, del color de su índice.
 */
export type Clase = 'serie-1' | 'serie-2' | 'serie-3'
export type Serie = { nombre: string; valores: (number | null)[]; clase: Clase; comparado?: boolean }
export type LineaObjetivo = { nombre: string; valor: number; clase: Clase }

const AN = 640
const AL = 260
const M = { izq: 48, der: 16, arr: 14, aba: 28 }
const ancho = AN - M.izq - M.der
const alto = AL - M.arr - M.aba

/** Escala «bonita» del eje: 0 al máximo redondeado, con 4 divisiones. */
function escala(max: number) {
  if (!(max > 0)) return { tope: 1, pasos: [0, 0.25, 0.5, 0.75, 1] }
  const crudo = max / 4
  const p = 10 ** Math.floor(Math.log10(crudo))
  const paso = [1, 2, 2.5, 5, 10].map((k) => k * p).find((k) => k >= crudo) ?? crudo
  return { tope: paso * 4, pasos: [0, 1, 2, 3, 4].map((i) => i * paso) }
}
const xMes = (m: number) => M.izq + (ancho * (m + 0.5)) / 12
const etiquetaEje = (v: number) => (v >= 1000 ? `${Math.round(v / 100) / 10} mil` : fmt(v, v < 10 && v % 1 ? 1 : 0))

function Leyenda({ series, objetivos = [], barras = false }: { series: Serie[]; objetivos?: LineaObjetivo[]; barras?: boolean }) {
  if (series.length + objetivos.length < 2) return null
  return (
    <ul className="est-leyenda">
      {series.map((s) => (
        <li key={s.nombre}>
          <span className={`est-muestra ${s.clase} ${s.comparado ? (barras ? 'est-muestra-rayas' : 'est-muestra-puntos') : ''}`} aria-hidden="true" /> {s.nombre}
        </li>
      ))}
      {objetivos.map((o) => (
        <li key={o.nombre}>
          <span className={`est-muestra est-muestra-obj ${o.clase}`} aria-hidden="true" /> {o.nombre}: {fmt(o.valor)}
        </li>
      ))}
    </ul>
  )
}

function Ejes({ pasos, y }: { pasos: number[]; y: (v: number) => number }) {
  return (
    <>
      {pasos.map((p) => (
        <g key={p}>
          <line className="est-rejilla" x1={M.izq} x2={AN - M.der} y1={y(p)} y2={y(p)} />
          <text className="est-eje" x={M.izq - 6} y={y(p) + 4} textAnchor="end">{etiquetaEje(p)}</text>
        </g>
      ))}
      {MESES_CORTOS.map((m, i) => (
        <text key={m} className="est-eje" x={xMes(i)} y={AL - 8} textAnchor="middle">{m}</text>
      ))}
    </>
  )
}

function Tooltip({ mes, filas }: { mes: number; filas: { clave: string; clase?: string; comparado?: boolean; texto: string }[] }) {
  return (
    <div className="est-tooltip" style={{ left: `${Math.min(85, Math.max(15, (xMes(mes) / AN) * 100))}%` }} role="status">
      <b>{MESES[mes]}</b>
      {filas.map((f) => (
        <span key={f.clave}>
          {f.clase && <i className={`est-muestra ${f.clase} ${f.comparado ? 'est-muestra-puntos' : ''}`} aria-hidden="true" />} {f.texto}
        </span>
      ))}
    </div>
  )
}

/** Líneas por mes (varios índices y años en un mismo gráfico), con objetivos y tooltip al pasar el dedo o el ratón. */
export function Lineas({ titulo, series, objetivos = [], dec = 2, vacio }: { titulo: string; series: Serie[]; objetivos?: LineaObjetivo[]; dec?: number; vacio?: string }) {
  const [sobre, setSobre] = useState<number | null>(null)
  const id = useId()
  const max = Math.max(0, ...objetivos.map((o) => o.valor), ...series.flatMap((s) => s.valores.map((v) => v ?? 0)))
  const { tope, pasos } = escala(max * 1.1)
  const y = (v: number) => M.arr + alto - (alto * v) / tope
  // Se dibuja primero lo comparado y al final el año elegido, para que quede encima.
  const orden = [...series].sort((a, b) => Number(Boolean(b.comparado)) - Number(Boolean(a.comparado)))
  return (
    <figure className="est-grafico" aria-labelledby={id}>
      <figcaption id={id}>{titulo}</figcaption>
      <Leyenda series={series} objetivos={objetivos} />
      {!series.length ? (
        <p className="nota">{vacio ?? 'Marca al menos un índice para verlo en el gráfico.'}</p>
      ) : (
        <div className="est-lienzo">
          <svg viewBox={`0 0 ${AN} ${AL}`} role="img" aria-label={`${titulo}. El detalle está en la tabla de abajo.`} onMouseLeave={() => setSobre(null)}>
            <Ejes pasos={pasos} y={y} />
            {objetivos.map((o) => <line key={o.nombre} className={`est-objetivo ${o.clase}`} x1={M.izq} x2={AN - M.der} y1={y(o.valor)} y2={y(o.valor)} />)}
            {sobre !== null && <line className="est-guia" x1={xMes(sobre)} x2={xMes(sobre)} y1={M.arr} y2={M.arr + alto} />}
            {orden.map((s) => {
              const tramos: string[] = []
              let actual = ''
              s.valores.forEach((v, i) => {
                if (v === null) { if (actual) tramos.push(actual); actual = ''; return }
                actual += `${actual ? 'L' : 'M'}${xMes(i)},${y(v)}`
              })
              if (actual) tramos.push(actual)
              return (
                <g key={s.nombre} className={`${s.clase} ${s.comparado ? 'est-comparado' : ''}`}>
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
            <Tooltip mes={sobre} filas={[
              ...series.map((s) => ({ clave: s.nombre, clase: s.clase, comparado: s.comparado, texto: `${s.nombre}: ${fmt(s.valores[sobre], dec)}` })),
              ...objetivos.map((o) => ({ clave: `o-${o.nombre}`, texto: `${o.nombre}: ${fmt(o.valor, dec)}` })),
            ]} />
          )}
        </div>
      )}
    </figure>
  )
}

/** Barras agrupadas por mes (cantidades). Las series comparadas (otro año) van rayadas, junto a su par del año elegido. */
export function Barras({ titulo, series, vacio }: { titulo: string; series: Serie[]; vacio?: string }) {
  const [sobre, setSobre] = useState<number | null>(null)
  const id = useId().replace(/:/g, '')
  const max = Math.max(0, ...series.flatMap((s) => s.valores.map((v) => v ?? 0)))
  const { tope, pasos } = escala(Math.max(4, max))
  const y = (v: number) => M.arr + alto - (alto * v) / tope
  const grupo = ancho / 12
  const n = Math.max(1, series.length)
  const barra = Math.max(3, Math.min(14, (grupo - 8 - 2 * (n - 1)) / n))
  const clases = [...new Set(series.filter((s) => s.comparado).map((s) => s.clase))]
  return (
    <figure className="est-grafico" aria-labelledby={id}>
      <figcaption id={id}>{titulo}</figcaption>
      <Leyenda series={series} barras />
      {!series.length ? (
        <p className="nota">{vacio ?? 'Marca al menos una opción para verla en el gráfico.'}</p>
      ) : (
        <div className="est-lienzo">
          <svg viewBox={`0 0 ${AN} ${AL}`} role="img" aria-label={`${titulo}. El detalle está en la tabla del registro.`} onMouseLeave={() => setSobre(null)}>
            <defs>
              {clases.map((c) => (
                <pattern key={c} id={`${id}-${c}`} className={c} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                  <rect className="est-rayas-fondo" width="6" height="6" />
                  <line className="est-rayas" x1="0" y1="0" x2="0" y2="6" />
                </pattern>
              ))}
            </defs>
            <Ejes pasos={pasos} y={y} />
            {MESES.map((_, i) => {
              const total = n * barra + (n - 1) * 2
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
                    return <path key={s.nombre} className={`est-barra ${s.clase} ${s.comparado ? 'est-barra-comparada' : ''}`} d={d}
                      style={s.comparado ? { fill: `url(#${id}-${s.clase})` } : undefined} />
                  })}
                  <rect x={M.izq + grupo * i} y={M.arr} width={grupo} height={alto} fill="transparent" onMouseEnter={() => setSobre(i)} onClick={() => setSobre(i)} />
                </g>
              )
            })}
          </svg>
          {sobre !== null && (
            <Tooltip mes={sobre} filas={series.map((s) => ({ clave: s.nombre, clase: s.clase, comparado: s.comparado, texto: `${s.nombre}: ${s.valores[sobre] ?? '—'}` }))} />
          )}
        </div>
      )}
    </figure>
  )
}
