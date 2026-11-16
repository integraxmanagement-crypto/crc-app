-- Menos viajes al servidor (16/11/2026). No cambia quién ve qué.
-- Antes, al entrar o al volver a la app se hacían 6 o 7 consultas para armar el perfil, y la campana hacía 3 o 4 cada 2 minutos.
-- Ahora cada cosa es UNA llamada. Las dos funciones corren CON LAS REGLAS de quien consulta (security invoker):
-- leen las mismas tablas, con las mismas reglas por fila, que las consultas que reemplazan.

-- Perfil de quien consulta: persona, cuenta activa, empresa, rol, si es dueño de la plataforma, sedes y permisos.
-- Devuelve null si la persona no existe (la app decide qué hacer si no hay cuenta activa ni es dueño).
create function public.mi_perfil() returns jsonb
language sql stable security invoker set search_path = '' as $$
  with p as (
    select id, apellidos_nombres, numero_documento, debe_cambiar_contrasena
    from public.personas where id = (select auth.uid())
  ), v as (
    select v.id, v.puesto, v.area, v.empresa_id, v.rol, e.razon_social, r.nombre as rol_nombre
    from public.vinculos v
    left join public.empresas e on e.id = v.empresa_id
    left join public.roles r on r.codigo = v.rol
    where v.persona_id = (select auth.uid()) and v.estado = 'activo'
    limit 1
  )
  select jsonb_build_object(
    'apellidos_nombres', p.apellidos_nombres,
    'numero_documento', p.numero_documento,
    'debe_cambiar_contrasena', p.debe_cambiar_contrasena,
    'contrasena_vencida', coalesce(public.contrasena_vencida(), false),
    'es_dueno', exists (select 1 from public.duenos_plataforma d where d.persona_id = p.id),
    'vinculo', (select jsonb_build_object('puesto', v.puesto, 'area', v.area, 'empresa_id', v.empresa_id, 'rol', v.rol,
                                          'empresa', v.razon_social, 'rol_nombre', v.rol_nombre) from v),
    -- El administrador general no tiene filas de sedes: ve todas las activas de su empresa. Los demás, las suyas.
    'sedes', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'nombre', s.nombre) order by s.nombre)
      from public.sedes s, v
      where s.activa
        and ((v.rol = 'admin_empresa' and s.empresa_id = v.empresa_id)
             or (v.rol <> 'admin_empresa' and exists (select 1 from public.vinculos_sedes vs where vs.vinculo_id = v.id and vs.sede_id = s.id)))), '[]'::jsonb),
    'permisos', to_jsonb(public.mis_permisos()))
  from p;
$$;

-- Lo que espera a quien consulta (la campana): planes de acción a su cargo, firmas pendientes y solicitudes de cambio.
create function public.mis_avisos() returns jsonb
language sql stable security invoker set search_path = '' as $$
  with yo as (
    select (select auth.uid()) as id,
           'solicitudes.resolver' = any (public.mis_permisos()) as resuelve,
           exists (select 1 from public.vinculos v where v.persona_id = (select auth.uid()) and v.estado = 'activo' and v.rol = 'gestor') as solicita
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
      else 0 end)
  from yo;
$$;

revoke all on function public.mi_perfil(), public.mis_avisos() from public, anon;
grant execute on function public.mi_perfil(), public.mis_avisos() to authenticated;
