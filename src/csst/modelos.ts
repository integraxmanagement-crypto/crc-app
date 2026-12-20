// Los modelos de la elección (RM 245-2021-TR y formatos del dueño, 17/12/2026). Son formatos EN BLANCO: los datos de la
// empresa (logo, razón social, RUC, ciudad) y los del proceso se ponen al descargar. Nada de Negusa queda fijo aquí.
import type { Bloque, Documento, Logo, Texto } from './archivo'
import {
  type Empresa, type Expediente, type FilaPadron, type Plazos, CARGOS, hayPersoneros, enLetras, fechaLarga, periodoTexto, TIPO_DOC,
} from './datos'

export type Modelo = {
  clave: string
  titulo: string
  anexo: string | null
  paso: number // desde qué paso tiene sentido descargarlo
  solo?: (e: Expediente) => boolean
}

export const MODELOS: Modelo[] = [
  { clave: 'sindicato', titulo: 'Carta al sindicato', anexo: 'Anexo 1', paso: 1, solo: (e) => e.proceso.hay_sindicato },
  { clave: 'padron', titulo: 'Padrón electoral', anexo: null, paso: 1 },
  { clave: 'convocatoria', titulo: 'Convocatoria', anexo: 'Anexo 2', paso: 2 },
  { clave: 'carta', titulo: 'Carta de candidatura', anexo: 'Anexo 3', paso: 3 },
  { clave: 'inscritos', titulo: 'Lista de inscritos', anexo: 'Anexo 4', paso: 4 },
  { clave: 'tachas', titulo: 'Resolución de tachas', anexo: 'Anexo 5', paso: 4, solo: (e) => e.reclamos.some((r) => r.tipo === 'tacha') },
  { clave: 'aptos', titulo: 'Lista de aptos', anexo: 'Anexo 6', paso: 5 },
  { clave: 'boleta', titulo: 'Boleta electoral (cédula)', anexo: null, paso: 5 },
  { clave: 'inicio', titulo: 'Acta de inicio', anexo: 'Anexo 7', paso: 6 },
  { clave: 'conclusion', titulo: 'Acta de conclusión de la votación', anexo: 'Anexo 8', paso: 7 },
  { clave: 'eleccion', titulo: 'Acta de elección', anexo: 'Anexo 9', paso: 7 },
  { clave: 'impugnacion', titulo: 'Resolución de impugnación', anexo: 'Anexo 10', paso: 7, solo: (e) => e.reclamos.some((r) => r.tipo === 'impugnacion') },
  { clave: 'instalacion', titulo: 'Acta de instalación', anexo: 'Anexo 11', paso: 8 },
]

const N = (s: string) => [{ texto: s, negrita: true }]
const linea = (n = 30) => '_'.repeat(n)

export function armar(clave: string, e: Expediente, emp: Empresa, logo: Logo | null, plazos: Plazos): Documento {
  const p = e.proceso
  const razon = emp.razon_social.toUpperCase()
  const ciudad = p.ciudad || emp.provincia || emp.distrito || '____________'
  const periodo = periodoTexto(p)
  const comite = p.organo === 'comite'
  const ante = comite ? 'ante el Comité de Seguridad y Salud en el Trabajo' : 'como Supervisor de Seguridad y Salud en el Trabajo'
  const c = p.cronograma
  const porId = new Map(e.padron.map((x) => [x.id, x]))
  const doc = (x: FilaPadron | undefined) => (x ? `${TIPO_DOC[x.tipo_documento] ?? ''} ${x.numero_documento}` : '')
  const juntaFirmas = () => {
    const f = CARGOS.filter((k) => e.junta[k.clave]).map((k) => ({ nombre: porId.get(e.junta[k.clave]!)?.apellidos_nombres ?? '', cargo: `${k.titulo} de la Junta Electoral` }))
    return f.length ? f : [{ nombre: '', cargo: 'Representante del empleador' }, { nombre: '', cargo: 'Testigo' }]
  }
  const juntaTexto = () => CARGOS.filter((k) => e.junta[k.clave]).map((k) => `${k.titulo}: ${porId.get(e.junta[k.clave]!)?.apellidos_nombres ?? ''}`).join('\n') || 'No se conformó Junta Electoral (supervisor).'
  const candidatosAptos = e.candidatos.filter((x) => x.estado === 'inscrito' && x.requisitos)
  const todosInscritos = e.candidatos.filter((x) => x.estado !== 'retirado')
  const nombreDe = (padronId: string) => porId.get(padronId)?.apellidos_nombres ?? ''
  const fecha = (iso?: string | null) => fechaLarga(iso, true)
  const base = (titulo: string): Documento => ({ nombre: `${titulo} - ${emp.nombre_comercial || emp.razon_social} ${periodo}`, empresa: emp.razon_social, ruc: emp.ruc, logo, bloques: [] })
  const habiles = (n: number) => `${enLetras(n)} días hábiles`
  const lugarFecha = (iso?: string | null): Bloque => ({ t: 'parrafo', texto: `${ciudad}, ${iso ? fechaLarga(iso) : `____ de ____________ de ${new Date().getFullYear()}`}.`, alinear: 'derecha' })
  let d: Documento
  let b: Bloque[]

  switch (clave) {
    case 'sindicato': {
      d = base('Carta al sindicato')
      b = [
        lugarFecha(null),
        { t: 'parrafo', texto: [{ texto: 'Señores\n' }, { texto: (p.sindicato || 'SINDICATO DE TRABAJADORES').toUpperCase(), negrita: true }, { texto: '\nPresente.-' }], alinear: 'izquierda' },
        { t: 'parrafo', texto: [{ texto: 'Asunto: ', negrita: true }, { texto: `Convocatoria a elecciones de los representantes de los trabajadores ${ante} de ${razon}, periodo ${periodo}.` }] },
        { t: 'parrafo', texto: `Por medio de la presente, y de conformidad con el artículo 49 del Reglamento de la Ley N° 29783, Ley de Seguridad y Salud en el Trabajo, y con el procedimiento aprobado por la Resolución Ministerial N° 245-2021-TR, comunicamos que el mandato de los representantes de los trabajadores vence el ____________, por lo que corresponde a su organización sindical convocar al proceso de elección dentro de los ${enLetras(plazos.convocatoria_sindicato_dias)} días calendario siguientes a la recepción de esta comunicación.` },
        { t: 'parrafo', texto: `De no realizarse la convocatoria en dicho plazo, ${razon} convocará al proceso de elección dentro de los ${habiles(plazos.convocatoria_empleador_dias_habiles)} siguientes.` },
        { t: 'parrafo', texto: 'Sin otro particular, quedamos de ustedes.' },
        { t: 'parrafo', texto: 'Atentamente,', alinear: 'izquierda' },
        { t: 'firmas', personas: [{ nombre: '', cargo: `Representante legal - ${emp.razon_social}` }] },
      ]
      break
    }
    case 'padron': {
      d = base('Padrón electoral')
      const habil = e.padron.filter((x) => !x.excluido)
      b = [
        { t: 'titulo', texto: `PADRÓN ELECTORAL\nELECCIÓN DE LOS REPRESENTANTES DE LOS TRABAJADORES ${comite ? 'ANTE EL COMITÉ' : 'COMO SUPERVISOR'} DE SEGURIDAD Y SALUD EN EL TRABAJO\n${razon} - PERIODO ${periodo}` },
        { t: 'parrafo', texto: `Trabajadores habilitados para votar: ${habil.length}. No figuran la alta dirección ni el personal de confianza (RM 245-2021-TR).`, pequeno: true },
        { t: 'tabla', cabecera: true, anchos: [6, 38, 16, 22, 18], filas: [['N°', 'Apellidos y nombres', 'Documento', 'Cargo', 'Firma'], ...habil.map((x, i) => [String(i + 1), x.apellidos_nombres, doc(x), x.puesto ?? '', ''])] },
        { t: 'firmas', personas: juntaFirmas() },
      ]
      break
    }
    case 'convocatoria': {
      d = base('Convocatoria')
      const fila = (n: number, a: string, t: Texto): Texto[] => [String(n), N(a), t]
      const tit = enLetras(p.titulares)
      const sup = enLetras(p.suplentes)
      b = [
        { t: 'titulo', texto: `CONVOCATORIA AL PROCESO DE ELECCIÓN DE ${comite ? 'LOS REPRESENTANTES TITULARES Y SUPLENTES DE LOS TRABAJADORES ANTE EL COMITÉ' : 'EL SUPERVISOR'} DE SEGURIDAD Y SALUD EN EL TRABAJO DE ${razon} POR EL PERIODO ${periodo}` },
        { t: 'parrafo', texto: `${emp.razon_social}, en cumplimiento del Art. 31º de la Ley 29783 de Seguridad y Salud en el Trabajo y el Art. 49º de su Reglamento D.S. 005-2012-TR, modificado por el D.S. 001-2021-TR, y del Procedimiento aprobado por la Resolución Ministerial N° 245-2021-TR, convoca a las elecciones de ${comite ? 'los representantes de los trabajadores ante el Comité' : 'el Supervisor'} de Seguridad y Salud en el Trabajo, de acuerdo al siguiente cronograma.` },
        {
          t: 'tabla', anchos: [5, 40, 55], filas: [
            fila(1, 'Conformación de la Junta Electoral:', juntaTexto()),
            fila(2, 'Número de representantes titulares y suplentes, a ser elegidos:', comite ? `${tit[0].toUpperCase()}${tit.slice(1)} titulares\n${sup[0].toUpperCase()}${sup.slice(1)} suplentes` : `Un (01) Supervisor titular${p.suplentes ? `\n${sup[0].toUpperCase()}${sup.slice(1)} suplente(s)` : ''}`),
            fila(3, `Plazo del mandato ${comite ? 'del Comité' : 'del Supervisor'}:`, `${enLetras(p.anios)} año(s), contados desde la fecha de instalación (periodo ${periodo})`),
            fila(4, 'Requisitos para postular y ser elegido:', 'Ser trabajador del empleador.\nTener dieciocho (18) años de edad como mínimo.\nDe preferencia, tener capacitación en temas de seguridad y salud en el trabajo o laborar en puestos que permitan tener conocimiento o información sobre los riesgos.'),
            fila(5, 'Modalidad en la que se llevará a cabo el proceso de elecciones:', p.modalidad === 'en_linea' ? `Virtual, desde la aplicación${p.voto_enlace ? ' o el enlace de votación, ingresando el número de documento' : ''}` : 'Presencial'),
            fila(6, 'Personal habilitado para elegir a los representantes de los trabajadores:', `Todos los trabajadores de la empresa con excepción del personal de dirección y de confianza.\nLa nómina de trabajadores habilitados (padrón electoral) se publica el ${fecha(c.convocatoria)}, junto con la presente convocatoria.`),
            fila(7, 'Periodo de inscripción de candidatos:', `Del ${fecha(c.inscripcion_desde)} al ${fecha(c.inscripcion_hasta)}, en horario de trabajo${p.lugar ? `, en ${p.lugar}` : ''}.`),
            fila(8, 'Publicación de la lista de candidatos inscritos:', fecha(c.publicacion_inscritos)),
            fila(9, 'Plazo para las tachas ante la Junta Electoral:', `Del ${fecha(c.publicacion_inscritos)} al ${fecha(c.tachas_hasta)}, por escrito y con la debida sustentación.`),
            fila(10, 'Resolución de tachas:', `Dentro de las ${plazos.tachas_resolucion_horas} horas siguientes a su presentación.`),
            fila(11, 'Publicación de candidatos aptos:', fecha(c.publicacion_aptos)),
            fila(12, 'Designación de personeros (opcional):', !hayPersoneros(p) ? (p.modalidad === 'presencial' ? 'No habrá designación de personeros.' : 'No aplica: la votación es virtual.') : `Hasta el ${fecha(c.personeros_hasta)} (${habiles(plazos.personeros_dias_habiles)} después de la publicación de candidatos aptos), ante la Junta Electoral.`),
            fila(13, 'Fecha de elección, lugar y horario:', `Fecha: ${fecha(c.eleccion)}\nLugar: ${p.modalidad === 'en_linea' ? 'aplicación de la empresa' : p.lugar ?? '____________'}\nHorario: de ${c.hora_inicio ?? '__:__'} a ${c.hora_fin ?? '__:__'}`),
            fila(14, 'Impugnación al acta del proceso electoral:', `Del ${fecha(c.eleccion)} al ${fecha(c.impugnacion_hasta)}, por escrito ante la Junta Electoral.`),
            fila(15, 'Resolución de impugnación al acta:', `Plazo máximo de ${habiles(plazos.impugnacion_resolucion_dias_habiles)}.`),
            fila(16, `Instalación ${comite ? 'del Comité' : 'del Supervisor'}:`, `${fecha(c.instalacion)} (dentro de los ${habiles(plazos.instalacion_dias_habiles)} siguientes a la elección).`),
          ],
        },
        { t: 'parrafo', texto: 'Nota: se consideran días hábiles de lunes a viernes, sin contar los feriados.', pequeno: true },
        lugarFecha(c.convocatoria),
        { t: 'firmas', personas: [{ nombre: '', cargo: p.hay_sindicato ? `Por ${p.sindicato ?? 'la organización sindical'}` : 'Gerente General' }] },
      ]
      break
    }
    case 'carta': {
      d = base('Carta de candidatura')
      b = [
        { t: 'titulo', texto: `CARTA PRESENTANDO LA CANDIDATURA PARA SER ${comite ? 'REPRESENTANTE TITULAR O SUPLENTE DE LOS TRABAJADORES ANTE EL COMITÉ' : 'SUPERVISOR'} DE SEGURIDAD Y SALUD EN EL TRABAJO DE ${razon}\nPERIODO ${periodo}` },
        lugarFecha(null),
        { t: 'parrafo', texto: [{ texto: 'Señores\n' }, { texto: razon, negrita: true }, { texto: '\nPresente.-' }], alinear: 'izquierda' },
        { t: 'parrafo', texto: [{ texto: 'Asunto: ', negrita: true }, { texto: `Candidato para ${comite ? 'representante de los trabajadores ante el Comité' : 'Supervisor'} de Seguridad y Salud en el Trabajo de ${razon} para el periodo ${periodo}.` }] },
        { t: 'parrafo', texto: `Tengo a bien dirigirme a ustedes a fin de poner mi candidatura / la candidatura de ${linea(36)} para ${comite ? 'representante ante el Comité' : 'Supervisor'} de Seguridad y Salud en el Trabajo para el periodo ${periodo}.` },
        { t: 'parrafo', texto: 'Manifiesto / manifestamos que la candidatura cumple con los requisitos a que hace referencia el artículo 47º del Reglamento de la Ley de Seguridad y Salud en el Trabajo.' },
        { t: 'parrafo', texto: 'Adjunto los documentos que lo acreditan:' },
        { t: 'lista', items: ['Anexo 1: Copia del documento que lo acredita como trabajador de la empresa.', 'Anexo 2: Copia simple de su documento de identidad para acreditar su edad.'] },
        { t: 'parrafo', texto: 'Sin otro particular, valga la ocasión para expresar a ustedes los sentimientos de consideración y estima.' },
        { t: 'parrafo', texto: 'Atentamente,', alinear: 'izquierda' },
        { t: 'firmas', personas: [{ nombre: 'NOMBRE:', cargo: 'DNI / CE N°:' }] },
      ]
      break
    }
    case 'inscritos':
    case 'aptos': {
      const aptos = clave === 'aptos'
      d = base(aptos ? 'Lista de candidatos aptos' : 'Lista de candidatos inscritos')
      const lista = aptos ? candidatosAptos : todosInscritos
      b = [
        { t: 'titulo', texto: `${aptos ? 'LISTA DE CANDIDATOS APTOS' : 'LISTA DE CANDIDATOS INSCRITOS'}\nELECCIÓN ${comite ? 'DE LOS REPRESENTANTES DE LOS TRABAJADORES ANTE EL COMITÉ' : 'DEL SUPERVISOR'} DE SEGURIDAD Y SALUD EN EL TRABAJO\n${razon} - PERIODO ${periodo}` },
        { t: 'parrafo', texto: aptos ? `La Junta Electoral publica la lista de candidatos aptos, luego de resueltas las tachas, el ${fecha(c.publicacion_aptos)}.` : `Periodo de inscripción: del ${fecha(c.inscripcion_desde)} al ${fecha(c.inscripcion_hasta)}. Las tachas se presentan hasta el ${fecha(c.tachas_hasta)}.` },
        { t: 'tabla', cabecera: true, anchos: [8, 52, 20, 20], filas: [['N°', 'Apellidos y nombres', 'Documento', 'Área'], ...(lista.length ? lista.map((x, i) => [String(i + 1), nombreDe(x.padron_id), doc(porId.get(x.padron_id)), porId.get(x.padron_id)?.area ?? '']) : [['', '', '', '']])] },
        lugarFecha(aptos ? c.publicacion_aptos : c.publicacion_inscritos),
        { t: 'firmas', personas: juntaFirmas() },
      ]
      break
    }
    case 'tachas':
    case 'impugnacion': {
      const tacha = clave === 'tachas'
      d = base(tacha ? 'Resolución de tachas' : 'Resolución de impugnación')
      const lista = e.reclamos.filter((r) => r.tipo === (tacha ? 'tacha' : 'impugnacion'))
      b = [{ t: 'titulo', texto: `${tacha ? 'RESOLUCIÓN DE TACHAS' : 'RESOLUCIÓN DE IMPUGNACIÓN AL ACTA DEL PROCESO ELECTORAL'}\n${razon} - PERIODO ${periodo}` }]
      for (const [i, r] of lista.entries()) {
        const cand = r.candidato_id ? e.candidatos.find((x) => x.id === r.candidato_id) : null
        if (i) b.push({ t: 'espacio' })
        b.push({ t: 'subtitulo', texto: `${tacha ? 'Tacha' : 'Impugnación'} N° ${i + 1} - presentada el ${fechaLarga(r.presentado_el)}` })
        b.push({
          t: 'tabla', anchos: [35, 65], filas: [
            [N('Apellidos y nombres'), r.presentado_por],
            [N('Puesto'), r.puesto ?? ''],
            [N('Órgano / Unidad orgánica'), r.unidad ?? ''],
            ...(tacha ? [[N('Candidatura tachada'), cand ? nombreDe(cand.padron_id) : ''] as Texto[]] : []),
            [N('Motivo'), r.motivo],
            ...(!tacha ? [[N('Sustento'), r.sustento ?? ''] as Texto[]] : []),
            [N('Documentos anexados'), r.documentos ?? ''],
          ],
        })
        b.push({ t: 'parrafo', texto: [{ texto: 'Decisión de la Junta Electoral: ', negrita: true }, { texto: r.decision ? `${tacha ? 'Tacha' : 'Impugnación'} ${r.decision === 'aceptada' ? 'FUNDADA' : 'INFUNDADA'}${r.resuelto_el ? `, el ${fechaLarga(r.resuelto_el)}` : ''}.` : 'Pendiente.' }] })
        b.push({ t: 'parrafo', texto: [{ texto: 'Argumentos: ', negrita: true }, { texto: r.argumentos ?? '' }] })
      }
      if (!lista.length) b.push({ t: 'parrafo', texto: 'No se presentaron reclamos.' })
      b.push(lugarFecha(null), { t: 'firmas', personas: juntaFirmas() })
      break
    }
    case 'boleta': {
      d = base('Boleta electoral')
      b = [
        { t: 'titulo', texto: `CÉDULA DE VOTACIÓN\nELECCIÓN ${comite ? 'DE LOS REPRESENTANTES DE LOS TRABAJADORES ANTE EL COMITÉ' : 'DEL SUPERVISOR'} DE SEGURIDAD Y SALUD EN EL TRABAJO - PERIODO ${periodo}` },
        { t: 'parrafo', texto: `Fecha: ${fecha(c.eleccion)}`, alinear: 'izquierda' },
        { t: 'parrafo', texto: N(`Marque con una X, como máximo, ${enLetras(p.max_marcas)} candidato(s).`), alinear: 'centro' },
        { t: 'tabla', cabecera: true, anchos: [8, 72, 20], filas: [['N°', 'Candidato', 'Marque X'], ...candidatosAptos.map((x, i) => [String(i + 1), nombreDe(x.padron_id), '']), [String(candidatosAptos.length + 1), N('VOTO NULO (no elijo a ningún candidato)'), '']] },
        { t: 'parrafo', texto: `El voto es nulo si se marca la opción «voto nulo», si se marcan más de ${p.max_marcas} candidato(s), si la cédula tiene enmendaduras o escritos, o si no se puede saber la voluntad del votante.`, pequeno: true },
      ]
      break
    }
    case 'inicio': {
      d = base('Acta de inicio')
      const n = e.padron.filter((x) => !x.excluido).length
      b = [
        { t: 'titulo', texto: `ACTA DE INICIO DEL PROCESO DE VOTACIÓN\n${razon} - PERIODO ${periodo}` },
        { t: 'parrafo', texto: `En ${ciudad}, siendo las ${c.hora_inicio ?? '____'} horas del ${fecha(c.eleccion)}, en ${p.modalidad === 'en_linea' ? 'la aplicación de la empresa (votación virtual)' : p.lugar ?? '____________'}, se reunieron los miembros de la Junta Electoral para dar inicio al proceso de votación para elegir ${comite ? 'a los representantes de los trabajadores ante el Comité' : 'al Supervisor'} de Seguridad y Salud en el Trabajo de ${razon}, periodo ${periodo}.` },
        { t: 'parrafo', texto: `Miembros de la Junta Electoral presentes:\n${juntaTexto()}` },
        { t: 'parrafo', texto: p.modalidad === 'en_linea' ? `Se verificó que el padrón electoral cuenta con ${n} trabajadores habilitados y que el sistema de votación registra cero (0) votos al inicio. Cada trabajador vota una sola vez y el voto es secreto.` : `Se verificó que el número de cédulas de votación (${n}) es igual al número de trabajadores del padrón electoral, y que el ánfora se encuentra vacía.` },
        { t: 'parrafo', texto: 'Sin otro particular, se da inicio al proceso de votación, firmando los presentes en señal de conformidad.' },
        { t: 'firmas', personas: juntaFirmas() },
      ]
      break
    }
    case 'conclusion': {
      d = base('Acta de conclusión de la votación')
      const total = e.padron.filter((x) => !x.excluido).length
      const votaron = e.padron.filter((x) => !x.excluido && x.voto).length
      const pct = (n: number) => (total ? `${((100 * n) / total).toFixed(1)} %` : '0 %')
      const hora = p.votacion_cerrada_en ? new Date(p.votacion_cerrada_en).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Lima' }) : c.hora_fin ?? '____'
      b = [
        { t: 'titulo', texto: `ACTA DE CONCLUSIÓN DEL PROCESO DE VOTACIÓN\n${razon} - PERIODO ${periodo}` },
        { t: 'parrafo', texto: `En ${ciudad}, siendo las ${hora} horas del ${fecha(c.eleccion)}, la Junta Electoral da por concluido el proceso de votación, con los siguientes resultados de participación:` },
        { t: 'tabla', cabecera: true, anchos: [60, 20, 20], filas: [['Concepto', 'Cantidad', '%'], ['Trabajadores que votaron', String(votaron), pct(votaron)], ['Trabajadores que no votaron (ausentes, vacaciones, descanso u otros)', String(total - votaron), pct(total - votaron)], [N('Total del padrón electoral'), N(String(total)), N('100 %')]] },
        ...(p.modalidad === 'presencial' ? [{ t: 'tabla' as const, cabecera: true, anchos: [70, 30], filas: [['Cédulas', 'Cantidad'], ['Cédulas utilizadas', String(votaron)], ['Cédulas no utilizadas', String(total - votaron)], [N('Total de cédulas'), N(String(total))]] }] : []),
        { t: 'parrafo', texto: 'Firman los presentes en señal de conformidad.' },
        { t: 'firmas', personas: juntaFirmas() },
      ]
      break
    }
    case 'eleccion': {
      d = base('Acta de elección')
      const r = e.proceso.resultados
      const filasVotos = r ? r.candidatos.map((x, i) => [String(i + 1), x.nombre, String(x.votos)]) : candidatosAptos.map((x, i) => [String(i + 1), nombreDe(x.padron_id), ''])
      const tabla = (lista: { nombre: string; documento: string; tipo_documento: string; puesto: string | null; area: string | null }[], cargo: string): Bloque => ({
        t: 'tabla', cabecera: true, anchos: [6, 34, 18, 18, 24], filas: [['N°', 'Nombre', 'Documento', 'Cargo', 'Área'], ...(lista.length ? lista.map((x, i) => [String(i + 1), x.nombre, `${TIPO_DOC[x.tipo_documento] ?? ''} ${x.documento}`, `${cargo}${x.puesto ? ` (${x.puesto})` : ''}`, x.area ?? '']) : [['', '', '', '', '']])],
      })
      b = [
        { t: 'titulo', texto: `ACTA DEL PROCESO DE ELECCIÓN ${comite ? 'DE LOS REPRESENTANTES DE LOS TRABAJADORES ANTE EL COMITÉ' : 'DEL SUPERVISOR'} DE SEGURIDAD Y SALUD EN EL TRABAJO\n${razon} - PERIODO ${periodo}` },
        { t: 'parrafo', texto: `En ${ciudad}, el ${fecha(c.eleccion)}, la Junta Electoral realizó el conteo de votos, con los siguientes resultados:` },
        { t: 'tabla', cabecera: true, anchos: [8, 67, 25], filas: [['N°', 'Candidato', 'Votos'], ...filasVotos, ['', N('Votos nulos'), r ? String(r.nulos) : ''], ['', N('Total de marcaciones a candidatos'), r ? String(r.marcaciones) : ''], ['', N('Total de votantes'), r ? String(r.votantes) : '']] },
        ...(r?.desempate?.length ? [{ t: 'parrafo' as const, texto: 'Hubo empate en el último lugar a elegir; se resolvió por sorteo, como indica la norma.', pequeno: true }] : []),
        { t: 'subtitulo', texto: comite ? 'Representantes titulares elegidos' : 'Supervisor elegido' },
        tabla(r?.titulares ?? [], 'Titular'),
        ...(p.suplentes ? [{ t: 'subtitulo' as const, texto: 'Suplentes elegidos' }, tabla(r?.suplentes ?? [], 'Suplente')] : []),
        { t: 'parrafo', texto: `Las impugnaciones al presente acta se presentan por escrito ante la Junta Electoral hasta el ${fecha(c.impugnacion_hasta)}.` },
        { t: 'firmas', personas: juntaFirmas() },
      ]
      break
    }
    default: {
      // Acta de instalación (comité) o de inicio de funciones (supervisor).
      d = base(comite ? 'Acta de instalación' : 'Acta de inicio de funciones del Supervisor')
      const ins = p.instalacion
      const r = p.resultados
      const filasMiembros = (lista: { nombre: string; documento: string; puesto: string }[]) =>
        lista.length ? lista.map((x, i) => [String(i + 1), x.nombre, x.documento, x.puesto]) : [['', '', '', '']]
      const elegidos = (lista: { nombre: string; documento: string; tipo_documento: string; puesto: string | null }[] | undefined) =>
        (lista ?? []).map((x) => ({ nombre: x.nombre, documento: `${TIPO_DOC[x.tipo_documento] ?? ''} ${x.documento}`, puesto: x.puesto ?? '' }))
      const tabla = (filas: Texto[][]): Bloque => ({ t: 'tabla', cabecera: true, anchos: [6, 44, 20, 30], filas: [['N°', 'Apellidos y nombres', 'Documento', 'Puesto'], ...filas] })
      b = [
        { t: 'titulo', texto: comite ? `ACTA DE INSTALACIÓN DEL COMITÉ DE SEGURIDAD Y SALUD EN EL TRABAJO\n${razon} - PERIODO ${periodo}${ins?.acta_numero ? `\nActa N° ${ins.acta_numero}` : ''}` : `ACTA DE INICIO DE FUNCIONES DEL SUPERVISOR DE SEGURIDAD Y SALUD EN EL TRABAJO\n${razon} - PERIODO ${periodo}` },
        { t: 'parrafo', texto: `En ${ciudad}, siendo las ${ins?.hora_inicio || '____'} horas del ${fecha(ins?.fecha)}, ${ins?.modalidad ? `en modalidad ${ins.modalidad}, ` : ''}se reunieron ${comite ? 'los miembros del Comité de Seguridad y Salud en el Trabajo' : 'el representante del empleador y el Supervisor de Seguridad y Salud en el Trabajo elegido'}, en cumplimiento de la Ley N° 29783, su Reglamento y la Resolución Ministerial N° 245-2021-TR.` },
      ]
      if (comite) {
        b.push(
          { t: 'subtitulo', texto: 'Representantes titulares del empleador' }, tabla(filasMiembros(ins?.empleador_titulares ?? [])),
          { t: 'subtitulo', texto: 'Representantes suplentes del empleador' }, tabla(filasMiembros(ins?.empleador_suplentes ?? [])),
          { t: 'subtitulo', texto: 'Representantes titulares de los trabajadores' }, tabla(filasMiembros(elegidos(r?.titulares))),
          { t: 'subtitulo', texto: 'Representantes suplentes de los trabajadores' }, tabla(filasMiembros(elegidos(r?.suplentes))),
          ...(p.hay_sindicato ? [{ t: 'parrafo' as const, texto: `Observador de la organización sindical: ${ins?.observador || linea(30)}` }] : []),
          { t: 'subtitulo', texto: 'Agenda' },
          { t: 'lista', items: ['Instalación del Comité de Seguridad y Salud en el Trabajo.', 'Elección del presidente y del secretario del Comité.', 'Fecha de la próxima reunión ordinaria.'] },
          { t: 'subtitulo', texto: 'Acuerdos' },
          { t: 'lista', items: [
            `Se declara instalado el Comité de Seguridad y Salud en el Trabajo de ${razon} para el periodo ${periodo}.`,
            `Se elige como presidente a ${ins?.presidente || linea(30)} y como secretario a ${ins?.secretario || linea(30)}.`,
            `La próxima reunión ordinaria será el ${ins?.proxima_reunion ? fechaLarga(ins.proxima_reunion, true) : linea(20)}.`,
          ] },
          { t: 'parrafo', texto: `Siendo las ${ins?.hora_fin || '____'} horas, se da por concluida la reunión, firmando los presentes en señal de conformidad.` },
          { t: 'firmas', personas: [
            ...(ins?.empleador_titulares ?? []).map((x) => ({ nombre: x.nombre, cargo: 'Representante del empleador' })),
            ...(r?.titulares ?? []).map((x) => ({ nombre: x.nombre, cargo: 'Representante de los trabajadores' })),
          ] },
        )
      } else {
        const sup = r?.titulares?.[0]
        b.push(
          { t: 'parrafo', texto: `${sup ? sup.nombre : linea(30)}, identificado con ${sup ? `${TIPO_DOC[sup.tipo_documento] ?? ''} ${sup.documento}` : linea(14)}, elegido por los trabajadores el ${fecha(c.eleccion)}, inicia sus funciones como Supervisor de Seguridad y Salud en el Trabajo por el periodo ${periodo}.` },
          { t: 'firmas', personas: [{ nombre: ins?.titular_empresa?.nombre ?? '', cargo: 'Representante del empleador' }, { nombre: sup?.nombre ?? '', cargo: 'Supervisor de SST' }] },
        )
      }
    }
  }
  d.bloques = b
  if (!comite) d.nombre = d.nombre.replace('Comité', 'Supervisor')
  return d
}
