# Prueba de Capacitaciones · paso 1 (base de datos y seguridad)

Fecha: 2026-12-01T13:52:10.899Z · Base: crc-dev · Datos FICTICIOS · **111 de 111 correctas**

## 1. Grupos y quién crea temas

- ✅ La empresa tiene sus grupos de partida (De ley, Brigadistas, Comité, Otros)
- ✅ Otra empresa no ve esos grupos
- ✅ Un usuario no crea grupos
- ✅ Un gestor agrega un grupo
- ✅ No se repite el nombre de un grupo
- ✅ Un usuario no crea temas
- ✅ Un gestor no crea un tema de toda la empresa (solo el administrador general)
- ✅ Un gestor crea un tema de su sede
- ✅ Otra empresa no crea temas en esta empresa

## 2. Validaciones al crear

- ✅ Con video, el enlace debe empezar con https://
- ✅ El título es obligatorio
- ✅ La nota mínima va de 0 a 20
- ✅ Con alcance por roles hay que elegir al menos uno
- ✅ Opción múltiple sin respuesta correcta no se acepta
- ✅ «Unir» exige unir todos los elementos
- ✅ Una pregunta evaluada necesita puntaje
- ✅ Se puede guardar un tema sin preguntas todavía
- ✅ …pero no se puede lanzar sin preguntas

## 3. Lanzar y quién ve qué

- ✅ El administrador general crea un tema de toda la empresa con video y 5 preguntas
- ✅ Nace inactivo: el usuario todavía no lo ve
- ✅ Un usuario no puede lanzarlo
- ✅ Un gestor no lanza un tema de toda la empresa
- ✅ El administrador lo lanza
- ✅ Al lanzarlo, la campana del usuario suma 1 capacitación pendiente y 1 nueva
- ✅ A otra empresa no le aparece
- ✅ Ahora el usuario lo tiene pendiente
- ✅ Otra empresa no ve el tema
- ✅ Otra empresa no puede abrir el examen
- ✅ El usuario NO puede leer las preguntas con sus respuestas correctas
- ✅ El gestor de sede tampoco (el tema es de toda la empresa)
- ✅ Quien creó el tema sí ve las preguntas para editarlas

## 4. Video antes del examen

- ✅ Antes de abrir el video no se muestran las preguntas
- ✅ Sin abrir el video no se puede enviar el examen
- ✅ Al abrir el video queda anotada la fecha y hora
- ✅ Ahora aparecen las 5 preguntas y se puede dar
- ✅ El examen que llega al usuario NO trae las respuestas correctas

## 5. Dar el examen: la nota la pone el servidor

- ✅ Primer intento con errores y la respuesta libre en blanco: desaprobado
- ✅ Verdadero/falso equivocado: incorrecta y 0 puntos
- ✅ Opción múltiple incompleta: incorrecta (todo o nada)
- ✅ «Unir» con 1 de 2 bien: puntaje parcial (3 de 6)
- ✅ Nota = 3 de 20 puntos posibles → 3,0 en escala de 20
- ✅ El resultado no revela cuál era la respuesta correcta
- ✅ Segundo intento todo bien y respuesta libre escrita: queda «en revisión»
- ✅ Mientras está en revisión no puede dar otro intento
- ✅ Su estado en el tema es «en revisión»

## 6. Calificar respuestas libres

- ✅ El usuario no puede calificar
- ✅ Otra empresa no puede calificar
- ✅ No se acepta un puntaje mayor al de la pregunta
- ✅ El gestor la califica (3 de 4) y queda aprobado con 19,0
- ✅ No se califica dos veces
- ✅ Ya aprobado, no puede volver a darlo
- ✅ En sus capacitaciones figura aprobado con la mejor nota
- ✅ Aprobado, ya no cuenta en su campana
- ✅ El administrador también da el examen (el tema es para todos)
- ✅ Nadie califica su propio examen

## 7. Intentos e indicadores: quién ve qué

- ✅ El usuario ve sus 2 intentos
- ✅ El usuario no ve el intento del administrador
- ✅ Otra empresa no ve ningún intento
- ✅ El intento guarda las preguntas sin las respuestas correctas (para el PDF)
- ✅ El usuario no ve la matriz de indicadores
- ✅ El gestor ve al usuario de su sede como aprobado en la matriz
- ✅ El administrador general ve a todos, incluido su propio intento en revisión
- ✅ La matriz de otra empresa no trae nada de esta

## 8. Alcance por roles adicionales y por áreas

- ✅ Un tema para brigadistas no le toca a quien no es brigadista
- ✅ …ni puede abrirlo
- ✅ Al marcarlo como brigadista, el tema le aparece solo
- ✅ La etiqueta de la persona quedó como estaba
- ✅ Un tema para un área le toca a quien está en esa área o en una subárea

## 9. Separación entre sedes (empresa C)

- ✅ Hace falta un grupo de la propia empresa
- ✅ No se puede usar un grupo de otra empresa
- ✅ El administrador de la sede 1 crea un tema de su sede
- ✅ …pero no uno de la sede 2
- ✅ …ni uno de toda la empresa
- ✅ El usuario de la sede 1 lo tiene pendiente
- ✅ El gestor de la sede 2 no ve el tema de la sede 1
- ✅ …ni lo tiene en su matriz
- ✅ …ni puede editarlo ni lanzarlo
- ✅ El usuario gestor de la sede 1 ve los indicadores de su sede
- ✅ …pero no crea temas
- ✅ …ni ve las respuestas correctas
- ✅ El administrador general de C ve el tema de la sede 1

## 10. Editar, inactivar y nadie escribe directo

- ✅ Con intentos, se puede cambiar el título si las preguntas son las mismas
- ✅ Con intentos, no se pueden quitar preguntas (sí corregirlas)
- ✅ Inactivo: ya no aparece en las capacitaciones del usuario
- ✅ …ni se puede abrir su examen
- ✅ …pero sus intentos siguen guardados
- ✅ Nadie cambia un tema directo (solo por las acciones)
- ✅ Nadie se pone nota directo
- ✅ Sin sesión no se ve nada

## 11. La evaluación debe sumar 20 puntos

- ✅ Un tema que suma 10 puntos se puede guardar (como borrador)
- ✅ …pero no se puede lanzar: avisa cuánto suma
- ✅ Un tema que suma 20 se lanza
- ✅ Si un tema lanzado se edita y deja de sumar 20, vuelve a inactivo (borrador)
- ✅ Las preguntas opcionales no cuentan en la suma (20 + opcional se lanza)

## 12. El examen del administrador general lo califican gestores y administradores de sede

- ✅ El gestor ve el examen en revisión del administrador general
- ✅ Un usuario no lo ve
- ✅ Otra empresa no lo ve
- ✅ Otra empresa no lo califica
- ✅ El gestor lo califica
- ✅ Ya calificado, el gestor deja de ver ese examen del administrador general
- ✅ El administrador general ve su nota

## 13. Corregir una evaluación que ya tiene intentos: se recalifica a todos

- ✅ Con intentos no se puede quitar una pregunta
- ✅ …ni agregar una opción
- ✅ Con intentos se puede corregir el texto y la respuesta correcta
- ✅ El intento que respondió «falso» sube: de 3 a 7 (4 + 0 + 3 + 0 de 20)
- ✅ El que respondió «verdadero» baja: de 19 a 15 y sigue aprobado (mínima 14)
- ✅ El intento guarda el enunciado corregido (para su PDF)
- ✅ Con intentos se pueden corregir los puntajes
- ✅ La respuesta libre calificada 3 de 4 pasa a 4,5 de 6 y la nota a 16,5
- ✅ Si se sube la nota mínima a 17, ese intento pasa a desaprobado
- ✅ Un usuario no puede corregir el tema
