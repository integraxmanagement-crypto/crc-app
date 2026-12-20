-- Calculadora de papel (pedido del dueño, 17/11/2026): cuenta lo que la plataforma digitaliza para estimar las hojas que no se imprimieron.
-- Solo cuenta (no guarda nada ni cambia tablas). Corre con los permisos de quien la pide: cada persona cuenta lo que las reglas de la base
-- de datos le dejan ver (el dueño de la plataforma, todo; el administrador de una empresa, lo de su empresa y sus sedes).
-- Las hojas por cada tipo de documento y las equivalencias (árboles, agua, CO2) las calcula la aplicación y se explican en pantalla.
create function public.resumen_papel() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'inspecciones', (select count(*) from public.inspecciones where estado <> 'anulada'),
    'hallazgos', (select count(*) from public.hallazgos where estado <> 'anulado'),
    'fotos', (select count(*) from public.archivos where tipo_mime like 'image/%'),
    'programas', (select count(*) from public.passt_programas where estado = 'aprobado'),
    'entregas_epp', (select count(*) from public.epp_entregas),
    'condiciones', (select count(*) from public.condiciones where not borrador),
    'solicitudes', (select count(*) from public.solicitudes_cambio where estado <> 'comunicada'),
    'desde', (select min(fecha) from public.inspecciones where estado <> 'anulada')
  );
$$;
revoke all on function public.resumen_papel() from public, anon;
grant execute on function public.resumen_papel() to authenticated;
