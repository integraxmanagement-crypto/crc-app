/**
 * Tamaño de letra de la plataforma (17/11/2026): la persona lo elige en Perfil → Apariencia y se guarda solo en este equipo.
 * El atributo data-letra se pone en <html> y el CSS agranda o achica todo lo escrito en rem. «normal» no lleva atributo.
 */
import { useState } from 'react'

export type Letra = 'pequena' | 'normal' | 'grande' | 'muy-grande'
const CLAVE = 'crc-letra'
export const LETRAS: Letra[] = ['pequena', 'normal', 'grande', 'muy-grande']

export function letraGuardada(): Letra {
  try {
    const v = localStorage.getItem(CLAVE)
    return LETRAS.includes(v as Letra) ? (v as Letra) : 'normal'
  } catch {
    return 'normal'
  }
}

export function aplicarLetra(l: Letra) {
  const raiz = document.documentElement
  if (l === 'normal') raiz.removeAttribute('data-letra')
  else raiz.setAttribute('data-letra', l)
}

export function guardarLetra(l: Letra) {
  try {
    if (l === 'normal') localStorage.removeItem(CLAVE)
    else localStorage.setItem(CLAVE, l)
  } catch {
    /* sin almacenamiento: el tamaño vale solo hasta cerrar la página */
  }
  aplicarLetra(l)
}

export function useLetra(): [Letra, (l: Letra) => void] {
  const [letra, setLetra] = useState<Letra>(letraGuardada)
  return [
    letra,
    (l) => {
      guardarLetra(l)
      setLetra(l)
    },
  ]
}
