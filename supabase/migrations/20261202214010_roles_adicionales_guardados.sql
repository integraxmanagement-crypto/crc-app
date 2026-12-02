-- Roles adicionales guardados por empresa (pedido del dueño, 02/12/2026).
-- Antes, un rol propio se escribía como «Otro» y quedaba pegado a UNA persona (y cada persona solo podía tener un «Otro»).
-- Ahora cada rol nuevo se guarda en la lista de la empresa (roles_adicionales) y se puede marcar a cualquier persona.
-- En etiquetas_persona, un rol propio se guarda como «r-<id del rol>». Los «Otro» que ya existían pasan a la lista.
-- Siguen siendo etiquetas informativas: no dan ningún permiso. No toca la tabla «roles» ni «permisos».

create table public.roles_adicionales (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  nombre text not null check (char_length(btrim(nombre)) between 3 and 60),
  creado_por uuid references public.personas (id) on delete set null,
  creado_en timestamptz not null default now()
);
create unique index roles_adicionales_nombre on public.roles_adicionales (empresa_id, lower(btrim(nombre)));

alter table public.roles_adicionales enable row level security;
create policy "Roles adicionales: los de mi empresa" on public.roles_adicionales for select to authenticated
  using (empresa_id = (select app.mi_empresa()) or (select app.es_dueno_plataforma()));
revoke all on public.roles_adicionales from anon, public, authenticated;
grant select on public.roles_adicionales to authenticated;

-- Los «Otro» de siempre pasan a la lista de su empresa.
insert into public.roles_adicionales (empresa_id, nombre, creado_por)
select distinct on (e.empresa_id, lower(btrim(e.detalle))) e.empresa_id, btrim(e.detalle), e.asignado_por
from public.etiquetas_persona e
where e.etiqueta = 'otro'
order by e.empresa_id, lower(btrim(e.detalle)), e.asignado_en;

alter table public.etiquetas_persona drop constraint etiquetas_persona_check;
alter table public.etiquetas_persona drop constraint etiquetas_persona_etiqueta_check;

update public.etiquetas_persona e set etiqueta = 'r-' || r.id::text, detalle = null
from public.roles_adicionales r
where e.etiqueta = 'otro' and r.empresa_id = e.empresa_id and lower(btrim(r.nombre)) = lower(btrim(e.detalle));

alter table public.etiquetas_persona add constraint etiquetas_persona_etiqueta_check check (
  etiqueta in ('miembro_comite', 'brigadista', 'monitor_seguridad')
  or etiqueta ~ '^r-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
);
alter table public.etiquetas_persona add constraint etiquetas_persona_sin_detalle check (detalle is null);

-- Si se borra un rol de la lista, se quita de las personas.
create function app.al_borrar_rol_adicional() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.etiquetas_persona where etiqueta = 'r-' || old.id::text;
  return old;
end $$;
create trigger roles_adicionales_quitar_de_personas after delete on public.roles_adicionales
  for each row execute function app.al_borrar_rol_adicional();

-- Crear un rol nuevo en la lista de la empresa (si ya existe con ese nombre, se devuelve el que hay).
-- Puede quien edita personas en esa empresa, o el dueño de la plataforma.
create function public.crear_rol_adicional(p_empresa uuid, p_nombre text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_nombre text := btrim(regexp_replace(coalesce(p_nombre, ''), '\s+', ' ', 'g')); v_id uuid;
begin
  if not (app.es_dueno_plataforma() or (p_empresa = app.mi_empresa() and app.tengo_permiso('personas.editar'))) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  if char_length(v_nombre) not between 3 and 60 then
    raise exception 'El nombre del rol debe tener entre 3 y 60 letras' using errcode = '22023';
  end if;
  if lower(v_nombre) in ('miembro de comité de sst', 'miembro de comite de sst', 'brigadista', 'monitor de seguridad') then
    raise exception 'Ese rol ya está en la lista' using errcode = '22023';
  end if;
  select id into v_id from public.roles_adicionales where empresa_id = p_empresa and lower(btrim(nombre)) = lower(v_nombre);
  if v_id is null then
    insert into public.roles_adicionales (empresa_id, nombre, creado_por) values (p_empresa, v_nombre, (select auth.uid()))
    on conflict do nothing returning id into v_id;
    if v_id is null then
      select id into v_id from public.roles_adicionales where empresa_id = p_empresa and lower(btrim(nombre)) = lower(v_nombre);
    end if;
  end if;
  return v_id;
end $$;

-- Marcar un rol a una persona: los tres de siempre o uno de la lista de SU empresa.
create or replace function public.dar_etiqueta(p_vinculo uuid, p_etiqueta text, p_detalle text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.vinculos;
begin
  select * into v from public.vinculos where id = p_vinculo;
  if v.id is null or v.estado <> 'activo' or not app.puedo_gestionar_vinculo(p_vinculo, 'personas.editar') then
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

revoke all on function app.al_borrar_rol_adicional() from public, anon, authenticated;
revoke all on function public.crear_rol_adicional(uuid, text) from public, anon;
grant execute on function public.crear_rol_adicional(uuid, text) to authenticated;
