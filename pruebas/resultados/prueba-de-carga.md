# Prueba de carga (punto 4)

Fecha: 2026-11-16T13:52:06.184Z · Base: crc-dev (plan gratuito) · Cuentas y datos FICTICIOS · 11 sesiones compartidas

Cada escalón duró 90 segundos. Cada persona simulada abre la app y recorre pantallas con pausas de 1 a 3 segundos; los gestores de la empresa A registran inspecciones ficticias «CARGA 46552».

## 10 personas a la vez

589 pedidos (6.4 por segundo) · fallas: 0 (0.0 %) · la mitad en 189 ms o menos · 95 % en 377 ms o menos · el peor: 787 ms

| Qué | Pedidos | Fallas | Mitad (ms) | 95 % (ms) | Peor (ms) |
|---|---:|---:|---:|---:|---:|
| Abrir la app: campana | 10 | 0 | 197 | 416 | 416 |
| Abrir la app: perfil | 10 | 0 | 195 | 238 | 238 |
| GUARDAR: registrar una inspección | 11 | 0 | 543 | 787 | 787 |
| Lista de inspecciones | 87 | 0 | 188 | 217 | 344 |
| Lista de planes de acción | 95 | 0 | 192 | 333 | 603 |
| Listas: formatos | 55 | 0 | 128 | 233 | 424 |
| Listas: personas | 55 | 0 | 260 | 571 | 611 |
| Listas: sedes | 55 | 0 | 188 | 232 | 474 |
| Listas: áreas | 55 | 0 | 187 | 432 | 468 |
| Matriz de condiciones | 33 | 0 | 189 | 250 | 535 |
| Mis firmas pendientes | 40 | 0 | 190 | 377 | 452 |
| PASST: actividades de un programa | 29 | 0 | 187 | 198 | 204 |
| PASST: programas | 54 | 0 | 186 | 235 | 237 |

## 25 personas a la vez

1421 pedidos (15.4 por segundo) · fallas: 0 (0.0 %) · la mitad en 118 ms o menos · 95 % en 383 ms o menos · el peor: 2076 ms

| Qué | Pedidos | Fallas | Mitad (ms) | 95 % (ms) | Peor (ms) |
|---|---:|---:|---:|---:|---:|
| Abrir la app: campana | 25 | 0 | 123 | 436 | 457 |
| Abrir la app: perfil | 25 | 0 | 114 | 427 | 435 |
| GUARDAR: registrar una inspección | 24 | 0 | 465 | 702 | 752 |
| Lista de inspecciones | 212 | 0 | 114 | 201 | 440 |
| Lista de planes de acción | 238 | 0 | 120 | 319 | 350 |
| Listas: formatos | 115 | 0 | 186 | 421 | 512 |
| Listas: personas | 115 | 0 | 270 | 562 | 791 |
| Listas: sedes | 115 | 0 | 113 | 204 | 242 |
| Listas: áreas | 115 | 0 | 128 | 420 | 482 |
| Matriz de condiciones | 137 | 0 | 107 | 223 | 2076 |
| Mis firmas pendientes | 119 | 0 | 113 | 218 | 421 |
| PASST: actividades de un programa | 72 | 0 | 108 | 194 | 218 |
| PASST: programas | 109 | 0 | 111 | 207 | 459 |

## 50 personas a la vez

2805 pedidos (30.3 por segundo) · fallas: 0 (0.0 %) · la mitad en 188 ms o menos · 95 % en 372 ms o menos · el peor: 1486 ms

| Qué | Pedidos | Fallas | Mitad (ms) | 95 % (ms) | Peor (ms) |
|---|---:|---:|---:|---:|---:|
| Abrir la app: campana | 50 | 0 | 198 | 451 | 508 |
| Abrir la app: perfil | 50 | 0 | 197 | 469 | 512 |
| GUARDAR: registrar una inspección | 44 | 0 | 351 | 624 | 1486 |
| Lista de inspecciones | 484 | 0 | 188 | 215 | 481 |
| Lista de planes de acción | 472 | 0 | 190 | 339 | 597 |
| Listas: formatos | 228 | 0 | 187 | 240 | 679 |
| Listas: personas | 228 | 0 | 287 | 643 | 881 |
| Listas: sedes | 228 | 0 | 187 | 217 | 435 |
| Listas: áreas | 228 | 0 | 184 | 223 | 479 |
| Matriz de condiciones | 218 | 0 | 184 | 210 | 415 |
| Mis firmas pendientes | 205 | 0 | 184 | 218 | 424 |
| PASST: actividades de un programa | 135 | 0 | 187 | 211 | 276 |
| PASST: programas | 235 | 0 | 184 | 209 | 448 |

## 100 personas a la vez

5617 pedidos (60.6 por segundo) · fallas: 0 (0.0 %) · la mitad en 189 ms o menos · 95 % en 535 ms o menos · el peor: 4894 ms

| Qué | Pedidos | Fallas | Mitad (ms) | 95 % (ms) | Peor (ms) |
|---|---:|---:|---:|---:|---:|
| Abrir la app: campana | 100 | 0 | 196 | 412 | 463 |
| Abrir la app: perfil | 100 | 0 | 195 | 424 | 624 |
| GUARDAR: registrar una inspección | 51 | 0 | 535 | 1252 | 1559 |
| Lista de inspecciones | 890 | 0 | 192 | 322 | 841 |
| Lista de planes de acción | 908 | 0 | 194 | 352 | 732 |
| Listas: formatos | 506 | 0 | 149 | 324 | 541 |
| Listas: personas | 506 | 0 | 455 | 3170 | 4894 |
| Listas: sedes | 506 | 0 | 187 | 241 | 512 |
| Listas: áreas | 506 | 0 | 158 | 269 | 505 |
| Matriz de condiciones | 438 | 0 | 182 | 227 | 652 |
| Mis firmas pendientes | 426 | 0 | 185 | 299 | 665 |
| PASST: actividades de un programa | 251 | 0 | 191 | 277 | 469 |
| PASST: programas | 429 | 0 | 187 | 283 | 859 |
