-- Avisos de Capacitaciones en la campana (pedido del dueño, 01/12/2026).
-- Al lanzar un tema, a cada persona a la que le toca le aparece en la campana cuántas capacitaciones tiene pendientes
-- (pendientes, desaprobadas o vencidas; las que están en revisión no) y cuántas de ellas son nuevas (lanzadas en los
-- últimos 7 días). No se guarda nada: se calcula al consultar, como los demás avisos. No cambia tablas.
create or replace function public.mis_avisos() returns jsonb
language sql stable security invoker set search_path = '' as $$
  with yo as (
    select (select auth.uid()) as id,
           'solicitudes.resolver' = any (public.mis_permisos()) as resuelve,
           exists (select 1 from public.vinculos v where v.persona_id = (select auth.uid()) and v.estado = 'activo' and v.rol = 'gestor') as solicita
  ), caps as (
    select t.lanzado_en, e.estado
    from public.cap_temas t cross join lateral app.cap_estado(t.id, (select auth.uid()), t.vigencia_meses) e
    where t.id in (select app.cap_mis_temas())
  )
  select jsonb_build_object(
    'hallazgos', (select count(*) from public.hallazgos h where h.responsable_id = yo.id and h.estado in ('abierto', 'en_proceso')),
    'firmas', (select count(*) from public.firmas f join public.inspecciones i on i.id = f.inspeccion_id
               where f.persona_id = yo.id and f.estado = 'pendiente' and i.estado = 'cerrada'),
    'solicitudes', case when yo.resuelve or yo.solicita then
        (select count(*) from public.solicitudes_cambio s
         where s.solicitado_por = yo.id and s.estado in ('aprobada', 'denegada') and not s.visto_solicitante)
      + case when yo.resuelve then
          (select count(*) from public.solicitudes_cambio s where s.estado = 'pendiente' and s.solicitado_por <> yo.id)
        + (select count(*) from public.solicitudes_cambio s where s.estado = 'comunicada' and not (s.vistos @> array[yo.id]))
        else 0 end
      else 0 end,
    'capacitaciones', (select count(*) from caps where estado in ('pendiente', 'desaprobado', 'vencido')),
    'capacitaciones_nuevas', (select count(*) from caps where estado = 'pendiente' and lanzado_en > now() - interval '7 days'))
  from yo;
$$;
