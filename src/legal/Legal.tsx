import { ArrowLeft, ShieldCheck } from 'lucide-react'
import { type FormEvent, useState } from 'react'
import { type Perfil, aceptarTerminos, salir } from '../sesion'
import licencias from './licencias.json'
import { Cookies, type Documento, ES_BORRADOR, Privacidad, TITULOS, Terminos, VERSION_TERMINOS } from './textos'

const DOCUMENTOS: Documento[] = ['terminos', 'privacidad', 'cookies', 'licencias']
export const esDocumentoLegal = (x: string | undefined): x is Documento => DOCUMENTOS.includes(x as Documento)

function Borrador() {
  if (!ES_BORRADOR) return null
  return (
    <p className="legal-borrador" role="note">
      <b>Borrador.</b> Este texto está pendiente de la revisión de un abogado. Lo que aparece entre corchetes son datos por completar.
    </p>
  )
}

function Licencias() {
  return (
    <>
      <p>
        Zenda.ia usa {licencias.length} librerías de software libre. Cada una pertenece a sus autores y se usa bajo su licencia, que permite incluirla en un producto
        como este a condición de reconocer a sus autores y entregar el texto de la licencia.
      </p>
      <p>
        <a href="/licencias-de-terceros.txt" target="_blank" rel="noopener">
          Ver los textos completos de las licencias
        </a>
      </p>
      <div className="tabla-scroll">
        <table className="tabla">
          <thead>
            <tr>
              <th>Librería</th>
              <th>Versión</th>
              <th>Licencia</th>
            </tr>
          </thead>
          <tbody>
            {licencias.map((l) => (
              <tr key={`${l.nombre}@${l.version}`}>
                <td>{l.nombre}</td>
                <td>{l.version}</td>
                <td>{l.licencia}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="nota">El mapa de sismos usa imágenes de Esri y datos de OpenStreetMap, con el reconocimiento que aparece en el propio mapa.</p>
    </>
  )
}

function Texto({ documento }: { documento: Documento }) {
  if (documento === 'privacidad') return <Privacidad />
  if (documento === 'terminos') return <Terminos />
  if (documento === 'cookies') return <Cookies />
  return <Licencias />
}

/** Enlaces a los textos legales. Van al pie de la app, también antes de ingresar. */
export function PieLegal() {
  return (
    <nav className="pie-legal" aria-label="Información legal">
      {DOCUMENTOS.map((d) => (
        <a key={d} href={`#/legal/${d}`}>
          {d === 'cookies' ? 'Cookies' : d === 'licencias' ? 'Licencias' : TITULOS[d]}
        </a>
      ))}
    </nav>
  )
}

/** Un texto legal a pantalla completa. Se puede leer sin haber ingresado. */
export function PaginaLegal({ documento }: { documento: Documento }) {
  return (
    <article className="legal">
      <button className="btn-link" type="button" onClick={() => (window.history.length > 1 ? window.history.back() : (window.location.hash = '/'))}>
        <ArrowLeft size={16} aria-hidden="true" /> Volver
      </button>
      <h2>{TITULOS[documento]}</h2>
      {documento !== 'licencias' && <Borrador />}
      <Texto documento={documento} />
      <PieLegal />
    </article>
  )
}

/**
 * Pantalla de aceptación (decisión del dueño, 16/11/2026): aparece una vez después de ingresar, y otra vez solo si los textos
 * cambian de versión. La casilla empieza SIN marcar y no se puede seguir sin marcarla. El servidor anota quién aceptó,
 * qué versión y cuándo.
 */
export function Aceptacion({ perfil, onListo }: { perfil: Perfil; onListo: () => void }) {
  const [acepto, setAcepto] = useState(false)
  const [abierto, setAbierto] = useState<Documento | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  // Si la app instalada es más vieja que los textos vigentes, no se puede aceptar algo que no se está mostrando.
  const desfasada = perfil.terminosVersion !== null && perfil.terminosVersion !== VERSION_TERMINOS

  async function enviar(e: FormEvent) {
    e.preventDefault()
    if (!acepto) return
    setEnviando(true)
    setError(null)
    const fallo = await aceptarTerminos(VERSION_TERMINOS)
    setEnviando(false)
    if (fallo) setError(fallo)
    else onListo()
  }

  return (
    <form className="aceptacion" onSubmit={enviar}>
      <h2>
        <ShieldCheck size={22} aria-hidden="true" /> Antes de continuar
      </h2>
      <p>
        Hola, {perfil.apellidosNombres}. Para usar Zenda.ia necesitas leer y aceptar los términos y condiciones y la política de privacidad. Solo te lo pediremos de nuevo si cambian.
      </p>
      <Borrador />
      {(['terminos', 'privacidad'] as const).map((d) => (
        <details key={d} className="legal-desplegable" open={abierto === d} onToggle={(e) => setAbierto((e.currentTarget as HTMLDetailsElement).open ? d : abierto === d ? null : abierto)}>
          <summary>{TITULOS[d]}</summary>
          <div className="legal legal-caja" tabIndex={0}>
            <Texto documento={d} />
          </div>
        </details>
      ))}
      {desfasada ? (
        <p className="alert" role="alert">
          Los términos cambiaron y esta copia de la app aún muestra la versión anterior. Cierra la app, vuelve a abrirla con señal y aparecerá la versión nueva.
        </p>
      ) : (
        <label className="aceptacion-casilla">
          <input type="checkbox" checked={acepto} onChange={(e) => setAcepto(e.target.checked)} />
          <span>
            Leí y acepto los <b>términos y condiciones</b> y la <b>política de privacidad</b> de Zenda.ia.
          </span>
        </label>
      )}
      <p className="alert" role="alert" aria-live="polite" hidden={!error}>
        {error}
      </p>
      <button className="btn" type="submit" disabled={!acepto || enviando || desfasada}>
        {enviando ? 'Guardando…' : 'Aceptar y continuar'}
      </button>
      <button className="btn-link" type="button" onClick={() => void salir()}>
        No acepto: cerrar sesión
      </button>
      <p className="nota">Quedará registrado que aceptaste la versión {VERSION_TERMINOS}, con la fecha y la hora.</p>
    </form>
  )
}

const CLAVE_AVISO = 'crc-aviso-almacenamiento'

/** Aviso informativo (decisión del dueño): la app solo guarda lo necesario; no hay nada opcional que aceptar o rechazar. */
export function AvisoCookies() {
  const [visto, setVisto] = useState(() => {
    try {
      return localStorage.getItem(CLAVE_AVISO) !== null
    } catch {
      return false
    }
  })
  if (visto) return null
  const entendido = () => {
    try {
      localStorage.setItem(CLAVE_AVISO, new Date().toISOString().slice(0, 10))
    } catch {
      // Sin almacenamiento disponible: el aviso volverá a salir la próxima vez.
    }
    setVisto(true)
  }
  return (
    <>
      {/* Deja sitio al final de la página para que el aviso, que va fijo abajo, no tape botones. */}
      <div className="aviso-cookies-espacio" aria-hidden="true" />
      <aside className="aviso-cookies" role="region" aria-label="Aviso de cookies y almacenamiento">
        <p>
          Zenda.ia no usa cookies de publicidad ni de seguimiento. Solo guarda en tu navegador lo necesario para funcionar (tu sesión, tus preferencias y las inspecciones sin señal).{' '}
          <a href="#/legal/cookies">Ver el detalle</a>
        </p>
        <button className="btn" type="button" onClick={entendido}>
          Entendido
        </button>
      </aside>
    </>
  )
}
