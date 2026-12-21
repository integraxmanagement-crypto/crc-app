// Prueba del bloqueo de ingreso en dos rondas (pedido del dueño, 21/12/2026):
//   3 contraseñas equivocadas seguidas → bloqueo de 15 minutos; después, 3 más → bloqueo permanente
//   (solo se levanta con una contraseña nueva dada por un administrador). Dueños: solo bloqueo temporal.
// Usa un documento ficticio que no existe (no toca ninguna cuenta) y a ADMIN_A solo para entrar bien (no cambia nada).
// La segunda ronda y el bloqueo permanente exigen esperar 15 minutos: se prueban en la base (ver
// supabase/migrations/20261221180000_bloqueo_tres_intentos.sql, probado con filas simuladas y deshecho).
// Uso: node pruebas/bloqueo.mjs
import { comprobar, ingresarComo, ingresarConDocumento, resumen } from './comun.mjs'

const MAL = 'Equivocada-77x'

// 1. Documento que NO existe: se comporta igual que uno que sí existe (no revela si existe).
const inexistente = 'dni:97' + String(Date.now()).slice(-6)
const r = []
for (let i = 1; i <= 4; i++) r.push(await ingresarConDocumento(inexistente, `${MAL}${i}`))
comprobar('Los 3 primeros fallos dicen "Documento o contraseña incorrectos."',
  r.slice(0, 3).every((x) => x.estado === 400 && x.error.message === 'Documento o contraseña incorrectos.'))
comprobar('El 4.º intento queda bloqueado 15 minutos y avisa del bloqueo permanente',
  r[3].estado === 429 && /espera 15 minutos/.test(r[3].error.message) && /3 veces más/.test(r[3].error.message), r[3].error.message)

// 2. Un ingreso correcto reinicia la cuenta de fallos: 2 equivocadas, 1 correcta y 2 equivocadas más no bloquean.
const f1 = await ingresarComo('ADMIN_A', `${MAL}a`)
const f2 = await ingresarComo('ADMIN_A', `${MAL}b`)
const ok = await ingresarComo('ADMIN_A')
const f3 = await ingresarComo('ADMIN_A', `${MAL}c`)
const f4 = await ingresarComo('ADMIN_A', `${MAL}d`)
const ok2 = await ingresarComo('ADMIN_A')
comprobar('ADMIN_A: 2 fallos, ingreso correcto, 2 fallos más y otro ingreso correcto: nunca se bloquea',
  f1.estado === 400 && f2.estado === 400 && !ok.error && f3.estado === 400 && f4.estado === 400 && !ok2.error,
  [f1, f2, ok, f3, f4, ok2].map((x) => x.estado ?? 'ok').join(', '))

// 3. El bloqueo es por documento: otra persona sigue entrando normalmente.
const otra = await ingresarComo('GESTOR_A')
comprobar('Otra persona (GESTOR_A) ingresa sin problema', !otra.error, otra.error?.message)

process.exit(resumen() ? 1 : 0)
