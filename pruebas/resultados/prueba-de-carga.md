# Prueba de carga (punto 4)

Fecha: 2026-11-16T13:59:14.299Z · Base: crc-dev (plan gratuito) · Cuentas y datos FICTICIOS · 11 sesiones compartidas

Cada escalón duró 60 segundos. Cada persona simulada abre la app y recorre pantallas con pausas de 1 a 3 segundos; los gestores de la empresa A registran inspecciones ficticias «CARGA 47031».

## 100 personas a la vez

3808 pedidos (60.7 por segundo) · fallas: 0 (0.0 %) · la mitad en 178 ms o menos · 95 % en 219 ms o menos · el peor: 675 ms

| Qué | Pedidos | Fallas | Mitad (ms) | 95 % (ms) | Peor (ms) |
|---|---:|---:|---:|---:|---:|
| Abrir la app: campana | 100 | 0 | 188 | 420 | 461 |
| Abrir la app: perfil | 100 | 0 | 191 | 252 | 606 |
| GUARDAR: registrar una inspección | 36 | 0 | 364 | 578 | 675 |
| Lista de inspecciones | 574 | 0 | 181 | 209 | 487 |
| Lista de planes de acción | 646 | 0 | 179 | 212 | 459 |
| Listas: formatos | 311 | 0 | 118 | 202 | 432 |
| Listas: personas | 311 | 0 | 120 | 333 | 563 |
| Listas: sedes | 311 | 0 | 179 | 200 | 326 |
| Listas: áreas | 311 | 0 | 122 | 210 | 547 |
| Matriz de condiciones | 285 | 0 | 178 | 200 | 472 |
| Mis firmas pendientes | 286 | 0 | 176 | 206 | 421 |
| PASST: actividades de un programa | 205 | 0 | 181 | 204 | 485 |
| PASST: programas | 332 | 0 | 180 | 218 | 448 |
