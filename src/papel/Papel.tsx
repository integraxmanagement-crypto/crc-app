import { Leaf } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Esqueleto } from '../Esqueleto'
import { Aviso } from '../empresas/campos'
import { Ventana } from '../inspecciones/Ventana'
import { type ConteoMes, EQUIVALENCIAS, HOJAS_POR, type ResultadoPapel, calcularPapel, leerConteoPapel, sumarMeses } from './calculo'

const num = (n: number, dec = 0) => n.toLocaleString('es-PE', { maximumFractionDigits: dec, minimumFractionDigits: 0 })
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'setiembre', 'octubre', 'noviembre', 'diciembre']
const nombreMes = (mes: string) => `${MESES[Number(mes.slice(5, 7)) - 1]} ${mes.slice(0, 4)}`

/** Las equivalencias, en el orden en que se leen. Las comparten la tarjeta y la ventana. */
const equivalencias = (r: ResultadoPapel) => [
  { valor: num(r.resmas, 1), nombre: 'resmas de papel' },
  { valor: num(r.arboles, 2), nombre: 'árboles' },
  { valor: num(r.agua), nombre: 'litros de agua' },
  { valor: num(r.co2, 1), nombre: 'kg de CO₂' },
]

function Equivalencias({ r }: { r: ResultadoPapel }) {
  return (
    <dl className="papel-equiv">
      {equivalencias(r).map((e) => (
        <div key={e.nombre}>
          <dt>{e.nombre}</dt>
          <dd>{e.valor}</dd>
        </div>
      ))}
    </dl>
  )
}

/**
 * Calculadora de papel (pedido del dueño, 17/11/2026), en el inicio: las hojas que no se imprimieron gracias a lo que CRC digitaliza
 * (inspecciones, planes de acción, fotos, programas anuales, entregas de EPP, condiciones y solicitudes), con sus equivalencias.
 * Es una estimación: el detalle, el cálculo por mes y los supuestos se ven en «Ver el cálculo».
 */
export function TarjetaPapel({ online }: { online: boolean }) {
  const [meses, setMeses] = useState<ConteoMes[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [abierta, setAbierta] = useState(false)

  useEffect(() => {
    if (!online) return
    leerConteoPapel().then(setMeses, (e) => setError((e as Error).message))
  }, [online])

  const total = useMemo(() => (meses ? calcularPapel(sumarMeses(meses)) : null), [meses])
  return (
    <section className="pendientes resumen papel-tarjeta" aria-label="Papel ahorrado">
      <div className="resumen-cab">
        <span className="resumen-icono" aria-hidden="true"><Leaf size={18} /></span>
        <h2>Papel que estamos ahorrando</h2>
      </div>
      <Aviso>{error}</Aviso>
      {!online ? (
        <p className="nota">El papel ahorrado se calcula con señal.</p>
      ) : !total ? (
        !error && <Esqueleto forma="lista" filas={1} />
      ) : total.hojas === 0 ? (
        <p className="nota">Todavía no hay documentos digitalizados. Cada inspección cerrada ya cuenta.</p>
      ) : (
        <>
          <div className="papel-cuerpo">
            <p className="papel-cifra">
              <b>{num(total.hojas)}</b>
              <span>hojas A4 que no se imprimieron</span>
            </p>
            <Equivalencias r={total} />
          </div>
          <button className="btn-link papel-ver" type="button" onClick={() => setAbierta(true)}>Ver el cálculo y por mes</button>
        </>
      )}
      {abierta && meses && <VentanaPapel meses={meses} onCerrar={() => setAbierta(false)} />}
    </section>
  )
}

function VentanaPapel({ meses, onCerrar }: { meses: ConteoMes[]; onCerrar: () => void }) {
  // Del mes más reciente al más antiguo (así lo último queda a mano).
  const lista = useMemo(() => meses.map((m) => m.mes).sort().reverse(), [meses])
  const [vista, setVista] = useState<'total' | 'mes'>('total')
  const [mes, setMes] = useState(lista[0] ?? '')
  const r = useMemo(() => calcularPapel(sumarMeses(meses, vista === 'mes' ? mes : undefined)), [meses, vista, mes])
  const desde = lista.length ? nombreMes(lista[lista.length - 1]) : ''

  return (
    <Ventana titulo="Papel ahorrado" onCerrar={onCerrar} angosta>
      <div className="papel-detalle">
        <div className="papel-controles">
          <div className="selector-tema papel-vista" role="radiogroup" aria-label="Periodo del cálculo">
            <button type="button" role="radio" aria-checked={vista === 'total'} onClick={() => setVista('total')}>
              <span>Todo el tiempo</span>
            </button>
            <button type="button" role="radio" aria-checked={vista === 'mes'} onClick={() => setVista('mes')}>
              <span>Por mes</span>
            </button>
          </div>
          {vista === 'mes' && (
            <label className="papel-mes">
              <span className="solo-lectores">Mes</span>
              <select value={mes} onChange={(e) => setMes(e.target.value)}>
                {lista.map((m) => <option key={m} value={m}>{nombreMes(m)}</option>)}
              </select>
            </label>
          )}
        </div>

        <p className="papel-cifra papel-cifra-grande">
          <b>{num(r.hojas)}</b>
          <span>hojas A4 que no se imprimieron {vista === 'mes' ? `en ${nombreMes(mes)}` : desde ? `desde ${desde}` : ''}</span>
        </p>
        <Equivalencias r={r} />

        <h3>De dónde sale</h3>
        <ul className="papel-lista">
          {r.filas.map((f) => {
            const [titulo, aparte] = HOJAS_POR[f.clave].nombre.split(' (')
            return (
              <li key={f.clave}>
                <span className="papel-lista-nombre">
                  {titulo}
                  <small>{num(f.cantidad)} × {num(HOJAS_POR[f.clave].hojas, 2)} hojas{aparte ? ` · ${aparte.replace(/\)$/, '')}` : ''}</small>
                </span>
                <b>{num(f.hojas)}</b>
              </li>
            )
          })}
          <li className="papel-lista-total">
            <span className="papel-lista-nombre">Total</span>
            <b>{num(r.hojas)}</b>
          </li>
        </ul>

        <details className="papel-supuestos">
          <summary>Cómo se calcula</summary>
          <ul>
            <li>1 hoja A4 de 80 g pesa {EQUIVALENCIAS.gramosPorHoja} g: son {num(r.kilos, 1)} kg de papel.</li>
            <li>1 árbol rinde unas {num(EQUIVALENCIAS.hojasPorArbol)} hojas.</li>
            <li>Fabricar 1 hoja usa unos {EQUIVALENCIAS.litrosAguaPorHoja} litros de agua y emite unos {EQUIVALENCIAS.gramosCo2PorHoja} g de CO₂.</li>
          </ul>
          <p>
            Es una estimación. Las hojas por documento son un promedio de lo que ocuparía cada tipo de registro en papel, no el número exacto de páginas.
            No cuenta lo anulado ni los borradores. Cada persona ve lo de su empresa y sus sedes. Las equivalencias son cifras de referencia de uso común en la industria del papel.
          </p>
        </details>
      </div>
    </Ventana>
  )
}
