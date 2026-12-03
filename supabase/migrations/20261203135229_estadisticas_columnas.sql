-- Estadísticas: columnas opcionales y columnas propias (pedido del dueño, 03/12/2026). Valen para toda la empresa; solo el
-- administrador general las cambia (engranaje).
--  · est_config.ocultas: columnas del Excel que la empresa no usa (horas de terceros, leves, días de años anteriores, enfermedades
--    ocupacionales, incidentes, incidentes peligrosos, accidentes de tránsito). Una columna oculta no se pide ni cuenta en los índices.
--    Las horas propias, los incapacitantes, los mortales y los días perdidos del mes siempre van (son la base de los índices).
--  · est_columnas: columnas propias de la empresa, de texto o de número; las de número «suman mes a mes» (se muestra el acumulado)
--    o son «solo de referencia» (el valor de cada mes). No cambian los índices. Quitar una la oculta sin borrar lo llenado.
--  · est_meses.extra: lo llenado en las columnas propias, { "<id de la columna>": valor }.
-- Solo cambia tablas de estadísticas.

create function pg_temp.parchar(p_funcion regprocedure, p_viejo text, p_nuevo text) returns void language plpgsql as $$
declare d text;
begin
  d := pg_get_functiondef(p_funcion);
  if position(p_viejo in d) = 0 then raise exception 'No se encontró el texto a cambiar en %: %', p_funcion, p_viejo; end if;
  execute replace(d, p_viejo, p_nuevo);
end $$;

alter table public.est_config add column ocultas text[] not null default '{}'
  check (ocultas <@ array['hht_terceros', 'leves', 'dias_anteriores', 'enfermedades', 'incidentes', 'incidentes_peligrosos', 'transito']);

create table public.est_columnas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  nombre text not null check (length(trim(nombre)) between 1 and 60),
  tipo text not null check (tipo in ('texto', 'numero')),
  acumula boolean not null default false,
  activa boolean not null default true,
  orden int not null default 0,
  creado_por uuid references public.personas(id),
  creado_en timestamptz not null default now(),
  check (tipo = 'numero' or not acumula)
);
create index est_columnas_empresa on public.est_columnas (empresa_id, orden);
create unique index est_columnas_nombre on public.est_columnas (empresa_id, lower(trim(nombre)));
alter table public.est_columnas enable row level security;
create policy est_columnas_ver on public.est_columnas for select to authenticated
  using ((select app.est_veo()) and (empresa_id = (select app.mi_empresa()) or (select app.es_dueno_plataforma())));

alter table public.est_meses add column extra jsonb not null default '{}' check (jsonb_typeof(extra) = 'object');

-- Columnas del Excel que se ocultan (solo el administrador general).
create function public.est_guardar_ocultas(p_ocultas text[]) returns void
language plpgsql security definer set search_path = '' as $$
declare e uuid := app.mi_empresa();
begin
  if e is null or not app.soy_general() or not app.est_veo() then
    raise exception 'Solo el administrador general configura las estadísticas' using errcode = '42501'; end if;
  if p_ocultas is null or not (p_ocultas <@ array['hht_terceros', 'leves', 'dias_anteriores', 'enfermedades', 'incidentes', 'incidentes_peligrosos', 'transito']) then
    raise exception 'Esa columna no se puede ocultar' using errcode = '22023'; end if;
  insert into public.est_config (empresa_id, ocultas, actualizado_por)
  values (e, (select coalesce(array_agg(distinct c order by c), '{}') from unnest(p_ocultas) c), (select auth.uid()))
  on conflict (empresa_id) do update set ocultas = excluded.ocultas, actualizado_por = excluded.actualizado_por, actualizado_en = now();
end $$;

-- Crear o cambiar una columna propia (solo el administrador general). p_id null = nueva. El tipo no cambia después de creada.
create function public.est_guardar_columna(p_id uuid, p_nombre text, p_tipo text, p_acumula boolean, p_activa boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare e uuid := app.mi_empresa(); v_id uuid; n text := trim(coalesce(p_nombre, ''));
begin
  if e is null or not app.soy_general() or not app.est_veo() then
    raise exception 'Solo el administrador general configura las estadísticas' using errcode = '42501'; end if;
  if length(n) not between 1 and 60 then raise exception 'El nombre de la columna debe tener entre 1 y 60 caracteres' using errcode = '22023'; end if;
  if exists (select 1 from public.est_columnas c where c.empresa_id = e and lower(trim(c.nombre)) = lower(n) and c.id is distinct from p_id) then
    raise exception 'Ya hay una columna con ese nombre' using errcode = '22023'; end if;
  if p_id is null then
    if p_tipo not in ('texto', 'numero') then raise exception 'Tipo de columna no válido' using errcode = '22023'; end if;
    if (select count(*) from public.est_columnas c where c.empresa_id = e) >= 20 then
      raise exception 'Se pueden crear hasta 20 columnas propias' using errcode = '22023'; end if;
    insert into public.est_columnas (empresa_id, nombre, tipo, acumula, activa, orden, creado_por)
    values (e, n, p_tipo, p_tipo = 'numero' and coalesce(p_acumula, false), coalesce(p_activa, true),
            coalesce((select max(orden) + 1 from public.est_columnas c where c.empresa_id = e), 1), (select auth.uid()))
    returning id into v_id;
  else
    update public.est_columnas c set nombre = n, acumula = c.tipo = 'numero' and coalesce(p_acumula, false), activa = coalesce(p_activa, c.activa)
    where c.id = p_id and c.empresa_id = e returning c.id into v_id;
    if v_id is null then raise exception 'No se encontró la columna' using errcode = '22023'; end if;
  end if;
  return v_id;
end $$;

-- Revisa lo llenado en las columnas propias: solo columnas activas de la empresa; número o texto según su tipo.
create function app.est_revisar_extra(p_empresa uuid, p_extra jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r jsonb := '{}'; k text; v jsonb; t text;
begin
  if p_extra is null or jsonb_typeof(p_extra) <> 'object' then return r; end if;
  for k, v in select key, value from jsonb_each(p_extra) loop
    select c.tipo into t from public.est_columnas c where c.id::text = k and c.empresa_id = p_empresa and c.activa;
    if t is null then raise exception 'Una de las columnas propias no existe o fue quitada' using errcode = '22023'; end if;
    if v is null or jsonb_typeof(v) = 'null' or (jsonb_typeof(v) = 'string' and trim(v #>> '{}') = '') then continue; end if;
    if t = 'numero' then
      begin
        r := r || jsonb_build_object(k, (v #>> '{}')::numeric);
      exception when others then raise exception 'Una columna de número tiene un valor que no es número' using errcode = '22023';
      end;
    else
      if length(v #>> '{}') > 200 then raise exception 'Un texto de columna propia pasa de 200 caracteres' using errcode = '22023'; end if;
      r := r || jsonb_build_object(k, trim(v #>> '{}'));
    end if;
  end loop;
  return r;
end $$;
revoke all on function app.est_revisar_extra(uuid, jsonb) from public, anon;

-- El guardado del mes ahora también guarda las columnas propias (extra). Lo de las columnas propias quitadas se conserva.
select pg_temp.parchar('public.est_guardar_mes(uuid,int,int,jsonb)'::regprocedure,
  'incidentes, incidentes_peligrosos, transito, actualizado_por)',
  'incidentes, incidentes_peligrosos, transito, extra, actualizado_por)');
select pg_temp.parchar('public.est_guardar_mes(uuid,int,int,jsonb)'::regprocedure,
  'app.est_entero(p_datos, ''transito''), (select auth.uid()))',
  'app.est_entero(p_datos, ''transito''), app.est_revisar_extra(app.est_empresa_de(p_sede), p_datos -> ''extra''), (select auth.uid()))');
select pg_temp.parchar('public.est_guardar_mes(uuid,int,int,jsonb)'::regprocedure,
  'transito = excluded.transito, actualizado_por',
  'transito = excluded.transito,
    extra = (select coalesce(jsonb_object_agg(x.key, x.value), ''{}'') from jsonb_each(m.extra) x
             where x.key not in (select c.id::text from public.est_columnas c where c.empresa_id = m.empresa_id and c.activa)) || excluded.extra,
    actualizado_por');

revoke all on function public.est_guardar_ocultas(text[]), public.est_guardar_columna(uuid, text, text, boolean, boolean) from public, anon;
grant execute on function public.est_guardar_ocultas(text[]), public.est_guardar_columna(uuid, text, text, boolean, boolean) to authenticated;
