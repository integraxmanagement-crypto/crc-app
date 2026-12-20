// Aplica el tema elegido antes de dibujar la app, para que no parpadee. Sin elección, CLARO (pedido del dueño, 01/12/2026):
// el modo oscuro del celular o de la PC ya no se aplica solo; solo si la persona elige «Oscuro» o «Automático» en su perfil.
// Va en un archivo aparte (y no escrito dentro de index.html) para que las cabeceras de seguridad de vercel.json
// puedan prohibir todo código escrito dentro de la página (análisis de seguridad del 12/11/2026, hallazgo B1).
try {
  var t = localStorage.getItem('crc-tema')
  if (t === 'oscuro') document.documentElement.setAttribute('data-theme', 'dark')
  else if (t !== 'auto') document.documentElement.setAttribute('data-theme', 'light')
} catch (e) {
  document.documentElement.setAttribute('data-theme', 'light')
}
// Tamaño de letra elegido (Perfil → Apariencia), también antes de dibujar la app.
try {
  var l = localStorage.getItem('crc-letra')
  if (l === 'pequena' || l === 'grande' || l === 'muy-grande') document.documentElement.setAttribute('data-letra', l)
} catch (e) {}
