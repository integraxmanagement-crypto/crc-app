-- Programa anual: responsable de una actividad = una persona de cualquier rol, un rol (los de siempre o los propios de la
-- empresa) o un texto libre (pedido del dueño, 02/12/2026). Quien es responsable (la persona, o todas las personas con
-- ese rol) ve la actividad en «Mis actividades» y la marca a mano si no tiene formato vinculado, aunque no vea el programa.
-- Solo cambia passt_nodos (dos columnas nuevas); no toca empresas, personas, vínculos, roles ni permisos.

create function pg_temp.parchar(p_funcion regprocedure, p_viejo text, p_nuevo text) returns void language plpgsql as $$
declare d text;
begin
  d := pg_get_functiondef(p_funcion);
  if position(p_viejo in d) = 0 then raise exception 'No se encontró el texto a cambiar en %: %', p_funcion, p_viejo; end if;
  execute replace(d, p_viejo, p_nuevo);
end $$;

alter table public.passt_nodos add column responsable_rol text, add column responsable_texto text;
alter table public.passt_nodos add constraint passt_nodos_responsable_rol_check check (
  responsable_rol is null or responsable_rol in ('miembro_comite', 'brigadista', 'monitor_seguridad')
  or responsable_rol ~ '^r-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$');
alter table public.passt_nodos add constraint passt_nodos_responsable_texto_check check (
  responsable_texto is null or char_length(responsable_texto) between 2 and 120);
alter table public.passt_nodos add constraint passt_nodos_un_responsable check (num_nonnulls(responsable_id, responsable_rol, responsable_texto) <= 1);
alter table public.passt_nodos drop constraint passt_nodos_actividad;
alter table public.passt_nodos add constraint passt_nodos_actividad check (
  tipo = 'actividad' or (responsable_id is null and responsable_rol is null and responsable_texto is null
                         and plantilla_id is null and meta_pct is null and unidad_id is null));

-- ¿Soy responsable de esta actividad? (la persona elegida, o tengo el rol elegido en la misma empresa)
create function app.passt_soy_responsable(p_nodo uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.passt_nodos n
    where n.id = p_nodo and n.tipo = 'actividad' and n.vigente and n.empresa_id = (select app.mi_empresa())
      and (n.responsable_id = (select auth.uid())
           or (n.responsable_rol is not null and exists (
                 select 1 from public.etiquetas_persona e join public.vinculos v on v.id = e.vinculo_id
                 where v.persona_id = (select auth.uid()) and v.estado = 'activo' and v.empresa_id = n.empresa_id
                   and e.etiqueta = n.responsable_rol))));
$$;
revoke all on function app.passt_soy_responsable(uuid) from public, anon;
grant execute on function app.passt_soy_responsable(uuid) to authenticated;

-- Revisa el responsable que llega en p_datos (uno solo: persona, rol o texto).
create function app.passt_revisar_responsable(p_empresa uuid, p_datos jsonb) returns void language plpgsql stable security definer set search_path = '' as $$
declare v_rol text := nullif(p_datos ->> 'responsable_rol', ''); v_texto text := app.texto(p_datos, 'responsable_texto');
begin
  if num_nonnulls(nullif(p_datos ->> 'responsable_id', ''), v_rol, v_texto) > 1 then
    raise exception 'Elige un solo responsable: una persona, un rol o un texto' using errcode = '22023';
  end if;
  if v_rol is not null and not (v_rol in ('miembro_comite', 'brigadista', 'monitor_seguridad')
       or exists (select 1 from public.roles_adicionales r where 'r-' || r.id::text = v_rol and r.empresa_id = p_empresa)) then
    raise exception 'Ese rol no existe en la empresa' using errcode = '22023';
  end if;
  if v_texto is not null and char_length(v_texto) not between 2 and 120 then
    raise exception 'El responsable escrito debe tener entre 2 y 120 caracteres' using errcode = '22023';
  end if;
end $$;
revoke all on function app.passt_revisar_responsable(uuid, jsonb) from public, anon, authenticated;

-- guardar_nodo: el responsable puede ser cualquier persona activa de la empresa, un rol o un texto.
select pg_temp.parchar('public.guardar_nodo(uuid, uuid, jsonb)'::regprocedure,
  $x$and estado = 'activo' and rol in ('admin_empresa', 'admin_sede', 'gestor')) then$x$, $x$and estado = 'activo') then$x$);
select pg_temp.parchar('public.guardar_nodo(uuid, uuid, jsonb)'::regprocedure,
  'El responsable debe ser un administrador o gestor activo de la empresa', 'El responsable debe ser una persona activa de la empresa');
select pg_temp.parchar('public.guardar_nodo(uuid, uuid, jsonb)'::regprocedure,
  $x$v_unidad := nullif(p_datos ->> 'unidad_id', '')::uuid;$x$,
  $x$perform app.passt_revisar_responsable(pr.empresa_id, p_datos);
    v_unidad := nullif(p_datos ->> 'unidad_id', '')::uuid;$x$);
select pg_temp.parchar('public.guardar_nodo(uuid, uuid, jsonb)'::regprocedure,
  'meta_pct, observaciones, plantilla_id, unidad_id, frecuencia)', 'meta_pct, observaciones, plantilla_id, unidad_id, frecuencia, responsable_rol, responsable_texto)');
select pg_temp.parchar('public.guardar_nodo(uuid, uuid, jsonb)'::regprocedure,
  $x$v_plant, v_unidad, case when v_tipo = 'actividad' then v_frec end)$x$,
  $x$v_plant, v_unidad, case when v_tipo = 'actividad' then v_frec end,
            case when v_tipo = 'actividad' then nullif(p_datos ->> 'responsable_rol', '') end,
            case when v_tipo = 'actividad' then app.texto(p_datos, 'responsable_texto') end)$x$);
select pg_temp.parchar('public.guardar_nodo(uuid, uuid, jsonb)'::regprocedure,
  $x$frecuencia = case when tipo = 'actividad' then v_frec end$x$,
  $x$frecuencia = case when tipo = 'actividad' then v_frec end,
      responsable_rol = case when tipo = 'actividad' then nullif(p_datos ->> 'responsable_rol', '') end,
      responsable_texto = case when tipo = 'actividad' then app.texto(p_datos, 'responsable_texto') end$x$);

-- Duplicar un programa copia también el rol o el texto del responsable.
select pg_temp.parchar('public.duplicar_programa(uuid, jsonb)'::regprocedure,
  'meta_pct, observaciones, plantilla_id, unidad_id, frecuencia)', 'meta_pct, observaciones, plantilla_id, unidad_id, frecuencia, responsable_rol, responsable_texto)');
select pg_temp.parchar('public.duplicar_programa(uuid, jsonb)'::regprocedure,
  'n.plantilla_id, n.unidad_id, n.frecuencia)', 'n.plantilla_id, n.unidad_id, n.frecuencia, n.responsable_rol, n.responsable_texto)');

-- Marcar a mano: el administrador (como siempre) o quien es responsable, aunque no vea el programa.
select pg_temp.parchar('public.marcar_semana(uuid, integer, boolean, text, text, integer, text, integer)'::regprocedure,
  $x$n.responsable_id = (select auth.uid()) and pr.empresa_id = app.mi_empresa() and app.tengo_permiso('passt.ver') and app.puedo_ver_programa(pr.empresa_id, pr.sede_id)$x$,
  $x$pr.empresa_id = app.mi_empresa() and app.passt_soy_responsable(n.id)$x$);
-- …y sube la foto o el PDF de esa marca.
select pg_temp.parchar('app.puedo_subir_evidencia(text)'::regprocedure,
  $x$and exists (select 1 from public.passt_programas pp where pp.id = n.programa_id and app.puedo_ver_programa(pp.empresa_id, pp.sede_id))$x$,
  $x$and (app.passt_soy_responsable(n.id) or exists (select 1 from public.passt_programas pp where pp.id = n.programa_id and app.puedo_ver_programa(pp.empresa_id, pp.sede_id)))$x$);
select pg_temp.parchar('app.puedo_subir_evidencia(text)'::regprocedure,
  $x$(n.plantilla_id is null and n.responsable_id = (select auth.uid()) and app.tengo_permiso('passt.ver'))$x$,
  $x$(n.plantilla_id is null and app.passt_soy_responsable(n.id))$x$);
select pg_temp.parchar('app.puedo_subir_passt_pdf(text)'::regprocedure,
  $x$and app.puedo_ver_programa(pp.empresa_id, pp.sede_id))$x$,
  $x$and (app.passt_soy_responsable(n.id) or app.puedo_ver_programa(pp.empresa_id, pp.sede_id)))$x$);
select pg_temp.parchar('app.puedo_subir_passt_pdf(text)'::regprocedure,
  $x$(n.plantilla_id is null and n.responsable_id = (select auth.uid()) and app.tengo_permiso('passt.ver'))$x$,
  $x$(n.plantilla_id is null and app.passt_soy_responsable(n.id))$x$);

-- Personas que se pueden elegir como responsable: todas las activas de la empresa (antes, solo administradores y gestores).
select pg_temp.parchar('public.passt_responsables(uuid)'::regprocedure,
  $x$and v.rol in ('admin_empresa', 'admin_sede', 'gestor')$x$, '');

-- Mis actividades del programa de un año: las que tengo a cargo (como persona o por mi rol), con sus semanas.
create function public.mis_actividades_passt(p_anio integer)
returns table (actividad_id uuid, empresa_id uuid, programa_id uuid, programa_nombre text, seguimiento text, seccion text, texto text,
               plantilla_id uuid, plantilla_nombre text, unidad_id uuid, unidad_nombre text, por_rol text,
               programadas integer[], manuales integer[], por_inspeccion jsonb, puedo_ver_programa boolean)
language sql stable security definer set search_path = '' as $$
  select n.id, n.empresa_id, pr.id, pr.nombre, pr.seguimiento, s.texto, n.texto, n.plantilla_id, pl.nombre, n.unidad_id, u.nombre,
         case when n.responsable_id = (select auth.uid()) then null else n.responsable_rol end,
         coalesce(array(select ps.semana from public.passt_semanas ps where ps.actividad_id = n.id and ps.programada order by 1), '{}'),
         coalesce(array(select ps.semana from public.passt_semanas ps where ps.actividad_id = n.id and ps.manual order by 1), '{}'),
         coalesce((select jsonb_object_agg(w, c) from (
             select extract(week from i.fecha)::integer w, count(*) c from public.inspecciones i
             where n.plantilla_id is not null and i.plantilla_id = n.plantilla_id and i.empresa_id = pr.empresa_id and i.estado = 'cerrada'
               and extract(isoyear from i.fecha)::integer = pr.anio and (pr.sede_id is null or i.sede_id = pr.sede_id)
               and (n.unidad_id is null or exists (
                 select 1 from public.unidades u1 left join public.unidades u2 on u2.id = u1.padre_id
                 where u1.id = i.unidad_id and (u1.id = n.unidad_id or u1.padre_id = n.unidad_id or u2.padre_id = n.unidad_id)))
             group by 1) x), '{}'::jsonb),
         app.puedo_ver_programa(pr.empresa_id, pr.sede_id)
  from public.passt_nodos n
  join public.passt_programas pr on pr.id = n.programa_id and pr.vigente and pr.anio = p_anio
  left join public.passt_nodos s on s.id = n.padre_id
  left join public.plantillas pl on pl.id = n.plantilla_id
  left join public.unidades u on u.id = n.unidad_id
  where n.tipo = 'actividad' and n.vigente and n.empresa_id = (select app.mi_empresa()) and app.passt_soy_responsable(n.id)
  order by pr.nombre, s.orden, n.orden;
$$;
revoke all on function public.mis_actividades_passt(integer) from public, anon;
grant execute on function public.mis_actividades_passt(integer) to authenticated;
