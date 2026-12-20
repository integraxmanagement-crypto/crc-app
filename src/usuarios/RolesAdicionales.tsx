import { Esqueleto } from '../Esqueleto'
import { useEffect, useState } from 'react'
import { Aviso, Campo } from '../empresas/campos'
import {
  type EtiquetaPersona, type RolPropio, codigoRolPropio, crearRolPropio, darEtiqueta, ETIQUETAS, leerEtiquetas, leerRolesPropios, quitarEtiqueta,
} from './datos'

const ETIQUETAS_ELECCION = [
  { codigo: 'alta_direccion', titulo: 'Alta dirección (no vota ni postula al Comité de SST)' },
  { codigo: 'personal_confianza', titulo: 'Personal de confianza (no vota ni postula al Comité de SST)' },
]

/**
 * Roles adicionales (miembro de comité de SST, brigadista, monitor de seguridad y los propios de la empresa): son etiquetas
 * informativas y NO dan ningún permiso. Un rol nuevo queda guardado en la lista de la empresa para marcar a otras personas
 * (pedido del dueño, 02/12/2026). Se usa en Usuarios y, para los administradores, en la ficha de la empresa.
 */
export function RolesAdicionales({ vinculoId, nombre, empresaId, onVolver }: { vinculoId: string; nombre: string; empresaId: string; onVolver: () => void }) {
  const [puestas, setPuestas] = useState<EtiquetaPersona[] | null>(null)
  const [propios, setPropios] = useState<RolPropio[]>([])
  const [nuevo, setNuevo] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  useEffect(() => {
    void Promise.all([leerEtiquetas(vinculoId), leerRolesPropios(empresaId)]).then(
      ([e, r]) => (setPuestas(e), setPropios(r)),
      (e) => setError((e as Error).message),
    )
  }, [vinculoId, empresaId])
  async function hacer(accion: () => Promise<unknown>) {
    setError(null)
    setOcupado(true)
    try {
      await accion()
      setPuestas(await leerEtiquetas(vinculoId))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setOcupado(false)
    }
  }
  const cambiar = (codigo: string, poner: boolean) => hacer(() => (poner ? darEtiqueta(vinculoId, codigo, null) : quitarEtiqueta(vinculoId, codigo)))
  // Rol nuevo: se guarda en la lista de la empresa (si ya existía con ese nombre, se usa ese) y se le marca a esta persona.
  const agregar = () =>
    hacer(async () => {
      const id = await crearRolPropio(empresaId, nuevo)
      await darEtiqueta(vinculoId, codigoRolPropio(id), null)
      setPropios(await leerRolesPropios(empresaId))
      setNuevo('')
    })
  const hay = (codigo: string) => Boolean(puestas?.some((x) => x.etiqueta === codigo))
  // Alta dirección y personal de confianza (17/12/2026): no votan ni postulan en la elección del Comité de SST (RM 245-2021-TR).
  const opciones = [...ETIQUETAS.map((e) => ({ codigo: e.codigo as string, titulo: e.titulo as string })), ...ETIQUETAS_ELECCION,
    ...propios.map((r) => ({ codigo: codigoRolPropio(r.id), titulo: r.nombre }))]
  return (
    <fieldset className="form sedes-cuenta">
      <legend>Roles adicionales de {nombre}</legend>
      <p className="nota">Son solo etiquetas para reconocer a la persona. <b>No le dan ningún permiso nuevo.</b></p>
      {!puestas ? <Esqueleto forma="lista" /> : opciones.map((e) => (
        <label key={e.codigo} className="check">
          <input type="checkbox" checked={hay(e.codigo)} disabled={ocupado} onChange={(ev) => void cambiar(e.codigo, ev.target.checked)} />
          <span>{e.titulo}</span>
        </label>
      ))}
      <div className="fila2">
        <Campo etiqueta="Rol nuevo (queda guardado para marcar a otras personas)" value={nuevo} maxLength={60} onChange={(ev) => setNuevo(ev.target.value)} placeholder="Ej.: Primeros auxilios" />
        <button className="btn-sec" type="button" disabled={ocupado || nuevo.trim().length < 3} onClick={() => void agregar()}>Agregar</button>
      </div>
      <Aviso>{error}</Aviso>
      <div className="acciones"><button className="btn-link" type="button" onClick={onVolver}>Volver</button></div>
    </fieldset>
  )
}
