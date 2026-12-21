-- Nueva versión de los textos legales (21/12/2026): el responsable pasa a ser Walter Alonso Malpica León como persona natural con RUC,
-- y los textos describen todas las funciones y roles de la app. (Reemplaza a la versión 2026-12-18, que nunca se publicó.)
-- ⚠️ NO aplicar antes de publicar la app con VERSION_TERMINOS = '2026-12-21-borrador': al insertarla, la app publicada con la versión anterior dejaría de poder aceptar los términos.
-- ⚠️ Antes de aplicarla el abogado debe confirmar el domicilio (hoy: Bocanegra, Sector 5, Mz. G15, Callao).
insert into public.terminos_versiones (version, nota)
values ('2026-12-21-borrador', 'Borrador: responsable Walter Alonso Malpica León (persona natural con RUC); RUC 10728945465, domicilio Bocanegra, Sector 5, Mz. G15, Callao y puntos del abogado');
