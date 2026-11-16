-- Aceptación de los términos y condiciones y de la política de privacidad (punto 5, decisión del dueño, 16/11/2026).
-- Queda registrado QUIÉN aceptó, QUÉ versión de los textos y CUÁNDO (la hora la pone el servidor).
-- Nadie escribe directo en estas tablas: la aceptación entra solo por la acción aceptar_terminos(), y no se puede cambiar ni borrar.
-- No cambia tablas existentes.

-- Versiones de los textos. La vigente es la más reciente; al publicar una versión nueva, todos vuelven a aceptar.
create table public.terminos_versiones (
  version text primary key check (version ~ '^[0-9a-z.-]{3,40}$'),
  publicada_en timestamptz not null default now(),
  nota text
);
alter table public.terminos_versiones enable row level security;
create policy "Versiones de términos: visibles con sesión" on public.terminos_versiones for select to authenticated using (true);
revoke all on public.terminos_versiones from anon, authenticated;
grant select on public.terminos_versiones to authenticated;

-- Aceptaciones: una fila por persona y versión.
create table public.terminos_aceptaciones (
  id bigint generated always as identity primary key,
  persona_id uuid not null references public.personas (id),
  version text not null references public.terminos_versiones (version),
  aceptado_en timestamptz not null default now(),
  unique (persona_id, version)
);
alter table public.terminos_aceptaciones enable row level security;
-- Cada quien ve las suyas; el dueño de la plataforma, todas (para responder ante un reclamo).
create policy "Aceptaciones: las mías o el dueño" on public.terminos_aceptaciones for select to authenticated using (
  persona_id = (select auth.uid()) or (select app.es_dueno_plataforma()));
revoke all on public.terminos_aceptaciones from anon, authenticated;
grant select on public.terminos_aceptaciones to authenticated;

-- Versión vigente de los textos.
create function app.terminos_vigentes() returns text
language sql stable security definer set search_path = '' as $$
  select version from public.terminos_versiones order by publicada_en desc, version desc limit 1;
$$;
revoke all on function app.terminos_vigentes() from public, anon;
grant execute on function app.terminos_vigentes() to authenticated;

-- Aceptar: solo la versión vigente y solo a nombre de quien tiene la sesión. Aceptar dos veces no duplica ni cambia la fecha.
create function public.aceptar_terminos(p_version text) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare yo uuid := (select auth.uid()); cuando timestamptz;
begin
  if yo is null or not exists (select 1 from public.personas where id = yo) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  if p_version is distinct from app.terminos_vigentes() then
    raise exception 'Los términos cambiaron. Actualiza la app y vuelve a leerlos.' using errcode = '22023';
  end if;
  insert into public.terminos_aceptaciones (persona_id, version) values (yo, p_version)
  on conflict (persona_id, version) do nothing;
  select aceptado_en into cuando from public.terminos_aceptaciones where persona_id = yo and version = p_version;
  return cuando;
end $$;
revoke all on function public.aceptar_terminos(text) from public, anon;
grant execute on function public.aceptar_terminos(text) to authenticated;

-- El perfil dice además qué versión rige y si esta persona ya la aceptó (y cuándo).
create or replace function public.mi_perfil() returns jsonb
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
    'permisos', to_jsonb(public.mis_permisos()),
    'terminos_version', (select app.terminos_vigentes()),
    'terminos_aceptados_en', (select a.aceptado_en from public.terminos_aceptaciones a
                              where a.persona_id = p.id and a.version = (select app.terminos_vigentes())))
  from p;
$$;

-- Primera versión: BORRADOR, pendiente de la revisión del abogado.
insert into public.terminos_versiones (version, nota) values ('2026-11-16-borrador', 'Borrador inicial, pendiente de revisión legal');
