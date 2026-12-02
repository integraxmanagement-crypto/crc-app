-- Modificar o eliminar administradores, y roles adicionales para administradores (pedido del dueño, 02/12/2026).
--  · editar_administrador: el dueño de la plataforma cambia nombre, tipo (general o de sede), sedes, fecha de ingreso, puesto y área.
--  · quitar_administrador: el dueño lo deja de administrador (pasa a gestor, usuario gestor o usuario, con sus sedes); sigue en la empresa.
--    Cesar a un administrador sigue siendo cesar_vinculo (el dueño ya puede), que cierra sus sesiones.
--  · Roles adicionales (etiquetas, sin permisos) a administradores: el dueño y el administrador general de esa empresa
--    (a los administradores de sede, a los demás generales y a sí mismo).
-- No cambia la estructura de ninguna tabla: solo el rol, las sedes y los datos de un vínculo (queda en vinculos_historial).

-- ¿Puedo marcar roles adicionales a este vínculo? Como siempre (quien gestiona su cuenta), o el administrador general si es administrador.
create function app.puedo_etiquetar(p_vinculo uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select app.puedo_gestionar_vinculo(p_vinculo, 'personas.editar')
      or exists (select 1 from public.vinculos v
                 where v.id = p_vinculo and v.estado = 'activo' and v.rol in ('admin_empresa', 'admin_sede')
                   and v.empresa_id = app.mi_empresa() and coalesce((app.mi_vinculo_activo()).rol = 'admin_empresa', false));
$$;
revoke all on function app.puedo_etiquetar(uuid) from public, anon;
grant execute on function app.puedo_etiquetar(uuid) to authenticated;

create or replace function app.puedo_ver_etiquetas(p_vinculo uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.vinculos v where v.id = p_vinculo and v.persona_id = (select auth.uid()))
      or app.puedo_etiquetar(p_vinculo);
$$;

create or replace function public.dar_etiqueta(p_vinculo uuid, p_etiqueta text, p_detalle text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.vinculos;
begin
  select * into v from public.vinculos where id = p_vinculo;
  if v.id is null or v.estado <> 'activo' or not app.puedo_etiquetar(p_vinculo) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  if not (p_etiqueta in ('miembro_comite', 'brigadista', 'monitor_seguridad')
          or (p_etiqueta ~ '^r-[0-9a-f-]{36}$'
              and exists (select 1 from public.roles_adicionales r where 'r-' || r.id::text = p_etiqueta and r.empresa_id = v.empresa_id))) then
    raise exception 'Ese rol no existe en la empresa' using errcode = '22023';
  end if;
  insert into public.etiquetas_persona (vinculo_id, etiqueta, empresa_id, detalle, asignado_por)
  values (p_vinculo, p_etiqueta, v.empresa_id, null, (select auth.uid()))
  on conflict (vinculo_id, etiqueta) do update set asignado_por = excluded.asignado_por, asignado_en = now();
end $$;

create or replace function public.quitar_etiqueta(p_vinculo uuid, p_etiqueta text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not app.puedo_etiquetar(p_vinculo) then raise exception 'No autorizado' using errcode = '42501'; end if;
  delete from public.etiquetas_persona where vinculo_id = p_vinculo and etiqueta = p_etiqueta;
end $$;

-- Sedes de un vínculo: activas y de su empresa; sin repetidas.
create function app.revisar_sedes_de(p_empresa uuid, p_sedes uuid[]) returns uuid[] language plpgsql stable security definer set search_path = '' as $$
declare v uuid[] := coalesce((select array_agg(distinct s) from unnest(p_sedes) s where s is not null), '{}');
begin
  if cardinality(v) = 0 then raise exception 'Elige al menos una sede' using errcode = '22023'; end if;
  if exists (select 1 from unnest(v) s where not exists (select 1 from public.sedes where id = s and empresa_id = p_empresa and activa)) then
    raise exception 'Una de las sedes no es de la empresa o no está activa' using errcode = '22023';
  end if;
  return v;
end $$;
revoke all on function app.revisar_sedes_de(uuid, uuid[]) from public, anon, authenticated;

create function public.editar_administrador(p_vinculo uuid, p_datos jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.vinculos;
  v_rol text := coalesce(p_datos ->> 'rol', '');
  v_nombre text := btrim(regexp_replace(coalesce(p_datos ->> 'apellidos_nombres', ''), '\s+', ' ', 'g'));
  v_fecha date;
  v_sedes uuid[];
begin
  if not app.es_dueno_plataforma() then raise exception 'No autorizado' using errcode = '42501'; end if;
  select * into v from public.vinculos where id = p_vinculo for update;
  if v.id is null or v.estado <> 'activo' or v.rol not in ('admin_empresa', 'admin_sede') then
    raise exception 'Esa persona no es administrador activo de la empresa' using errcode = '22023';
  end if;
  if v_rol not in ('admin_empresa', 'admin_sede') then raise exception 'Elige administrador general o de sede' using errcode = '22023'; end if;
  if char_length(v_nombre) not between 3 and 200 then raise exception 'Escribe apellidos y nombres (3 a 200 caracteres)' using errcode = '22023'; end if;
  begin
    v_fecha := (p_datos ->> 'fecha_ingreso')::date;
  exception when others then v_fecha := null;
  end;
  if v_fecha is null then raise exception 'Fecha de ingreso no válida' using errcode = '22023'; end if;
  if v.rol = 'admin_empresa' and v_rol <> 'admin_empresa' and not app.hay_otro_admin_activo(v.empresa_id, v.id) then
    raise exception 'Es el único administrador general: crea o elige otro antes de pasarlo a administrador de sede' using errcode = '22023';
  end if;
  if v_rol = 'admin_sede' then
    v_sedes := app.revisar_sedes_de(v.empresa_id, array(select jsonb_array_elements_text(coalesce(p_datos -> 'sedes', '[]'))::uuid));
  end if;

  update public.personas set apellidos_nombres = v_nombre where id = v.persona_id;
  update public.vinculos set
    rol = v_rol,
    fecha_ingreso = v_fecha,
    puesto_id = nullif(p_datos ->> 'puesto_id', '')::uuid,
    unidad_id = nullif(p_datos ->> 'unidad_id', '')::uuid
  where id = v.id;
  delete from public.vinculos_sedes where vinculo_id = v.id;
  if v_rol = 'admin_sede' then
    insert into public.vinculos_sedes (vinculo_id, sede_id, empresa_id) select v.id, s, v.empresa_id from unnest(v_sedes) s;
  end if;
end $$;

create function public.quitar_administrador(p_vinculo uuid, p_rol text, p_sedes uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.vinculos; v_sedes uuid[];
begin
  if not app.es_dueno_plataforma() then raise exception 'No autorizado' using errcode = '42501'; end if;
  select * into v from public.vinculos where id = p_vinculo for update;
  if v.id is null or v.estado <> 'activo' or v.rol not in ('admin_empresa', 'admin_sede') then
    raise exception 'Esa persona no es administrador activo de la empresa' using errcode = '22023';
  end if;
  if p_rol is null or p_rol not in ('gestor', 'usuario_gestor', 'usuario') then
    raise exception 'Elige gestor, usuario gestor o usuario' using errcode = '22023';
  end if;
  if v.rol = 'admin_empresa' and not app.hay_otro_admin_activo(v.empresa_id, v.id) then
    raise exception 'Es el único administrador general: crea o elige otro antes de quitarle el rol' using errcode = '22023';
  end if;
  v_sedes := app.revisar_sedes_de(v.empresa_id, p_sedes);
  update public.vinculos set rol = p_rol where id = v.id;
  delete from public.vinculos_sedes where vinculo_id = v.id;
  insert into public.vinculos_sedes (vinculo_id, sede_id, empresa_id) select v.id, s, v.empresa_id from unnest(v_sedes) s;
end $$;

revoke all on function public.editar_administrador(uuid, jsonb), public.quitar_administrador(uuid, text, uuid[]) from public, anon;
grant execute on function public.editar_administrador(uuid, jsonb), public.quitar_administrador(uuid, text, uuid[]) to authenticated;
