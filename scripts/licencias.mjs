// Arma la lista de licencias de las librerías de software libre que VIAJAN dentro de la app (punto 5, 16/11/2026).
// Las licencias MIT, ISC, BSD, Apache y similares permiten usar las librerías en un producto comercial, pero piden
// entregar junto con él el aviso de derechos de autor y el texto de la licencia. Este script los junta en:
//   · src/legal/licencias.json           (nombre, versión y licencia: lo que muestra la pantalla «Licencias»)
//   · public/licencias-de-terceros.txt   (los textos completos, que se publican con la app)
// Solo cuenta las librerías de producción; las herramientas de desarrollo no se entregan a nadie.
// Se ejecuta solo antes de cada «npm run build». Uso manual: node scripts/licencias.mjs
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const raiz = fileURLToPath(new URL('..', import.meta.url))
const candado = JSON.parse(readFileSync(join(raiz, 'package-lock.json'), 'utf8'))
// Licencias que permiten el uso comercial sin obligar a abrir el código propio. Cualquier otra detiene la compilación.
const PERMITIDAS = /^(MIT|ISC|0BSD|BSD-2-Clause|BSD-3-Clause|Apache-2\.0|OFL-1\.1|Zlib|Unlicense|CC0-1\.0|BlueOak-1\.0\.0|MPL-2\.0)$/

const lista = []
const textos = []
const dudosas = []
for (const [ruta, p] of Object.entries(candado.packages)) {
  if (!ruta || p.dev || p.devOptional) continue
  const carpeta = join(raiz, ruta)
  if (!existsSync(carpeta)) continue // opcional de otra plataforma: no está instalada ni viaja en la app
  const nombre = ruta.replace(/^.*node_modules\//, '')
  let datos = {}
  try {
    datos = JSON.parse(readFileSync(join(carpeta, 'package.json'), 'utf8'))
  } catch {
    // sin package.json legible: se usa lo que diga el candado
  }
  const cruda = p.license ?? datos.license
  const licencia = String((typeof cruda === 'object' ? cruda?.type : cruda) ?? 'DESCONOCIDA')
  // «A OR B» deja elegir: basta con que una esté permitida. «A AND B» exige todas.
  const partes = (expr) => expr.replace(/[()]/g, '').split(/\s+(?:AND|OR)\s+/)
  const alguna = licencia.split(/\s+OR\s+/).some((opcion) => partes(opcion).every((x) => PERMITIDAS.test(x)))
  if (!alguna) dudosas.push(`${nombre}@${p.version}: ${licencia}`)
  const repo = typeof datos.repository === 'string' ? datos.repository : datos.repository?.url
  const autor = typeof datos.author === 'string' ? datos.author : datos.author?.name
  lista.push({ nombre, version: p.version, licencia, autor: autor ?? null, sitio: datos.homepage ?? repo?.replace(/^git\+/, '').replace(/\.git$/, '') ?? null })
  const archivos = readdirSync(carpeta).filter((a) => /^(licen[cs]e|copying|notice)/i.test(a))
  const texto = archivos.map((a) => readFileSync(join(carpeta, a), 'utf8').trim()).join('\n\n')
  textos.push(`${'='.repeat(78)}\n${nombre} ${p.version} — ${licencia}\n${'='.repeat(78)}\n${texto || `(El paquete no trae archivo de licencia. Licencia declarada: ${licencia}.)`}\n`)
}
lista.sort((a, b) => a.nombre.localeCompare(b.nombre))

if (dudosas.length) {
  console.error('⚠️ Librerías con una licencia que NO está en la lista de permitidas. Hay que revisarlas antes de publicar:\n  ' + dudosas.join('\n  '))
  process.exit(1)
}
mkdirSync(join(raiz, 'src/legal'), { recursive: true })
writeFileSync(join(raiz, 'src/legal/licencias.json'), JSON.stringify(lista, null, 2) + '\n')
writeFileSync(join(raiz, 'public/licencias-de-terceros.txt'),
  `Zenda.ia usa las siguientes librerías de software libre. Cada una pertenece a sus autores y se distribuye bajo la licencia que se indica.\n\n${textos.join('\n')}`)
console.log(`Licencias: ${lista.length} librerías de producción, todas con licencia permitida.`)
