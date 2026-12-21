# Reglas del proyecto CRC para Claude Code

## Módulos de contratistas y de medio ambiente (regla permanente, pedida por el dueño el 23/10/2026)

- **No leer, revisar ni actualizar por cuenta propia** las carpetas `14_Contratistas` y `15_MedioAmbiente` del control de Drive: ni al empezar una tarea ni al terminarla. Solo se leen cuando el dueño lo pide.
- Si una tarea cambia tablas de CRC que ambos módulos usan (`empresas`, `sedes`, `unidades`, `puestos`, `personas`, `vinculos`, `roles`, `permisos`), al terminar se avisa al dueño **en una línea** («esta tarea cambió tablas que usan los módulos de contratistas y medio ambiente»), se anota lo mismo en la bitácora de la tarea y se **espera su respuesta**. El dueño decide si hay que actualizar el esquema; no se actualizan esas carpetas por cuenta propia.

## Dueño ficticio para las pruebas automáticas (regla pedida por el dueño el 21/12/2026)

- El dueño ficticio «PRUEBA DUEÑO» se borró el 21/12/2026. **En la próxima ronda de pruebas que necesite un dueño** (`ver-como`, `capacitaciones`, `inspecciones`, etc.) se crea **una sola vez** una cuenta de dueño ficticia (nombre «PRUEBA DUEÑO», documento ficticio) y **se deja creada y activa**, para no gastar tiempo ni tokens recreándola en cada prueba.
- Su contraseña es larga y al azar y vive solo en `.env.pruebas.local` (fuera de GitHub); nunca en el código, en el chat ni en Drive.
- Como un dueño ve todas las empresas, incluida Negusa (datos reales), cada vez que se cree o se use se recuerda al dueño en una línea que esa cuenta existe, y antes de cada lanzamiento grande se le pregunta si se mantiene.
- Las pruebas que crean datos solo los dejan en empresas ficticias (DEMO y A) y nunca en Negusa.
