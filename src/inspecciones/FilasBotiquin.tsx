import { Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { mensaje } from '../empresas/datos'
import { BQ, type Fila, NO_APLICA, type Respuesta, estadoVence, problemasBotiquin, venceValido } from '../formatos/motor'
import { supabase } from '../supabase'
import './botiquines.css'

/**
 * Medicamentos e insumos de un botiquín en la inspección (pedido del dueño, 03/12/2026). Cada fila viene de la lista del botiquín
 * (cantidad necesaria y vencimiento); se anota la cantidad existente y el vencimiento que se encuentra (si se repuso, el nuevo).
 * Faltante, vencido, por vencer (2 meses) o X piden plan de acción (acción, responsable y plazo). Se pueden agregar medicamentos
 * (quedan en la lista al enviar la inspección) y quitar los de la lista (con señal y doble confirmación).
 */
type Persona = { persona_id: string; apellidos_nombres: string }
type Props = { filas: Fila[]; fecha: string; personas: Persona[]; onCambio: (filas: Fila[]) => void }

const valor = (f: Fila, k: string) => f[k]?.valor ?? null

export function FilasBotiquin({ filas, fecha, personas, onCambio }: Props) {
  const [error, setError] = useState<string | null>(null)
  const [quitando, setQuitando] = useState<number | null>(null)

  const poner = (i: number, k: string, r: Respuesta) => onCambio(filas.map((f, j) => (j === i ? { ...f, [k]: r } : f)))
  const numero = (t: string) => (t.trim() === '' ? null : Number(t.replace(',', '.')))
  const accion = (i: number, c: Partial<NonNullable<Respuesta['accion']>>) => {
    const r = filas[i][BQ.estado] ?? { valor: 'si' }
    poner(i, BQ.estado, { ...r, accion: { texto: r.accion?.texto ?? '', responsable: r.accion?.responsable ?? null, plazo: r.accion?.plazo ?? null, ...c } })
  }

  async function quitar(i: number) {
    setError(null)
    const f = filas[i]
    const nombre = String(valor(f, BQ.nombre) ?? '').trim() || 'este medicamento'
    const id = valor(f, BQ.id)
    if (!id) {
      if (window.confirm(`¿Quitar «${nombre}» de esta inspección?`)) onCambio(filas.filter((_, j) => j !== i))
      return
    }
    // De la lista del botiquín: doble confirmación y con señal (queda quitado para las próximas inspecciones).
    if (!window.confirm(`¿Quitar «${nombre}» del botiquín? Ya no aparecerá en las próximas inspecciones.`)) return
    if (!window.confirm(`Confirma otra vez: «${nombre}» se quitará de la lista de este botiquín.`)) return
    if (!navigator.onLine || !supabase) return setError('Para quitar un medicamento de la lista del botiquín necesitas señal.')
    setQuitando(i)
    const { error: e } = await supabase.rpc('bot_quitar_insumo', { p_id: id })
    setQuitando(null)
    if (e) return setError(mensaje(e))
    onCambio(filas.filter((_, j) => j !== i))
  }

  return (
    <div className="bq-filas">
      {error && <p className="alert" role="alert">{error}</p>}
      {!filas.length && <p className="nota">Este botiquín todavía no tiene medicamentos en su lista. Agrégalos aquí o desde el botiquín.</p>}
      {filas.map((f, i) => {
        const nuevo = !valor(f, BQ.id)
        const mal = problemasBotiquin(f, fecha)
        const est = estadoVence(valor(f, BQ.vence), fecha)
        const r = f[BQ.estado] ?? { valor: 'si' }
        const vence = String(valor(f, BQ.vence) ?? '')
        return (
          <div key={i} className={`prueba-fila bq-fila ${mal.length ? 'bq-mal' : ''}`}>
            <div className="seccion-cab">
              {nuevo ? (
                <input type="text" className="bq-nombre" placeholder="Medicamento o insumo nuevo" aria-label="Medicamento o insumo" maxLength={120}
                  value={String(valor(f, BQ.nombre) ?? '')} onChange={(e) => poner(i, BQ.nombre, { valor: e.target.value })} />
              ) : (
                <b>{i + 1}. {String(valor(f, BQ.nombre) ?? '')}</b>
              )}
              <button className="btn-link" type="button" disabled={quitando === i} onClick={() => void quitar(i)}>
                <Trash2 size={16} aria-hidden="true" /> {quitando === i ? 'Quitando…' : 'Quitar'}
              </button>
            </div>
            <div className="bq-campos">
              <label className="field">
                <span>Necesaria</span>
                <input type="number" inputMode="numeric" min={0} step={1} value={valor(f, BQ.necesaria) ?? ''}
                  onChange={(e) => poner(i, BQ.necesaria, { valor: numero(e.target.value) })} />
              </label>
              <label className="field">
                <span>Existente</span>
                <input type="number" inputMode="numeric" min={0} step={1} value={valor(f, BQ.existente) ?? ''}
                  onChange={(e) => poner(i, BQ.existente, { valor: numero(e.target.value) })} />
              </label>
              <label className="field">
                <span>Vencimiento</span>
                <input type="text" inputMode="numeric" placeholder="MM/AAAA o DD/MM/AAAA" value={vence} aria-invalid={!venceValido(vence)}
                  onChange={(e) => poner(i, BQ.vence, { valor: e.target.value })} />
                <span className="bq-vence-op">
                  <button className="btn-link" type="button" onClick={() => poner(i, BQ.vence, { valor: NO_APLICA })}>No aplica</button>
                  {!venceValido(vence) && <small className="bq-aviso">Escribe MM/AAAA, DD/MM/AAAA o «No aplica».</small>}
                  {est === 'vencido' && <small className="bq-chip bq-chip-mal">Vencido</small>}
                  {est === 'por_vencer' && <small className="bq-chip bq-chip-aviso">Por vencer</small>}
                </span>
              </label>
              <fieldset className="bq-conforme">
                <legend>Conforme</legend>
                <button type="button" className="btn-sec" aria-pressed={r.valor !== 'no'} onClick={() => poner(i, BQ.estado, { ...r, valor: 'si' })}>√</button>
                <button type="button" className="btn-sec" aria-pressed={r.valor === 'no'} onClick={() => poner(i, BQ.estado, { ...r, valor: 'no' })}>X</button>
              </fieldset>
            </div>
            <label className="field">
              <span>Observaciones</span>
              <input type="text" maxLength={300} value={r.obs ?? ''} onChange={(e) => poner(i, BQ.estado, { ...r, obs: e.target.value })} />
            </label>
            {mal.length > 0 && (
              <div className="bq-accion">
                <p className="bq-problemas">Plan de acción: {mal.join(' · ')}</p>
                <input type="text" placeholder="Acción correctiva" aria-label="Acción correctiva" maxLength={300} value={r.accion?.texto ?? ''}
                  onChange={(e) => accion(i, { texto: e.target.value })} />
                <select aria-label="Responsable" value={r.accion?.responsable ?? ''} onChange={(e) => accion(i, { responsable: e.target.value || null })}>
                  <option value="">Responsable…</option>
                  {personas.map((x) => <option key={x.persona_id} value={x.persona_id}>{x.apellidos_nombres}</option>)}
                </select>
                <input type="date" aria-label="Plazo" value={r.accion?.plazo ?? ''} onChange={(e) => accion(i, { plazo: e.target.value || null })} />
              </div>
            )}
          </div>
        )
      })}
      <button className="btn-link" type="button"
        onClick={() => onCambio([...filas, { [BQ.nombre]: { valor: '' }, [BQ.necesaria]: { valor: null }, [BQ.existente]: { valor: null }, [BQ.vence]: { valor: '' }, [BQ.estado]: { valor: 'si' } }])}>
        <Plus size={16} aria-hidden="true" /> Agregar medicamento o insumo
      </button>
      <p className="nota">Lo que agregues o repongas aquí queda en la lista del botiquín al enviar la inspección.</p>
    </div>
  )
}
