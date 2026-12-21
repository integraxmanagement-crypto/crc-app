/** Clase de color según el porcentaje de cumplimiento (verde desde 90, ámbar desde 60, rojo debajo). */
export const colorPct = (p: number | null) => (p === null ? 'cap-sin' : p >= 90 ? 'cap-alto' : p >= 60 ? 'cap-medio' : 'cap-bajo')
