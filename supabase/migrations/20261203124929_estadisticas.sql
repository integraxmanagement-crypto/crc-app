-- Estadísticas de SST (pedido del dueño, 03/12/2026), basadas en su Excel «ÍNDICES CORPORATIVOS».
--  · est_meses: la «1era parte», una fila por sede, año y mes (horas, accidentes, días perdidos, enfermedades, incidentes).
--  · est_trimestres: la «2da parte», textos por sede, año y trimestre (resultados, causas, conclusiones, responsable).
--  · est_config: el engranaje del administrador general (fórmula Perú / OSHA / ANSI y qué columnas se consideran).
--  · est_objetivos: objetivo por sede (o de la empresa), escrito por índice o como % de mejora sobre el año anterior.
--  · est_editores: gestores a los que el administrador (general o de la sede) da permiso para llenar una sede.
-- Llenan: administrador general, administradores de sede (sus sedes) y gestores con permiso. Los demás gestores solo ven.
-- Los índices se calculan en la app; aquí solo se guardan los datos. Avisos: mes anterior sin llenar y trimestre cerrado sin 2da parte.
-- No cambia tablas de empresas, sedes, vínculos, roles ni permisos.

create function pg_temp.parchar(p_funcion regprocedure, p_viejo text, p_nuevo text) returns void language plpgsql as $$
declare d text;
begin
  d := pg_get_functiondef(p_funcion);
  if position(p_viejo in d) = 0 then raise exception 'No se encontró el texto a cambiar en %: %', p_funcion, p_viejo; end if;
  execute replace(d, p_viejo, p_nuevo);
end $$;

create table public.est_config (
  empresa_id uuid primary key references public.empresas(id) on delete cascade,
  estandar text not null default 'peru' check (estandar in ('peru', 'osha', 'ansi')),
  columnas text[] not null default array['incapacitantes', 'mortales', 'dias_anteriores']
    check (columnas <@ array['leves', 'incapacitantes', 'mortales', 'hht_terceros', 'dias_anteriores']),
  actualizado_por uuid references public.personas(id),
  actualizado_en timestamptz not null default now()
);

create table public.est_meses (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  sede_id uuid not null references public.sedes(id) on delete cascade,
  anio int not null check (anio between 2000 and 2100),
  mes int not null check (mes between 1 and 12),
  hht_propias numeric(14, 2) not null default 0 check (hht_propias >= 0),
  hht_terceros numeric(14, 2) not null default 0 check (hht_terceros >= 0),
  leves int not null default 0 check (leves >= 0),
  incapacitantes int not null default 0 check (incapacitantes >= 0),
  mortales int not null default 0 check (mortales >= 0),
  dias_perdidos int not null default 0 check (dias_perdidos >= 0),
  dias_anteriores int not null default 0 check (dias_anteriores >= 0),
  enfermedades int not null default 0 check (enfermedades >= 0),
  expuestos int not null default 0 check (expuestos >= 0),
  cancer int not null default 0 check (cancer >= 0),
  incidentes int not null default 0 check (incidentes >= 0),
  incidentes_peligrosos int not null default 0 check (incidentes_peligrosos >= 0),
  transito int not null default 0 check (transito >= 0),
  actualizado_por uuid references public.personas(id),
  actualizado_en timestamptz not null default now(),
  unique (sede_id, anio, mes)
);
create index est_meses_empresa on public.est_meses (empresa_id, anio);

create table public.est_trimestres (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  sede_id uuid not null references public.sedes(id) on delete cascade,
  anio int not null check (anio between 2000 and 2100),
  trimestre int not null check (trimestre between 1 and 4),
  resultados text not null default '' check (length(resultados) <= 4000),
  causas text not null default '' check (length(causas) <= 4000),
  conclusiones text not null default '' check (length(conclusiones) <= 4000),
  responsable text not null default '' check (length(responsable) <= 200),
  cargo text not null default '' check (length(cargo) <= 200),
  fecha date,
  actualizado_por uuid references public.personas(id),
  actualizado_en timestamptz not null default now(),
  unique (sede_id, anio, trimestre)
);
create index est_trimestres_empresa on public.est_trimestres (empresa_id, anio);

-- sede_id null = objetivo de la empresa (si no hay, la app lo calcula de las sedes).
create table public.est_objetivos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  sede_id uuid references public.sedes(id) on delete cascade,
  anio int not null check (anio between 2000 and 2100),
  modo text not null check (modo in ('manual', 'porcentaje')),
  if_obj numeric(12, 2) check (if_obj >= 0),
  ig_obj numeric(12, 2) check (ig_obj >= 0),
  ia_obj numeric(12, 2) check (ia_obj >= 0),
  porcentaje numeric(5, 2) check (porcentaje between 0 and 100),
  actualizado_por uuid references public.personas(id),
  actualizado_en timestamptz not null default now(),
  check (modo = 'manual' or porcentaje is not null)
);
create unique index est_objetivos_uno on public.est_objetivos (empresa_id, coalesce(sede_id, '00000000-0000-0000-0000-000000000000'::uuid), anio);

create table public.est_editores (
  sede_id uuid not null references public.sedes(id) on delete cascade,
  persona_id uuid not null references public.personas(id) on delete cascade,
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  dado_por uuid references public.personas(id),
  dado_en timestamptz not null default now(),
  primary key (sede_id, persona_id)
);

alter table public.est_config enable row level security;
alter table public.est_meses enable row level security;
alter table public.est_trimestres enable row level security;
alter table public.est_objetivos enable row level security;
alter table public.est_editores enable row level security;

-- ¿Veo estadísticas? Administradores y gestores de la empresa (cada uno, sus sedes).
create function app.est_veo() returns boolean language sql stable security definer set search_path = '' as $$
  select app.es_dueno_plataforma() or coalesce((app.mi_vinculo_activo()).rol in ('admin_empresa', 'admin_sede', 'gestor'), false);
$$;

-- ¿Administro la sede? (general: todas las de su empresa; administrador de sede: las suyas)
create function app.est_administro(p_sede uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select app.puedo_sede(p_sede) and (app.es_dueno_plataforma() or coalesce((app.mi_vinculo_activo()).rol in ('admin_empresa', 'admin_sede'), false));
$$;

-- ¿Puedo llenar la sede? Sus administradores, o un gestor de esa sede con permiso.
create function app.est_lleno(p_sede uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select app.est_administro(p_sede)
      or (app.puedo_sede(p_sede) and coalesce((app.mi_vinculo_activo()).rol = 'gestor', false)
          and exists (select 1 from public.est_editores e where e.sede_id = p_sede and e.persona_id = (select auth.uid())));
$$;

revoke all on function app.est_veo(), app.est_administro(uuid), app.est_lleno(uuid) from public, anon;
grant execute on function app.est_veo(), app.est_administro(uuid), app.est_lleno(uuid) to authenticated;

create policy est_config_ver on public.est_config for select to authenticated
  using ((select app.est_veo()) and (empresa_id = (select app.mi_empresa()) or (select app.es_dueno_plataforma())));
create policy est_meses_ver on public.est_meses for select to authenticated
  using ((select app.est_veo()) and sede_id in (select app.mis_sedes_visibles()));
create policy est_trimestres_ver on public.est_trimestres for select to authenticated
  using ((select app.est_veo()) and sede_id in (select app.mis_sedes_visibles()));
create policy est_objetivos_ver on public.est_objetivos for select to authenticated
  using ((select app.est_veo()) and (empresa_id = (select app.mi_empresa()) or (select app.es_dueno_plataforma()))
         and (sede_id is null or sede_id in (select app.mis_sedes_visibles())));
create policy est_editores_ver on public.est_editores for select to authenticated
  using ((select app.est_veo()) and sede_id in (select app.mis_sedes_visibles()));

-- Mi acceso: qué sedes puedo llenar y administrar, y si tengo el engranaje general.
create function public.est_mi_acceso() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    've', app.est_veo(),
    'general', app.est_veo() and app.soy_general(),
    'llenar', coalesce((select jsonb_agg(s) from app.mis_sedes_visibles() s where app.est_lleno(s)), '[]'),
    'administrar', coalesce((select jsonb_agg(s) from app.mis_sedes_visibles() s where app.est_administro(s)), '[]'));
$$;

create function app.est_empresa_de(p_sede uuid) returns uuid language sql stable security definer set search_path = '' as $$
  select empresa_id from public.sedes where id = p_sede;
$$;
revoke all on function app.est_empresa_de(uuid) from public, anon;

create function app.est_entero(p jsonb, k text) returns int language plpgsql immutable set search_path = '' as $$
declare v numeric;
begin
  v := coalesce(nullif(p ->> k, '')::numeric, 0);
  if v < 0 or v <> trunc(v) or v > 100000000 then raise exception 'El dato «%» debe ser un número entero de 0 o más', k using errcode = '22023'; end if;
  return v::int;
exception when invalid_text_representation then raise exception 'El dato «%» no es un número', k using errcode = '22023';
end $$;

create function public.est_guardar_mes(p_sede uuid, p_anio int, p_mes int, p_datos jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare h1 numeric; h2 numeric;
begin
  if not app.est_lleno(p_sede) then raise exception 'No puedes llenar las estadísticas de esta sede' using errcode = '42501'; end if;
  if p_anio is null or p_mes is null or p_mes not between 1 and 12 or p_anio not between 2000 and 2100 then
    raise exception 'Mes o año no válido' using errcode = '22023'; end if;
  if make_date(p_anio, p_mes, 1) > (now() at time zone 'America/Lima')::date then
    raise exception 'No se puede llenar un mes que todavía no empieza' using errcode = '22023'; end if;
  begin
    h1 := coalesce(nullif(p_datos ->> 'hht_propias', '')::numeric, 0);
    h2 := coalesce(nullif(p_datos ->> 'hht_terceros', '')::numeric, 0);
  exception when invalid_text_representation then raise exception 'Las horas deben ser un número' using errcode = '22023';
  end;
  if h1 < 0 or h2 < 0 or h1 > 1e12 or h2 > 1e12 then raise exception 'Las horas deben ser 0 o más' using errcode = '22023'; end if;
  insert into public.est_meses as m (empresa_id, sede_id, anio, mes, hht_propias, hht_terceros, leves, incapacitantes, mortales,
    dias_perdidos, dias_anteriores, enfermedades, expuestos, cancer, incidentes, incidentes_peligrosos, transito, actualizado_por)
  values (app.est_empresa_de(p_sede), p_sede, p_anio, p_mes, round(h1, 2), round(h2, 2),
    app.est_entero(p_datos, 'leves'), app.est_entero(p_datos, 'incapacitantes'), app.est_entero(p_datos, 'mortales'),
    app.est_entero(p_datos, 'dias_perdidos'), app.est_entero(p_datos, 'dias_anteriores'), app.est_entero(p_datos, 'enfermedades'),
    app.est_entero(p_datos, 'expuestos'), app.est_entero(p_datos, 'cancer'), app.est_entero(p_datos, 'incidentes'),
    app.est_entero(p_datos, 'incidentes_peligrosos'), app.est_entero(p_datos, 'transito'), (select auth.uid()))
  on conflict (sede_id, anio, mes) do update set
    hht_propias = excluded.hht_propias, hht_terceros = excluded.hht_terceros, leves = excluded.leves,
    incapacitantes = excluded.incapacitantes, mortales = excluded.mortales, dias_perdidos = excluded.dias_perdidos,
    dias_anteriores = excluded.dias_anteriores, enfermedades = excluded.enfermedades, expuestos = excluded.expuestos,
    cancer = excluded.cancer, incidentes = excluded.incidentes, incidentes_peligrosos = excluded.incidentes_peligrosos,
    transito = excluded.transito, actualizado_por = excluded.actualizado_por, actualizado_en = now();
end $$;

create function public.est_borrar_mes(p_sede uuid, p_anio int, p_mes int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not app.est_lleno(p_sede) then raise exception 'No puedes llenar las estadísticas de esta sede' using errcode = '42501'; end if;
  delete from public.est_meses where sede_id = p_sede and anio = p_anio and mes = p_mes;
end $$;

create function public.est_guardar_trimestre(p_sede uuid, p_anio int, p_trimestre int, p_datos jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare f date;
begin
  if not app.est_lleno(p_sede) then raise exception 'No puedes llenar las estadísticas de esta sede' using errcode = '42501'; end if;
  if p_trimestre is null or p_trimestre not between 1 and 4 or p_anio is null or p_anio not between 2000 and 2100 then
    raise exception 'Trimestre o año no válido' using errcode = '22023'; end if;
  begin f := nullif(p_datos ->> 'fecha', '')::date;
  exception when others then raise exception 'La fecha no es válida' using errcode = '22023';
  end;
  insert into public.est_trimestres as t (empresa_id, sede_id, anio, trimestre, resultados, causas, conclusiones, responsable, cargo, fecha, actualizado_por)
  values (app.est_empresa_de(p_sede), p_sede, p_anio, p_trimestre,
    left(trim(coalesce(p_datos ->> 'resultados', '')), 4000), left(trim(coalesce(p_datos ->> 'causas', '')), 4000),
    left(trim(coalesce(p_datos ->> 'conclusiones', '')), 4000), left(trim(coalesce(p_datos ->> 'responsable', '')), 200),
    left(trim(coalesce(p_datos ->> 'cargo', '')), 200), f, (select auth.uid()))
  on conflict (sede_id, anio, trimestre) do update set
    resultados = excluded.resultados, causas = excluded.causas, conclusiones = excluded.conclusiones,
    responsable = excluded.responsable, cargo = excluded.cargo, fecha = excluded.fecha,
    actualizado_por = excluded.actualizado_por, actualizado_en = now();
end $$;

-- Engranaje: solo el administrador general.
create function public.est_guardar_config(p_estandar text, p_columnas text[]) returns void
language plpgsql security definer set search_path = '' as $$
declare e uuid := app.mi_empresa();
begin
  if e is null or not app.soy_general() or not app.est_veo() then
    raise exception 'Solo el administrador general configura las estadísticas' using errcode = '42501'; end if;
  if p_estandar not in ('peru', 'osha', 'ansi') then raise exception 'Fórmula no válida' using errcode = '22023'; end if;
  if p_columnas is null or not (p_columnas <@ array['leves', 'incapacitantes', 'mortales', 'hht_terceros', 'dias_anteriores']) then
    raise exception 'Columna no válida' using errcode = '22023'; end if;
  if not (p_columnas && array['leves', 'incapacitantes', 'mortales']) then
    raise exception 'Elige al menos un tipo de accidente para el índice de frecuencia' using errcode = '22023'; end if;
  insert into public.est_config (empresa_id, estandar, columnas, actualizado_por)
  values (e, p_estandar, (select coalesce(array_agg(distinct c order by c), '{}') from unnest(p_columnas) c), (select auth.uid()))
  on conflict (empresa_id) do update set estandar = excluded.estandar, columnas = excluded.columnas,
    actualizado_por = excluded.actualizado_por, actualizado_en = now();
end $$;

-- Objetivo: el general para la empresa y cualquier sede; el administrador de sede para las suyas. p_sede null = la empresa.
-- p_datos: { modo: 'manual'|'porcentaje'|'ninguno', if, ig, ia, porcentaje }. 'ninguno' borra el objetivo.
create function public.est_guardar_objetivo(p_sede uuid, p_anio int, p_datos jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare e uuid; m text := p_datos ->> 'modo'; n numeric; vi numeric; vg numeric; va numeric;
begin
  if p_sede is null then
    if not app.soy_general() or not app.est_veo() then raise exception 'Solo el administrador general fija el objetivo de la empresa' using errcode = '42501'; end if;
    e := app.mi_empresa();
  else
    if not app.est_administro(p_sede) then raise exception 'No puedes fijar el objetivo de esta sede' using errcode = '42501'; end if;
    e := app.est_empresa_de(p_sede);
  end if;
  if p_anio is null or p_anio not between 2000 and 2100 then raise exception 'Año no válido' using errcode = '22023'; end if;
  if m = 'ninguno' then
    delete from public.est_objetivos o where o.empresa_id = e and o.sede_id is not distinct from p_sede and o.anio = p_anio;
    return;
  end if;
  if m not in ('manual', 'porcentaje') then raise exception 'Forma de objetivo no válida' using errcode = '22023'; end if;
  begin
    n := nullif(p_datos ->> 'porcentaje', '')::numeric;
    vi := nullif(p_datos ->> 'if', '')::numeric; vg := nullif(p_datos ->> 'ig', '')::numeric; va := nullif(p_datos ->> 'ia', '')::numeric;
  exception when invalid_text_representation then raise exception 'Los objetivos deben ser números' using errcode = '22023';
  end;
  if m = 'porcentaje' and (n is null or n < 0 or n > 100) then raise exception 'El porcentaje debe estar entre 0 y 100' using errcode = '22023'; end if;
  if m = 'manual' and (coalesce(vi, 0) < 0 or coalesce(vg, 0) < 0 or coalesce(va, 0) < 0) then raise exception 'Los objetivos deben ser 0 o más' using errcode = '22023'; end if;
  if m = 'manual' and vi is null and vg is null and va is null then raise exception 'Escribe al menos un objetivo' using errcode = '22023'; end if;
  delete from public.est_objetivos o where o.empresa_id = e and o.sede_id is not distinct from p_sede and o.anio = p_anio;
  insert into public.est_objetivos (empresa_id, sede_id, anio, modo, if_obj, ig_obj, ia_obj, porcentaje, actualizado_por)
  values (e, p_sede, p_anio, m, case when m = 'manual' then vi end, case when m = 'manual' then vg end,
    case when m = 'manual' then va end, case when m = 'porcentaje' then n end, (select auth.uid()));
end $$;

-- Permiso de llenar para un gestor de la sede (lo dan el general o el administrador de esa sede).
create function public.est_dar_edicion(p_sede uuid, p_persona uuid, p_puede boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not app.est_administro(p_sede) then raise exception 'No puedes dar permisos en esta sede' using errcode = '42501'; end if;
  if not p_puede then
    delete from public.est_editores where sede_id = p_sede and persona_id = p_persona;
    return;
  end if;
  if not exists (select 1 from public.vinculos v where v.persona_id = p_persona and v.estado = 'activo' and v.rol = 'gestor'
                 and v.empresa_id = app.est_empresa_de(p_sede)
                 and exists (select 1 from public.vinculos_sedes vs where vs.vinculo_id = v.id and vs.sede_id = p_sede)) then
    raise exception 'Solo se puede dar permiso a un gestor de esa sede' using errcode = '22023';
  end if;
  insert into public.est_editores (sede_id, persona_id, empresa_id, dado_por)
  values (p_sede, p_persona, app.est_empresa_de(p_sede), (select auth.uid())) on conflict do nothing;
end $$;

-- Gestores de una sede (para el engranaje de permisos), con si ya pueden llenar.
create function public.est_gestores(p_sede uuid) returns table (persona_id uuid, nombre text, puede boolean)
language sql stable security definer set search_path = '' as $$
  select p.id, p.apellidos_nombres,
         exists (select 1 from public.est_editores e where e.sede_id = p_sede and e.persona_id = p.id)
  from public.vinculos v join public.personas p on p.id = v.persona_id
  where app.est_administro(p_sede) and v.estado = 'activo' and v.rol = 'gestor' and v.empresa_id = app.est_empresa_de(p_sede)
    and exists (select 1 from public.vinculos_sedes vs where vs.vinculo_id = v.id and vs.sede_id = p_sede)
  order by 2;
$$;

-- Avisos: por cada sede que puedo llenar, el mes anterior sin llenar y el último trimestre cerrado sin 2da parte.
-- (Hoy menos 3 meses cae en el último trimestre cerrado.) Solo avisa cuando la empresa ya empezó a usar Estadísticas
-- (alguna de sus sedes tiene un mes llenado), para no avisar a empresas que todavía no la usan.
create function app.est_pendientes() returns jsonb language sql stable security definer set search_path = '' as $$
  with hoy as (select (now() at time zone 'America/Lima')::date as d),
  ant as (select extract(year from d - interval '1 month')::int as a, extract(month from d - interval '1 month')::int as m,
                 extract(year from d - interval '3 month')::int as ta, ((extract(month from d - interval '3 month')::int - 1) / 3 + 1) as tq
          from hoy),
  sedes as (select s from app.mis_sedes_visibles() s where app.est_veo() and app.est_lleno(s)
            and exists (select 1 from public.est_meses x where x.empresa_id = app.est_empresa_de(s)))
  select jsonb_build_object(
    'estadisticas_meses', (select count(*) from sedes, ant where not exists
        (select 1 from public.est_meses x where x.sede_id = sedes.s and x.anio = ant.a and x.mes = ant.m)),
    'estadisticas_trimestres', (select count(*) from sedes, ant where not exists
        (select 1 from public.est_trimestres t where t.sede_id = sedes.s and t.anio = ant.ta
           and t.trimestre = ant.tq
           and (t.resultados <> '' or t.conclusiones <> ''))));
$$;
revoke all on function app.est_pendientes() from public, anon;
grant execute on function app.est_pendientes() to authenticated;

select pg_temp.parchar('public.mis_avisos()'::regprocedure,
  E'lanzado_en > now() - interval ''7 days''))\n  from yo;',
  E'lanzado_en > now() - interval ''7 days'')) || app.est_pendientes()\n  from yo;');

revoke all on function public.est_mi_acceso(), public.est_guardar_mes(uuid, int, int, jsonb), public.est_borrar_mes(uuid, int, int),
  public.est_guardar_trimestre(uuid, int, int, jsonb), public.est_guardar_config(text, text[]), public.est_guardar_objetivo(uuid, int, jsonb),
  public.est_dar_edicion(uuid, uuid, boolean), public.est_gestores(uuid), app.est_entero(jsonb, text) from public, anon;
grant execute on function public.est_mi_acceso(), public.est_guardar_mes(uuid, int, int, jsonb), public.est_borrar_mes(uuid, int, int),
  public.est_guardar_trimestre(uuid, int, int, jsonb), public.est_guardar_config(text, text[]), public.est_guardar_objetivo(uuid, int, jsonb),
  public.est_dar_edicion(uuid, uuid, boolean), public.est_gestores(uuid), app.est_entero(jsonb, text) to authenticated;
