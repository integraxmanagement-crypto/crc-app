import { type Letra, useLetra } from './letra'

const OPCIONES: { valor: Letra; nombre: string }[] = [
  { valor: 'pequena', nombre: 'Pequeña' },
  { valor: 'normal', nombre: 'Normal' },
  { valor: 'grande', nombre: 'Grande' },
  { valor: 'muy-grande', nombre: 'Muy grande' },
]

/** Cuatro botones con una «A» cada vez más grande: pequeña, normal, grande y muy grande. */
export function SelectorLetra() {
  const [letra, elegir] = useLetra()
  return (
    <div className="selector-tema selector-letra" role="radiogroup" aria-label="Tamaño de letra">
      {OPCIONES.map(({ valor, nombre }) => (
        <button key={valor} type="button" role="radio" aria-checked={letra === valor} aria-label={nombre} title={nombre} data-letra-muestra={valor} onClick={() => elegir(valor)}>
          <span aria-hidden="true">A</span>
        </button>
      ))}
    </div>
  )
}
