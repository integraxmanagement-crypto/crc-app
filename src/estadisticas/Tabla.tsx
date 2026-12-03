import { Fragment, type ReactNode } from 'react'
import { type FilaAnio, MESES, type Ocultable, entero, fmt, tasaIncidencia } from './calculo'
import type { ColumnaPropia, Extra } from './datos'

/**
 * Tabla del registro mensual (primera parte), igual al Excel del dueño (03/12/2026). La usan la pantalla y el PDF:
 * horas (propias, terceros, totales, acumuladas), accidentes, días perdidos (del mes, años anteriores, acumulados),
 * índices del mes y acumulados por separado, enfermedades ocupacionales, incidentes, incidentes peligrosos, accidentes de tránsito
 * y las columnas propias de la empresa. Las columnas que la empresa ocultó no salen.
 */
type Props = {
  filas: FilaAnio[] // los meses a mostrar (en el PDF, hasta el mes elegido)
  extras: (Extra | null)[] // lo llenado en las columnas propias, por mes (índice 0 = enero)
  columnas: ColumnaPropia[] // columnas propias activas, en orden
  ocultas: Ocultable[]
  clase: string
  accion?: (fila: FilaAnio) => ReactNode // botón Llenar/Editar (solo en pantalla)
  vacio?: (fila: FilaAnio) => string
}

export function TablaRegistro({ filas, extras, columnas, ocultas, clase, accion, vacio }: Props) {
  const ve = (k: Ocultable) => !ocultas.includes(k)
  const terceros = ve('hht_terceros')
  const anteriores = ve('dias_anteriores')
  const enfermedades = ve('enfermedades')
  const sueltas = ([['incidentes', 'Incidentes'], ['incidentes_peligrosos', 'Incidentes peligrosos'], ['transito', 'Accidentes de tránsito']] as const).filter(([k]) => ve(k))
  const nAcc = (ve('leves') ? 1 : 0) + 2
  const nHoras = terceros ? 4 : 2
  const nDias = anteriores ? 3 : 2
  const nPropias = columnas.reduce((a, c) => a + (c.tipo === 'numero' && c.acumula ? 2 : 1), 0)
  const nDatos = nHoras + nAcc + nDias + 6 + (enfermedades ? 4 : 0) + sueltas.length + nPropias

  // Acumulado de las columnas propias que suman mes a mes.
  const acumPropias: Record<string, number>[] = []
  const corrida: Record<string, number> = {}
  filas.forEach((f) => {
    const e = extras[f.mes - 1]
    for (const c of columnas) if (c.tipo === 'numero' && c.acumula && e && typeof e[c.id] === 'number') corrida[c.id] = (corrida[c.id] ?? 0) + (e[c.id] as number)
    acumPropias.push({ ...corrida })
  })
  const valorPropio = (e: Extra | null, c: ColumnaPropia) => {
    const v = e?.[c.id]
    return v === undefined || v === null || v === '' ? '—' : typeof v === 'number' ? entero(v) : v
  }
  const horasAcum = (f: FilaAnio) => f.acumDatos.hht_propias + (terceros ? f.acumDatos.hht_terceros : 0)
  const diasAcum = (f: FilaAnio) => f.acumDatos.dias_perdidos + (anteriores ? f.acumDatos.dias_anteriores : 0)
  const ultima = [...filas].reverse().find((f) => f.datos)
  const iUltima = ultima ? filas.indexOf(ultima) : -1

  return (
    <table className={clase}>
      <thead>
        <tr>
          <th rowSpan={2}>Mes</th>
          <th colSpan={nHoras}>Horas hombre trabajadas</th>
          <th colSpan={nAcc}>N.° de accidentes de trabajo</th>
          <th colSpan={nDias}>Días perdidos</th>
          <th colSpan={3}>Índices del mes</th>
          <th colSpan={3}>Índices acumulados</th>
          {enfermedades && <th colSpan={4}>Enfermedades ocupacionales</th>}
          {sueltas.map(([k, n]) => <th key={k} rowSpan={2}>{n}</th>)}
          {columnas.map((c) => (c.tipo === 'numero' && c.acumula ? <th key={c.id} colSpan={2}>{c.nombre}</th> : <th key={c.id} rowSpan={2}>{c.nombre}</th>))}
          {accion && <th rowSpan={2} aria-label="Acción" />}
        </tr>
        <tr>
          <th>Propias</th>
          {terceros && <><th>Terceros</th><th>Totales</th></>}
          <th>Acumuladas</th>
          {ve('leves') && <th>Leves</th>}
          <th>Incapacitantes</th>
          <th>Mortales</th>
          <th>Del mes</th>
          {anteriores && <th>De años anteriores</th>}
          <th>Acumulados</th>
          <th>IF</th><th>IG</th><th>IA</th>
          <th>IF</th><th>IG</th><th>IA</th>
          {enfermedades && <><th>N.° de enfermos</th><th>Expuestos</th><th>Tasa de incidencia %</th><th>Con cáncer</th></>}
          {columnas.filter((c) => c.tipo === 'numero' && c.acumula).map((c) => <Fragment key={c.id}><th>Mes</th><th>Acumulado</th></Fragment>)}
        </tr>
      </thead>
      <tbody>
        {filas.map((f, i) => {
          const d = f.datos
          const e = extras[f.mes - 1]
          return (
            <tr key={f.mes} className={d ? '' : 'est-sin'}>
              <th>{MESES[f.mes - 1]}</th>
              {d ? (
                <>
                  <td>{entero(d.hht_propias)}</td>
                  {terceros && <><td>{entero(d.hht_terceros)}</td><td>{entero(d.hht_propias + d.hht_terceros)}</td></>}
                  <td>{entero(horasAcum(f))}</td>
                  {ve('leves') && <td>{d.leves}</td>}
                  <td>{d.incapacitantes}</td>
                  <td>{d.mortales}</td>
                  <td>{d.dias_perdidos}</td>
                  {anteriores && <td>{d.dias_anteriores}</td>}
                  <td>{diasAcum(f)}</td>
                  <td>{fmt(f.mesIdx.if)}</td><td>{fmt(f.mesIdx.ig)}</td><td>{fmt(f.mesIdx.ia)}</td>
                  <td>{fmt(f.acum.if)}</td><td>{fmt(f.acum.ig)}</td><td>{fmt(f.acum.ia)}</td>
                  {enfermedades && <><td>{d.enfermedades}</td><td>{d.expuestos}</td><td>{fmt(tasaIncidencia(d))}</td><td>{d.cancer}</td></>}
                  {sueltas.map(([k]) => <td key={k}>{d[k]}</td>)}
                  {columnas.map((c) => (c.tipo === 'numero' && c.acumula
                    ? <Fragment key={c.id}><td>{valorPropio(e, c)}</td><td>{acumPropias[i][c.id] !== undefined ? entero(acumPropias[i][c.id]) : '—'}</td></Fragment>
                    : <td key={c.id} className={c.tipo === 'texto' ? 'est-texto' : ''}>{valorPropio(e, c)}</td>))}
                </>
              ) : (
                <td colSpan={nDatos}>{vacio ? vacio(f) : 'Sin datos'}</td>
              )}
              {accion && <td>{accion(f)}</td>}
            </tr>
          )
        })}
      </tbody>
      {ultima && (
        <tfoot>
          <tr>
            <th>Total</th>
            <td>{entero(ultima.acumDatos.hht_propias)}</td>
            {terceros && <><td>{entero(ultima.acumDatos.hht_terceros)}</td><td>{entero(ultima.acumDatos.hht_propias + ultima.acumDatos.hht_terceros)}</td></>}
            <td>{entero(horasAcum(ultima))}</td>
            {ve('leves') && <td>{ultima.acumDatos.leves}</td>}
            <td>{ultima.acumDatos.incapacitantes}</td>
            <td>{ultima.acumDatos.mortales}</td>
            <td>{ultima.acumDatos.dias_perdidos}</td>
            {anteriores && <td>{ultima.acumDatos.dias_anteriores}</td>}
            <td>{diasAcum(ultima)}</td>
            <td colSpan={3} />
            <td>{fmt(ultima.acum.if)}</td><td>{fmt(ultima.acum.ig)}</td><td>{fmt(ultima.acum.ia)}</td>
            {enfermedades && <><td>{ultima.acumDatos.enfermedades}</td><td /><td /><td>{ultima.acumDatos.cancer}</td></>}
            {sueltas.map(([k]) => <td key={k}>{ultima.acumDatos[k]}</td>)}
            {columnas.map((c) => (c.tipo === 'numero' && c.acumula
              ? <Fragment key={c.id}><td /><td>{acumPropias[iUltima][c.id] !== undefined ? entero(acumPropias[iUltima][c.id]) : '—'}</td></Fragment>
              : <td key={c.id} />))}
            {accion && <td />}
          </tr>
        </tfoot>
      )}
    </table>
  )
}
