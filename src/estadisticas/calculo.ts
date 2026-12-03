/**
 * Cálculo de los índices de seguridad (Estadísticas, pedido del dueño, 03/12/2026). Corrige los errores del Excel «ÍNDICES
 * CORPORATIVOS»: misma regla para el mes y el acumulado, acumulados por suma (no celda por celda), sin valores escritos a mano.
 *  · Perú (RM 050-2013-TR): IF = accidentes × 1 000 000 / HHT; IG = días perdidos × 1 000 000 / HHT; IA = IF × IG / 1000.
 *  · OSHA: la misma idea con base 200 000 horas (100 trabajadores a tiempo completo).
 *  · ANSI Z16.1: base 1 000 000 y cada accidente mortal carga 6000 días perdidos.
 * Qué accidentes entran, si se suman las horas de terceros y los días de años anteriores lo decide el engranaje (columnas).
 */
export type Estandar = 'peru' | 'osha' | 'ansi'
export type Columna = 'leves' | 'incapacitantes' | 'mortales' | 'hht_terceros' | 'dias_anteriores'
export type Config = { estandar: Estandar; columnas: Columna[] }
export const CONFIG_INICIAL: Config = { estandar: 'peru', columnas: ['incapacitantes', 'mortales', 'dias_anteriores'] }

export const ESTANDARES: Record<Estandar, { nombre: string; base: number; detalle: string }> = {
  peru: { nombre: 'Perú (RM 050-2013-TR)', base: 1_000_000, detalle: 'Por cada millón de horas trabajadas.' },
  osha: { nombre: 'OSHA', base: 200_000, detalle: 'Por cada 200 000 horas trabajadas (100 trabajadores en un año).' },
  ansi: { nombre: 'ANSI Z16.1', base: 1_000_000, detalle: 'Por cada millón de horas; cada accidente mortal cuenta 6000 días perdidos.' },
}

/** Columnas del Excel que la empresa puede no usar (03/12/2026). Las horas propias, incapacitantes, mortales y días del mes siempre van. */
export type Ocultable = 'hht_terceros' | 'leves' | 'dias_anteriores' | 'enfermedades' | 'incidentes' | 'incidentes_peligrosos' | 'transito'
export const OCULTABLES: { clave: Ocultable; nombre: string }[] = [
  { clave: 'hht_terceros', nombre: 'Horas de terceros (contratistas)' },
  { clave: 'leves', nombre: 'Accidentes leves' },
  { clave: 'dias_anteriores', nombre: 'Días perdidos de accidentes de años anteriores' },
  { clave: 'enfermedades', nombre: 'Enfermedades ocupacionales (enfermos, expuestos, tasa, cáncer)' },
  { clave: 'incidentes', nombre: 'Incidentes' },
  { clave: 'incidentes_peligrosos', nombre: 'Incidentes peligrosos' },
  { clave: 'transito', nombre: 'Accidentes de tránsito' },
]
/** Lo que cuenta en los índices, sin las columnas ocultas. */
export const configEfectiva = (cfg: Config, ocultas: Ocultable[]): Config => ({ ...cfg, columnas: cfg.columnas.filter((c) => !(ocultas as string[]).includes(c)) })

export const COLUMNAS: { clave: Columna; nombre: string; ayuda: string }[] = [
  { clave: 'leves', nombre: 'Accidentes leves', ayuda: 'Se suman al índice de frecuencia.' },
  { clave: 'incapacitantes', nombre: 'Accidentes incapacitantes', ayuda: 'Se suman al índice de frecuencia.' },
  { clave: 'mortales', nombre: 'Accidentes mortales', ayuda: 'Se suman al índice de frecuencia.' },
  { clave: 'hht_terceros', nombre: 'Horas de terceros', ayuda: 'Se suman a las horas trabajadas de los índices.' },
  { clave: 'dias_anteriores', nombre: 'Días perdidos de accidentes de años anteriores', ayuda: 'Se suman al índice de gravedad.' },
]

export type DatosMes = {
  hht_propias: number
  hht_terceros: number
  leves: number
  incapacitantes: number
  mortales: number
  dias_perdidos: number
  dias_anteriores: number
  enfermedades: number
  expuestos: number
  cancer: number
  incidentes: number
  incidentes_peligrosos: number
  transito: number
}
export const CAMPOS: (keyof DatosMes)[] = ['hht_propias', 'hht_terceros', 'leves', 'incapacitantes', 'mortales', 'dias_perdidos', 'dias_anteriores',
  'enfermedades', 'expuestos', 'cancer', 'incidentes', 'incidentes_peligrosos', 'transito']
export const VACIO: DatosMes = Object.fromEntries(CAMPOS.map((c) => [c, 0])) as DatosMes

export const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']
export const MESES_CORTOS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Set', 'Oct', 'Nov', 'Dic']

/** Suma varios meses o sedes. */
export function sumar(lista: (DatosMes | null | undefined)[]): DatosMes {
  const t = { ...VACIO }
  for (const d of lista) if (d) for (const c of CAMPOS) t[c] += Number(d[c]) || 0
  return t
}

/** Lo que entra en los índices según el engranaje. */
export function partes(d: DatosMes, cfg: Config) {
  const con = (c: Columna) => cfg.columnas.includes(c)
  const accidentes = (con('leves') ? d.leves : 0) + (con('incapacitantes') ? d.incapacitantes : 0) + (con('mortales') ? d.mortales : 0)
  const horas = d.hht_propias + (con('hht_terceros') ? d.hht_terceros : 0)
  const dias = d.dias_perdidos + (con('dias_anteriores') ? d.dias_anteriores : 0) + (cfg.estandar === 'ansi' ? 6000 * d.mortales : 0)
  return { accidentes, horas, dias }
}

export type Indices = { if: number | null; ig: number | null; ia: number | null }

/** IF, IG e IA de un periodo (un mes o el acumulado). Sin horas no hay índice (null), en vez del «#¡VALOR!» del Excel. */
export function indices(d: DatosMes, cfg: Config): Indices {
  const { accidentes, horas, dias } = partes(d, cfg)
  if (!horas) return { if: null, ig: null, ia: null }
  const base = ESTANDARES[cfg.estandar].base
  const fi = (accidentes * base) / horas
  const gi = (dias * base) / horas
  return { if: fi, ig: gi, ia: (fi * gi) / 1000 }
}

/** Tasa de incidencia de enfermedades ocupacionales: enfermos por cada 100 expuestos. */
export const tasaIncidencia = (d: DatosMes) => (d.expuestos ? (d.enfermedades * 100) / d.expuestos : null)

export type FilaAnio = { mes: number; datos: DatosMes | null; mesIdx: Indices; acum: Indices; acumDatos: DatosMes }

/** Las 12 filas del año: índices del mes y acumulados hasta ese mes (solo con los meses llenados). */
export function filasDelAnio(meses: (DatosMes | null)[], cfg: Config): FilaAnio[] {
  const filas: FilaAnio[] = []
  let acum = { ...VACIO }
  for (let m = 0; m < 12; m++) {
    const d = meses[m] ?? null
    if (d) acum = sumar([acum, d])
    filas.push({ mes: m + 1, datos: d, mesIdx: d ? indices(d, cfg) : { if: null, ig: null, ia: null }, acum: indices(acum, cfg), acumDatos: acum })
  }
  return filas
}

/** Objetivo de una sede con «% de mejora»: el índice anual del año anterior menos ese porcentaje. */
export function objetivoPorcentaje(anterior: DatosMes, cfg: Config, porcentaje: number): Indices {
  const i = indices(anterior, cfg)
  const f = 1 - porcentaje / 100
  return { if: i.if === null ? null : i.if * f, ig: i.ig === null ? null : i.ig * f, ia: i.ia === null ? null : i.ia * f }
}

/**
 * Objetivo de la empresa calculado de sus sedes: promedio ponderado por las horas del año anterior de cada sede
 * (una sede con más horas pesa más). Si ninguna sede tiene horas, promedio simple.
 */
export function objetivoEmpresa(sedes: { obj: Indices; horas: number }[]): Indices {
  const r: Indices = { if: null, ig: null, ia: null }
  for (const k of ['if', 'ig', 'ia'] as const) {
    const con = sedes.filter((s) => s.obj[k] !== null)
    if (!con.length) continue
    const pesos = con.reduce((a, s) => a + s.horas, 0)
    r[k] = pesos > 0 ? con.reduce((a, s) => a + (s.obj[k] as number) * s.horas, 0) / pesos : con.reduce((a, s) => a + (s.obj[k] as number), 0) / con.length
  }
  return r
}

export const fmt = (n: number | null | undefined, dec = 2) =>
  n === null || n === undefined || !Number.isFinite(n) ? '—' : n.toLocaleString('es-PE', { minimumFractionDigits: dec, maximumFractionDigits: dec })
export const entero = (n: number) => n.toLocaleString('es-PE', { maximumFractionDigits: 2 })

/** Trimestres cerrados hasta el mes elegido (para el PDF): marzo → 1, junio → 2… */
export const trimestresHasta = (mes: number) => Math.floor(mes / 3)
