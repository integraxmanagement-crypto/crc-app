-- «Ver como» (20/12/2026): si la persona aún tiene pendiente cambiar su contraseña inicial, la base de datos le niega todo (correcto para ella),
-- y al mirar como ella el dueño veía una app vacía («no tienes permiso», «no hay documentos compartidos»). En una sesión «ver como» (solo lectura)
-- no se aplica ese bloqueo: se ve lo que la persona vería después de cambiar su contraseña. Para la persona real no cambia nada.
create or replace function app.mi_vinculo_activo() returns public.vinculos
language sql stable security definer set search_path = '' as $$
  select v.* from public.vinculos v
  join public.empresas e on e.id = v.empresa_id
  join public.personas p on p.id = v.persona_id
  where v.persona_id = (select auth.uid()) and v.estado = 'activo' and e.estado = 'activa'
    and ((not p.debe_cambiar_contrasena and not app.contrasena_vencida_de(p.id)) or app.sesion_solo_lectura())
  limit 1;
$$;
