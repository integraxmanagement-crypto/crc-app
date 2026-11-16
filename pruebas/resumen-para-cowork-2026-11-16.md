# Resumen para Cowork · 14 al 16/11/2026

Pedido del dueño en cinco puntos (consultas e índices, caché, tareas en segundo plano, prueba de carga y parte legal), más el cambio de la contraseña inicial. Todo está **hecho en crc-dev y en 17 commits locales, sin publicar**. Bitácora: `pasos/2026-11-16_rendimiento-cache-carga-legal.html`.

## Qué cambia en las decisiones

| Decisión | Cambio |
|---|---|
| D-30 y D-31 (contraseña inicial) | Ya no son 12 caracteres al azar: son **10**, cinco letras o números, un guion y cuatro más, sin caracteres que se confunden. Se sigue cambiando en el primer ingreso. |
| Nueva: aceptación de términos | Una vez tras ingresar, casilla sin marcar. Se registra quién, qué versión y cuándo (sin IP ni navegador). Se repite solo si cambian los textos. |
| Nueva: aviso de cookies | Informativo, con «Entendido». La app no usa cookies de publicidad ni de seguimiento. |
| Nueva: caché | Listas que casi no cambian se guardan hasta 5 minutos en la pestaña; se borran al guardar algo, al cerrar sesión o al cambiar de cuenta. Sin librerías nuevas. |
| Nueva: tareas en segundo plano | No se construye nada por ahora: la app no envía correos y los reportes se arman en el navegador. |

## Resultados medidos

- **Reglas de seguridad:** se calculan una vez por consulta en lugar de una vez por fila. 43 personas ficticias ven exactamente lo mismo que antes; leer es unas 12 veces más rápido.
- **Prueba de carga:** 10, 25, 50 y 100 personas a la vez; 10 432 pedidos, **0 fallas**. Con 100 personas, el 95 % de los pedidos tarda menos de 0,54 s. La lista de personas, lo único lento, se corrigió después (de 3,2 s a 0,33 s).
- **Licencias:** 38 librerías de software libre viajan en la app, todas con licencias que permiten uso comercial.
- **Pruebas:** separación entre empresas 106/106, por sedes 173/173, usuarios 82/82, perfil, avisos y términos 48/48, hallazgos 46/46, planes 49/49.

## Pendientes que dependen del dueño

1. **Abogado** para los textos legales (hoy son borrador): plazos de conservación, límites de responsabilidad, valor legal de la firma en la app, fuero y libro de reclamaciones.
2. **Datos de la empresa** para los textos: razón social, RUC, domicilio y correo de contacto.
3. **Flujo transfronterizo:** la base está en São Paulo (Brasil) y los proveedores son de Estados Unidos; hay que comunicarlo a la autoridad de datos personales.
4. **Mapa de sismos (Esri):** confirmar que el uso gratuito cubre una app comercial.
5. **Publicación:** 17 commits locales. No publicar con empresas reales mientras los textos sean borrador, porque a todos les saldrá la pantalla de aceptación con corchetes.
6. **Módulos de contratistas y medio ambiente:** se cambiaron reglas de lectura de `personas` y `vinculos` (no columnas). El dueño decide si hay que actualizar el esquema entregado.

## Riesgos y límites para anotar

- La aceptación de términos se exige en la pantalla, no en el servidor.
- La prueba de carga usó 11 cuentas ficticias compartidas y una base con pocos datos; conviene repetirla en el entorno del piloto.
- Las normas legales se revisaron sin consultar fuentes externas.
- Quedaron datos ficticios «CARGA» en la empresa ficticia A de crc-dev.
- Vistos de paso, sin tocar: el pie de la pantalla de ingreso dice «Versión 0.9.6» y el campo de DNI tiene un filtro mal escrito.
- El índice de la bitácora no tiene entradas entre el 05/11 y el 14/11 (sismos, logos y marca Zenda.ia).
