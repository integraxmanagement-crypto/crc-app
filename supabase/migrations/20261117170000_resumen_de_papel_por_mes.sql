-- Calculadora de papel, por mes (pedido del dueño, 17/11/2026): reemplaza resumen_papel() por una versión que cuenta mes a mes,
-- con lo que la aplicación arma el total, el cálculo de un mes o el de todos. Solo cuenta; no cambia tablas. Corre con los permisos
-- de quien la pide (cada persona cuenta lo que las reglas de la base de datos le dejan ver). Los meses van en hora de Lima.
drop function public.resumen_papel();

create function public.resumen_papel_mensual() returns jsonb
language sql stable security invoker set search_path = '' as $$
  with u as (
    select to_char(fecha, 'YYYY-MM') as mes, 'inspecciones' as tipo from public.inspecciones where estado <> 'anulada'
    union all select to_char(creado_en at time zone 'America/Lima', 'YYYY-MM'), 'hallazgos' from public.hallazgos where estado <> 'anulado'
    union all select to_char(creado_en at time zone 'America/Lima', 'YYYY-MM'), 'fotos' from public.archivos where tipo_mime like 'image/%'
    union all select to_char(creado_en at time zone 'America/Lima', 'YYYY-MM'), 'programas' from public.passt_programas where estado = 'aprobado'
    union all select to_char(fecha_entrega, 'YYYY-MM'), 'entregas_epp' from public.epp_entregas
    union all select to_char(creado_en at time zone 'America/Lima', 'YYYY-MM'), 'condiciones' from public.condiciones where not borrador
    union all select to_char(solicitado_en at time zone 'America/Lima', 'YYYY-MM'), 'solicitudes' from public.solicitudes_cambio where estado <> 'comunicada'
  ), c as (select mes, tipo, count(*) as n from u where mes is not null group by 1, 2)
  select coalesce(jsonb_agg(jsonb_build_object('mes', mes) || datos order by mes), '[]'::jsonb)
  from (select mes, jsonb_object_agg(tipo, n) as datos from c group by mes) x;
$$;
revoke all on function public.resumen_papel_mensual() from public, anon;
grant execute on function public.resumen_papel_mensual() to authenticated;
