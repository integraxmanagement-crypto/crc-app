import { forwardRef } from 'react'
import { COLUMNAS, ESTANDARES, MESES, type Config, type FilaAnio, entero, fmt, tasaIncidencia, trimestresHasta } from './calculo'
import type { Formato, Trimestre } from './datos'

/**
 * Las dos hojas del registro de estadísticas para el PDF (como el Excel del dueño, con las fórmulas corregidas):
 * hoja 1 = la «1era parte» de enero al mes elegido; hoja 2 = la «2da parte» de los trimestres cerrados hasta ese mes.
 * Se dibujan fuera de la pantalla y se fotografían (pdf.ts de esta carpeta).
 */
type Props = {
  empresa: string
  ruc: string
  sede: string
  anio: number
  hasta: number
  filas: FilaAnio[]
  config: Config
  trimestres: Trimestre[] // de la sede elegida (vacío para «Toda la empresa»)
  esEmpresa: boolean
  formato: Formato
}

const TRIM = ['Primer trimestre (enero a marzo)', 'Segundo trimestre (abril a junio)', 'Tercer trimestre (julio a septiembre)', 'Cuarto trimestre (octubre a diciembre)']

export const HojasPdf = forwardRef<HTMLDivElement, Props>(function HojasPdf({ empresa, ruc, sede, anio, hasta, filas, config, trimestres, esEmpresa, formato }, ref) {
  const visibles = filas.slice(0, hasta)
  const tot = visibles[visibles.length - 1]
  const fecha = (d: string | null) => (d ? d.split('-').reverse().join('/') : '')
  const cab = (hoja: 'mensual' | 'trimestral') => (
    <table className="est-hoja-cab">
      <tbody>
        <tr>
          <th>Código</th><td>{formato[`${hoja}_codigo`]}</td><th>Versión</th><td>{formato[`${hoja}_version`]}</td>
          <th>Fecha de aprobación</th><td>{fecha(formato[`${hoja}_aprobado`])}</td>
        </tr>
        <tr>
          <th>Razón social</th><td colSpan={3}>{empresa}</td><th>RUC</th><td>{ruc}</td>
        </tr>
        <tr>
          <th>Sede</th><td colSpan={3}>{sede}</td><th>Año</th><td>{anio}</td>
        </tr>
      </tbody>
    </table>
  )
  const consideradas = COLUMNAS.filter((c) => config.columnas.includes(c.clave)).map((c) => c.nombre.toLowerCase())
  const nT = trimestresHasta(hasta)
  return (
    <div ref={ref} className="est-hojas" aria-hidden="true">
      <section className="est-hoja">
        <h2>REGISTRO DE ESTADÍSTICAS DE SEGURIDAD Y SALUD EN EL TRABAJO · PRIMERA PARTE</h2>
        <p className="est-hoja-sub">Enero a {MESES[hasta - 1].toLowerCase()} de {anio}</p>
        {cab('mensual')}
        <table className="est-hoja-tabla">
          <thead>
            <tr>
              <th rowSpan={2}>Mes</th>
              <th colSpan={2}>Horas hombre trabajadas</th>
              <th colSpan={3}>N.° de accidentes</th>
              <th colSpan={2}>Días perdidos</th>
              <th colSpan={3}>Índices del mes</th>
              <th colSpan={3}>Índices acumulados</th>
              <th colSpan={4}>Enfermedades ocupacionales</th>
              <th rowSpan={2}>Incid.</th>
              <th rowSpan={2}>Incid. pelig.</th>
              <th rowSpan={2}>Acc. tránsito</th>
            </tr>
            <tr>
              <th>Propias</th><th>Terceros</th>
              <th>Leves</th><th>Incap.</th><th>Mort.</th>
              <th>Del mes</th><th>Años ant.</th>
              <th>IF</th><th>IG</th><th>IA</th>
              <th>IF</th><th>IG</th><th>IA</th>
              <th>N.°</th><th>Expuestos</th><th>Tasa %</th><th>Cáncer</th>
            </tr>
          </thead>
          <tbody>
            {visibles.map((f) => {
              const d = f.datos
              return (
                <tr key={f.mes}>
                  <th>{MESES[f.mes - 1]}</th>
                  {d ? (
                    <>
                      <td>{entero(d.hht_propias)}</td><td>{entero(d.hht_terceros)}</td>
                      <td>{d.leves}</td><td>{d.incapacitantes}</td><td>{d.mortales}</td>
                      <td>{d.dias_perdidos}</td><td>{d.dias_anteriores}</td>
                      <td>{fmt(f.mesIdx.if)}</td><td>{fmt(f.mesIdx.ig)}</td><td>{fmt(f.mesIdx.ia)}</td>
                      <td>{fmt(f.acum.if)}</td><td>{fmt(f.acum.ig)}</td><td>{fmt(f.acum.ia)}</td>
                      <td>{d.enfermedades}</td><td>{d.expuestos}</td><td>{fmt(tasaIncidencia(d))}</td><td>{d.cancer}</td>
                      <td>{d.incidentes}</td><td>{d.incidentes_peligrosos}</td><td>{d.transito}</td>
                    </>
                  ) : (
                    <td colSpan={20} className="est-hoja-vacio">Sin datos</td>
                  )}
                </tr>
              )
            })}
          </tbody>
          {tot && (
            <tfoot>
              <tr>
                <th>Total</th>
                <td>{entero(tot.acumDatos.hht_propias)}</td><td>{entero(tot.acumDatos.hht_terceros)}</td>
                <td>{tot.acumDatos.leves}</td><td>{tot.acumDatos.incapacitantes}</td><td>{tot.acumDatos.mortales}</td>
                <td>{tot.acumDatos.dias_perdidos}</td><td>{tot.acumDatos.dias_anteriores}</td>
                <td colSpan={3} />
                <td>{fmt(tot.acum.if)}</td><td>{fmt(tot.acum.ig)}</td><td>{fmt(tot.acum.ia)}</td>
                <td>{tot.acumDatos.enfermedades}</td><td /><td /><td>{tot.acumDatos.cancer}</td>
                <td>{tot.acumDatos.incidentes}</td><td>{tot.acumDatos.incidentes_peligrosos}</td><td>{tot.acumDatos.transito}</td>
              </tr>
            </tfoot>
          )}
        </table>
        <p className="est-hoja-nota">
          Fórmula: {ESTANDARES[config.estandar].nombre}. {ESTANDARES[config.estandar].detalle} Se consideran: {consideradas.join(', ')}.
          IF = accidentes × base / horas; IG = días perdidos × base / horas; IA = IF × IG / 1000. Tasa de enfermedades = enfermos × 100 / expuestos.
        </p>
        <div className="est-hoja-firma"><span>Responsable del registro</span><span>Firma</span></div>
      </section>
      <section className="est-hoja">
        <h2>REGISTRO DE ESTADÍSTICAS DE SEGURIDAD Y SALUD EN EL TRABAJO · SEGUNDA PARTE</h2>
        <p className="est-hoja-sub">Análisis trimestral hasta {MESES[hasta - 1].toLowerCase()} de {anio}</p>
        {cab('trimestral')}
        {esEmpresa ? (
          <p className="est-hoja-vacio">La segunda parte se llena por sede. Elige una sede para ver su análisis trimestral.</p>
        ) : !nT ? (
          <p className="est-hoja-vacio">Todavía no se cierra ningún trimestre hasta {MESES[hasta - 1].toLowerCase()}.</p>
        ) : (
          [...Array(nT).keys()].map((i) => {
            const t = trimestres.find((x) => x.trimestre === i + 1)
            return (
              <table key={i} className="est-hoja-trim">
                <caption>{TRIM[i]}</caption>
                <tbody>
                  <tr><th>Resultados frente a los objetivos</th><td>{t?.resultados || '—'}</td></tr>
                  <tr><th>Análisis de las causas</th><td>{t?.causas || '—'}</td></tr>
                  <tr><th>Conclusiones y recomendaciones</th><td>{t?.conclusiones || '—'}</td></tr>
                  <tr><th>Responsable</th><td>{[t?.responsable, t?.cargo].filter(Boolean).join(' · ') || '—'}{t?.fecha ? ` · ${t.fecha.split('-').reverse().join('/')}` : ''}</td></tr>
                </tbody>
              </table>
            )
          })
        )}
        <div className="est-hoja-firma"><span>Responsable</span><span>Firma</span></div>
      </section>
    </div>
  )
})
