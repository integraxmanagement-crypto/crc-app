-- Nueva versión de los textos legales (22/12/2026): la marca de CRC pasa de «Zenda.ia» a «Centinel» (Zenda.ia queda para Contratistas CRC).
-- ⚠️ Aplicar justo DESPUÉS de publicar la app con VERSION_TERMINOS = '2026-12-22-borrador'.
insert into public.terminos_versiones (version, nota)
values ('2026-12-22-borrador', 'Borrador: la marca de CRC pasa a Centinel; mismo responsable y mismo contenido');
