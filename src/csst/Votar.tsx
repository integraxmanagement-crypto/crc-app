import { Check, Vote } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Aviso } from '../empresas/campos'
import './csst.css'
import { type CandidatoVoto, type MiVotacion, miVotacion, fechaLarga, pedirEnlace, urlFoto, votar } from './datos'

/** Cédula: la misma para la cuenta y para el enlace. Marcas hasta `max` candidatos, o «voto nulo». */
function Cedula({ titulo, max, candidatos, fotos, onVotar, ocupado }: {
  titulo: string; max: number; candidatos: CandidatoVoto[]; fotos: Record<string, string | null>; onVotar: (opciones: string[]) => void; ocupado: boolean
}) {
  const [marcas, setMarcas] = useState<string[]>([])
  const [nulo, setNulo] = useState(false)
  const [confirmar, setConfirmar] = useState(false)
  const cambiar = (id: string, si: boolean) => {
    setNulo(false)
    setConfirmar(false)
    setMarcas((m) => (si ? (m.length < max ? [...m, id] : m) : m.filter((x) => x !== id)))
  }
  const listo = nulo || marcas.length > 0
  return (
    <div className="csst-cedula">
      <h2>{titulo}</h2>
      <p>Marca como máximo <b>{max}</b> candidato{max > 1 ? 's' : ''}. Tu voto es secreto: nadie puede ver por quién votaste.</p>
      <ul>
        {candidatos.map((c) => {
          const si = marcas.includes(c.id)
          return (
            <li key={c.id}>
              <label className={`csst-opcion${si ? ' marcada' : ''}`}>
                <input type="checkbox" checked={si} disabled={!si && marcas.length >= max} onChange={(e) => cambiar(c.id, e.target.checked)} />
                <span className="csst-foto">{c.foto && fotos[c.id] ? <img src={fotos[c.id]!} alt="" /> : <Vote size={20} aria-hidden="true" />}</span>
                <span>
                  <b>{c.nombre}</b>
                  {(c.puesto || c.area) && <small>{[c.puesto, c.area].filter(Boolean).join(' · ')}</small>}
                </span>
                {si && <Check size={20} aria-hidden="true" className="csst-visto" />}
              </label>
            </li>
          )
        })}
        <li>
          <label className={`csst-opcion csst-nulo${nulo ? ' marcada' : ''}`}>
            <input type="checkbox" checked={nulo} onChange={(e) => (setNulo(e.target.checked), setMarcas([]), setConfirmar(false))} />
            <span><b>Voto nulo</b><small>No elijo a ningún candidato</small></span>
          </label>
        </li>
      </ul>
      {!confirmar ? (
        <button className="btn" type="button" disabled={!listo || ocupado} onClick={() => setConfirmar(true)}>Votar</button>
      ) : (
        <div className="csst-confirmar">
          <p>
            {nulo ? 'Vas a votar nulo.' : `Vas a votar por: ${marcas.map((m) => candidatos.find((c) => c.id === m)?.nombre).join(', ')}.`} Después ya no se puede cambiar.
          </p>
          <div className="acciones">
            <button className="btn" type="button" disabled={ocupado} onClick={() => onVotar(nulo ? [] : marcas)}>Confirmar mi voto</button>
            <button className="btn-link" type="button" onClick={() => setConfirmar(false)}>Revisar</button>
          </div>
        </div>
      )}
    </div>
  )
}

/** En el inicio: si hay una elección abierta en la que estoy en el padrón, la cédula (o «ya votaste»). */
export function TarjetaVotacion({ online }: { online: boolean }) {
  const [lista, setLista] = useState<MiVotacion[] | null>(null)
  const [fotos, setFotos] = useState<Record<string, string | null>>({})
  const [error, setError] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [hecho, setHecho] = useState(false)
  useEffect(() => {
    if (!online) return
    miVotacion().then(async (l) => {
      setLista(l)
      const f: Record<string, string | null> = {}
      for (const v of l) for (const c of v.candidatos) if (c.foto) f[c.id] = await urlFoto(c.foto)
      setFotos(f)
    }, () => setLista([]))
  }, [online])
  const v = lista?.[0]
  if (!v) return null
  const titulo = v.organo === 'comite' ? `Elección del Comité de SST ${v.anio_inicio} - ${v.anio_inicio + v.anios}` : `Elección del Supervisor de SST ${v.anio_inicio} - ${v.anio_inicio + v.anios}`
  if (v.ya_vote || hecho)
    return (
      <section className="tarjeta csst-tarjeta">
        <h2><Vote size={20} aria-hidden="true" /> {titulo}</h2>
        <p className="aviso-ok">Tu voto quedó registrado. ¡Gracias por participar!</p>
      </section>
    )
  return (
    <section className="tarjeta csst-tarjeta">
      <Cedula titulo={titulo} max={v.max_marcas} candidatos={v.candidatos} fotos={fotos} ocupado={ocupado} onVotar={async (o) => {
        setOcupado(true)
        setError(null)
        try {
          await votar(v.proceso_id, o)
          setHecho(true)
        } catch (e) {
          setError((e as Error).message)
        } finally {
          setOcupado(false)
        }
      }} />
      <Aviso>{error}</Aviso>
    </section>
  )
}

type Abierta = { estado: 'abierto'; empresa: string; organo: string; anio_inicio: number; anios: number; max_marcas: number; candidatos: CandidatoVoto[]; logo: string | null }

/** Voto por enlace (#/votar/<código>): sin cuenta, con el número de documento. Un voto por documento del padrón. */
export function VotoEnlace({ token }: { token: string }) {
  const [info, setInfo] = useState<Abierta | { estado: string } | null>(null)
  const [doc, setDoc] = useState('')
  const [nombre, setNombre] = useState<string | null>(null)
  const [mensaje, setMensaje] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [listo, setListo] = useState(false)
  useEffect(() => {
    pedirEnlace({ token }).then((d) => setInfo(d as Abierta), (e) => setError((e as Error).message))
  }, [token])
  const TEXTOS: Record<string, string> = {
    no_esta: 'Ese número de documento no está en el padrón electoral. Revisa que esté bien escrito o consulta a la Junta Electoral.',
    excluido: 'La alta dirección y el personal de confianza no votan en esta elección (RM 245-2021-TR).',
    ya_voto: 'Con ese número de documento ya se votó. Cada trabajador vota una sola vez.',
    cerrado: 'La votación no está abierta.',
  }
  async function revisar() {
    setOcupado(true)
    setError(null)
    setMensaje(null)
    try {
      const r = await pedirEnlace({ token, documento: doc })
      if (r.estado === 'puede') setNombre(String(r.nombre ?? ''))
      else if (r.estado === 'espera') setMensaje(`Hubo muchos intentos con documentos que no están en el padrón. Espera ${r.minutos} minuto(s) e intenta de nuevo.`)
      else setMensaje(TEXTOS[String(r.estado)] ?? 'No se pudo revisar.')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setOcupado(false)
    }
  }
  async function emitir(o: string[]) {
    setOcupado(true)
    setError(null)
    try {
      const r = await pedirEnlace({ token, documento: doc, opciones: o, votar: true })
      if (r.estado === 'votado') setListo(true)
      else setMensaje(TEXTOS[String(r.estado)] ?? 'No se pudo registrar el voto.')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setOcupado(false)
    }
  }
  const fotos = info && 'candidatos' in info ? Object.fromEntries(info.candidatos.map((c) => [c.id, c.foto])) : {}
  return (
    <div className="csst csst-publico">
      {!info ? (
        error ? <Aviso>{error}</Aviso> : <p className="nota">Cargando…</p>
      ) : info.estado === 'no_abierta' ? (
        (() => {
          const n = info as unknown as { empresa: string | null; organo: string; fecha?: string; hora_inicio?: string; hora_fin?: string }
          return (
            <div className="csst-publico-cab">
              {n.empresa && <h1>{n.empresa}</h1>}
              <h2>{n.organo === 'comite' ? 'Elección del Comité de SST' : 'Elección del Supervisor de SST'}</h2>
              <p className="alert">La votación todavía no está abierta.</p>
              {n.fecha ? (
                <p>
                  Se podrá votar el <b>{fechaLarga(n.fecha)}</b>
                  {n.hora_inicio && n.hora_fin ? <>, desde las <b>{n.hora_inicio}</b> hasta las <b>{n.hora_fin}</b> (hora de Perú)</> : ''}.
                </p>
              ) : <p>La Junta Electoral aún no comunicó la fecha de la votación.</p>}
              <p className="nota">Vuelve a entrar a este mismo enlace en ese horario. Necesitarás tu número de documento.</p>
            </div>
          )
        })()
      ) : info.estado !== 'abierto' ? (
        <p className="nota">{TEXTOS[info.estado] ?? 'La votación no está abierta.'}</p>
      ) : (() => {
        const a = info as Abierta
        const titulo = `${a.organo === 'comite' ? 'Elección del Comité de SST' : 'Elección del Supervisor de SST'} ${a.anio_inicio} - ${a.anio_inicio + a.anios}`
        return (
          <>
            <header className="csst-publico-cab">
              {a.logo && <img src={a.logo} alt="" />}
              <div>
                <b>{a.empresa}</b>
                <span>{titulo}</span>
              </div>
            </header>
            {listo ? (
              <p className="aviso-ok">Tu voto quedó registrado. ¡Gracias por participar! Ya puedes cerrar esta página.</p>
            ) : !nombre ? (
              <form className="form" onSubmit={(e) => (e.preventDefault(), void revisar())}>
                <label className="field">
                  <span>Tu número de documento (DNI, carné de extranjería o pasaporte)</span>
                  <input inputMode="text" autoComplete="off" value={doc} maxLength={15} onChange={(e) => (setDoc(e.target.value), setMensaje(null))} />
                </label>
                <button className="btn" type="submit" disabled={ocupado || doc.trim().length < 6}>Continuar</button>
                {mensaje && <p className="alert">{mensaje}</p>}
              </form>
            ) : (
              <>
                <p>Hola, <b>{nombre}</b>. <button className="btn-link" type="button" onClick={() => (setNombre(null), setDoc(''))}>No soy yo</button></p>
                <Cedula titulo="Cédula de votación" max={a.max_marcas} candidatos={a.candidatos} fotos={fotos} ocupado={ocupado} onVotar={(o) => void emitir(o)} />
                {mensaje && <p className="alert">{mensaje}</p>}
              </>
            )}
            <Aviso>{error}</Aviso>
          </>
        )
      })()}
    </div>
  )
}
