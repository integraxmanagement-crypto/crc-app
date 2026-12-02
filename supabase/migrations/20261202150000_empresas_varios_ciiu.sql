-- Una empresa puede tener varias actividades económicas (CIIU), p. ej. 4690 / 4773.
-- La primera de la lista es la principal y se sigue guardando en empresas.ciiu_codigo,
-- así lo que ya lee ese campo (formatos, lista de empresas) no cambia.

create table public.empresas_ciiu (
  empresa_id uuid not null references public.empresas (id) on delete restrict,
  ciiu_codigo text not null references public.catalogo_ciiu (codigo),
  orden smallint not null check (orden between 1 and 10),
  primary key (empresa_id, ciiu_codigo),
  unique (empresa_id, orden) deferrable initially deferred
);
comment on table public.empresas_ciiu is 'Actividades económicas (CIIU) de cada empresa. orden = 1 es la principal (la misma de empresas.ciiu_codigo).';

alter table public.empresas_ciiu enable row level security;
revoke all on public.empresas_ciiu from anon, authenticated;
grant select on public.empresas_ciiu to authenticated;
create policy "Ver CIIU de mi empresa" on public.empresas_ciiu for select to authenticated
using ((select app.es_dueno_plataforma()) or empresa_id = (select app.mi_empresa()));

-- Las empresas que ya existen pasan con su CIIU actual como principal.
insert into public.empresas_ciiu (empresa_id, ciiu_codigo, orden)
select id, ciiu_codigo, 1 from public.empresas where ciiu_codigo is not null;

-- Lista de códigos de la ficha: «ciiu_codigos» (arreglo); si no viene, el «ciiu_codigo» de siempre.
create function app.ciiu_lista(d jsonb) returns text[]
language plpgsql immutable set search_path = '' as $$
declare r text[];
begin
  if jsonb_typeof(d -> 'ciiu_codigos') = 'array' then
    select array_agg(c order by o) into r from (
      select distinct on (c) c, o from (
        select nullif(trim(v), '') as c, o from jsonb_array_elements_text(d -> 'ciiu_codigos') with ordinality as t(v, o)
      ) x where c is not null order by c, o
    ) y;
  end if;
  if r is null and app.texto(d, 'ciiu_codigo') is not null then r := array[app.texto(d, 'ciiu_codigo')]; end if;
  return r;
end $$;

create or replace function app.validar_ficha(d jsonb) returns void
language plpgsql stable set search_path = '' as $$
declare lista text[] := app.ciiu_lista(d);
begin
  if not app.ruc_valido(app.texto(d, 'ruc')) then
    raise exception 'El RUC no es válido: revisa los 11 dígitos' using errcode = '22023';
  end if;
  if app.texto(d, 'razon_social') is null or app.texto(d, 'domicilio_direccion') is null
     or app.texto(d, 'domicilio_distrito') is null or app.texto(d, 'domicilio_provincia') is null
     or app.texto(d, 'domicilio_departamento') is null or lista is null
     or app.texto(d, 'actividad_texto') is null then
    raise exception 'Faltan datos de la ficha: razón social, domicilio legal completo, CIIU y texto de la actividad' using errcode = '22023';
  end if;
  if array_length(lista, 1) > 10 then
    raise exception 'Una empresa puede tener hasta 10 códigos CIIU' using errcode = '22023';
  end if;
  if (select count(*) from public.catalogo_ciiu where codigo = any (lista) and seleccionable) <> array_length(lista, 1) then
    raise exception 'El código CIIU no está en el catálogo oficial' using errcode = '22023';
  end if;
end $$;

-- Guarda la lista de CIIU de la empresa (la primera es la principal).
create function app.guardar_ciiu(p_empresa uuid, d jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare lista text[] := app.ciiu_lista(d);
begin
  delete from public.empresas_ciiu where empresa_id = p_empresa;
  insert into public.empresas_ciiu (empresa_id, ciiu_codigo, orden)
  select p_empresa, c, o::smallint from unnest(lista) with ordinality as t(c, o);
  update public.empresas set ciiu_codigo = lista[1] where id = p_empresa;
end $$;
revoke all on function app.guardar_ciiu(uuid, jsonb) from public, anon, authenticated;

create or replace function public.crear_empresa(p_ficha jsonb, p_sede jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform app.exigir_dueno();
  perform app.validar_ficha(p_ficha);
  if exists (select 1 from public.empresas where ruc = app.texto(p_ficha, 'ruc')) then
    raise exception 'Ya existe una empresa con ese RUC' using errcode = '23505';
  end if;
  insert into public.empresas (ruc, razon_social, nombre_comercial, domicilio_direccion, domicilio_distrito,
    domicilio_provincia, domicilio_departamento, ciiu_codigo, actividad_texto, plan, es_prueba, creado_por, actualizado_por)
  values (app.texto(p_ficha, 'ruc'), app.texto(p_ficha, 'razon_social'), app.texto(p_ficha, 'nombre_comercial'),
    app.texto(p_ficha, 'domicilio_direccion'), upper(app.texto(p_ficha, 'domicilio_distrito')),
    upper(app.texto(p_ficha, 'domicilio_provincia')), upper(app.texto(p_ficha, 'domicilio_departamento')),
    (app.ciiu_lista(p_ficha))[1], app.texto(p_ficha, 'actividad_texto'),
    coalesce(app.texto(p_ficha, 'plan'), 'gratuito'), coalesce((p_ficha ->> 'es_prueba')::boolean, false),
    (select auth.uid()), (select auth.uid()))
  returning id into v_id;
  perform app.guardar_ciiu(v_id, p_ficha);
  perform public.guardar_sede(v_id, null, p_sede);
  return v_id;
end $$;

create or replace function public.actualizar_empresa(p_empresa uuid, p_ficha jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.exigir_dueno();
  perform app.validar_ficha(p_ficha);
  if exists (select 1 from public.empresas where ruc = app.texto(p_ficha, 'ruc') and id <> p_empresa) then
    raise exception 'Ya existe otra empresa con ese RUC' using errcode = '23505';
  end if;
  update public.empresas set
    ruc = app.texto(p_ficha, 'ruc'), razon_social = app.texto(p_ficha, 'razon_social'),
    nombre_comercial = app.texto(p_ficha, 'nombre_comercial'),
    domicilio_direccion = app.texto(p_ficha, 'domicilio_direccion'),
    domicilio_distrito = upper(app.texto(p_ficha, 'domicilio_distrito')),
    domicilio_provincia = upper(app.texto(p_ficha, 'domicilio_provincia')),
    domicilio_departamento = upper(app.texto(p_ficha, 'domicilio_departamento')),
    ciiu_codigo = (app.ciiu_lista(p_ficha))[1], actividad_texto = app.texto(p_ficha, 'actividad_texto'),
    plan = coalesce(app.texto(p_ficha, 'plan'), plan),
    es_prueba = coalesce((p_ficha ->> 'es_prueba')::boolean, es_prueba),
    actualizado_en = now(), actualizado_por = (select auth.uid())
  where id = p_empresa;
  if not found then raise exception 'No autorizado' using errcode = '42501'; end if;
  perform app.guardar_ciiu(p_empresa, p_ficha);
end $$;
