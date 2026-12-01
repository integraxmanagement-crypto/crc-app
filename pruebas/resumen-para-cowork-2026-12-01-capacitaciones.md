# Resumen para Cowork · Capacitaciones (30/11 al 01/12/2026)

Nueva sección **«Capacitaciones»**, debajo de «Gestión de EPPs». Está **hecha en crc-dev y en commits locales, sin publicar**. Bitácora: `pasos/2026-12-01_capacitaciones.html`.

## Qué hace

- **Temas** con evaluación, de toda la empresa o de una sede, agrupados (De ley, Brigadistas, Comité, Otros y los que se agreguen).
  - Solo evaluación, o evaluación con un video que hay que abrir antes.
  - Obligatorio u opcional; nota mínima de 0 a 20; una sola vez o se renueva cada N meses; lanzado o inactivo.
  - Alcance: todos, roles adicionales (comité, brigadistas, monitores) o áreas con sus subáreas. Las personas nuevas entran solas.
  - Preguntas: opción múltiple, verdadero o falso, unir y respuesta libre, cada una con su puntaje; las opcionales no suman.
- **Examen:** la nota la calcula el servidor; las respuestas correctas nunca llegan al equipo de quien lo da. Intentos libres, cuenta la mejor nota. Las respuestas libres quedan «en revisión» hasta que un administrador o gestor las califica.
- **PDF de la evaluación:** datos de la persona (apellidos y nombres, documento), tema, fecha, nota, lo que respondió y si cada pregunta fue correcta o incorrecta, sin indicar la correcta.
- **Indicadores:** cumplimiento general, por grupo y por tema (solo temas lanzados y obligatorios), con filtros por sede y área.
- **Detalle por trabajador:** ✓ / ✗ / en revisión / NA por tema; doble clic para copiar el enlace del examen pendiente y descargar sus PDF.
- **Por rol:** usuario ve su avance y sus temas; usuario gestor ve además los indicadores; administradores y gestores crean, lanzan, inactivan y califican.

## Decisiones nuevas para registrar

| Tema | Decisión |
|---|---|
| Quién gestiona | Administrador general, de sede y gestor crean, editan, lanzan, inactivan y califican. El usuario gestor solo ve indicadores. |
| Temas de sede | Un tema de toda la empresa lo crea solo el administrador general; los demás, solo de sus sedes. |
| Aprobación | Nota mínima por tema; intentos libres; cuenta la mejor nota. |
| Vigencia | Cada tema decide si se renueva cada N meses; al vencer vuelve a quedar pendiente. |
| Video | Basta con abrirlo para habilitar el examen (no se puede saber si se vio completo). |
| PDF | Incluye lo que respondió la persona; no la respuesta correcta. |
| Preguntas con intentos | No se pueden cambiar; para otro examen, un tema nuevo. |
| Calificación | Nadie califica su propio examen. |

## Arreglo aparte

Con la app abierta en **dos pestañas**, al ingresar se cerraba la sesión en ambas (error desde el 22/10, también en la versión publicada). Corregido.

## Pruebas

Capacitaciones 86/86 · separación 106/106 · por sedes 173/173 · usuarios 82/82 · perfil y términos 48/48 · cese 13/13 · candado 17/17 · facultades 164/164 · permisos de tablas 2/2. Probado en pantalla con la cuenta ficticia del administrador de la Sede Norte (crear, lanzar, examen, PDF, indicadores, detalle y calificar), también en celular. No se vio en pantalla la vista de usuario ni de usuario gestor.

## Notas

- No se cambiaron las tablas que usan los módulos de contratistas y medio ambiente: solo se crearon tablas nuevas.
- Hay cambios sin guardar de otra sesión de trabajo (ideas, resumen de papel, tamaño de letra, botón «atrás») que no se incluyeron.
