-- CIIU 52391: figura inscrito en el RUC de COMERCIALIZADORA COBERTURA NEGUSA S.A.C. (20475306369) como actividad secundaria,
-- pero no está en la tabla CIIU Rev. 4.0 de 4 dígitos ya cargada. Se agrega a mano, con la descripción que dio el dueño el 2026-12-02.
-- (Esa descripción es la de la actividad de la empresa, no el texto oficial de SUNAT: reemplazarla si SUNAT publica el código.)
insert into public.catalogo_ciiu (codigo, descripcion, seleccionable, busqueda, version, fuente, fecha_fuente)
values ('52391', 'COMERCIALIZACIÓN Y DISTRIBUCIÓN DE PRODUCTOS PARA CHOCOLATERÍA Y REPOSTERÍA', true,
  translate(lower('52391 COMERCIALIZACIÓN Y DISTRIBUCIÓN DE PRODUCTOS PARA CHOCOLATERÍA Y REPOSTERÍA'), 'áéíóúàèìòùüñ', 'aeiouaeiouun'),
  'CIIU Rev. 4.0 (código de 5 dígitos inscrito en el RUC)', 'Agregado a mano por el dueño según el RUC de Negusa (Datos Perú); no está en TablaOficialCIIURev4.xls', date '2026-12-02')
on conflict (codigo) do nothing;
