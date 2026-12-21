# Prueba de «Ver como» (2026-12-21)

- ✅ Un administrador de empresa NO puede abrir «ver como» (estado 403)
- ✅ Ni siquiera el dueño puede «ver como» otro dueño (o sí mismo) (estado 403)
- ✅ Un identificador mal escrito se rechaza (estado 400)
- ✅ La lista pide al menos 2 letras
- ✅ El dueño encuentra personas por nombre (11 resultados)
- ✅ La lista tapa el documento
- ✅ La lista no trae dueños de la plataforma
- ✅ Un administrador NO puede pedir la lista
- ✅ El dueño abre la vista como un administrador (estado 200 )
- ✅ Se ve la app como esa persona (su rol, su empresa)
- ✅ Se puede mirar sus datos (lectura)
- ✅ Quedó anotado quién miró como quién
- ✅ El administrador común NO ve el registro
- ✅ No puede guardar un tema (escribir con una función) (Estás viendo como otra persona: solo puedes mirar, no cambiar nada.)
- ✅ Con su propia sesión la misma persona SÍ puede guardar un tema
- ✅ No quedó guardado el tema de la vista
- ✅ No puede cambiar una tabla directo (update)
- ✅ No puede subir archivos (new row violates row-level security policy)
- ✅ Control: la persona real SÍ puede dar contraseña a un usuario de su empresa
- ✅ Desde la vista NO puede dar contraseñas (la base lo niega)
- ✅ Control: la persona real SÍ puede crear cuentas de usuario
- ✅ Desde la vista NO puede crear cuentas (la base lo niega)
- ✅ La función «crear-cuenta» lo rechaza (403)
- ✅ Control: «crear-cuenta» con la sesión real llega a la revisión del documento (400)
- ✅ La función «registrar-inspeccion» lo rechaza
- ✅ La función «carga-personal» lo rechaza (403)
- ✅ La función «confirmar-entrega-epp» lo rechaza
- ✅ Desde esa vista no se abre otra «ver como»
- ✅ Desde esa vista no se pide la lista de personas
- ✅ La persona real sigue con su sesión
- ✅ El usuario común sigue trabajando
- ✅ Todas las tablas de public tienen el seguro de solo lectura

32 de 32 pruebas pasaron.
