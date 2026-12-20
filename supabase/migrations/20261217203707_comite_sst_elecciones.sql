-- Comité de SST → «Elecciones del comité de SST» (pedido del dueño, 17/12/2026). Sigue la RM 245-2021-TR.
--  · Un proceso de elección (comité o supervisor de SST) por periodo de 1 o 2 años, que avanza paso a paso:
--    1 Preparación (datos, padrón y Junta Electoral) · 2 Convocatoria · 3 Inscripción · 4 Inscritos y tachas · 5 Aptos
--    · 6 Votación · 7 Resultados · 8 Instalación.
--  · Plazos de la norma como línea base, configurables por empresa (engranaje), con feriados editables.
--  · Votan los del padrón: cada uno con su cuenta o, si la empresa lo activa, por enlace con su número de documento.
--    Un voto por persona. El voto es SECRETO: no se guarda ninguna papeleta; solo se suma 1 al conteo de cada opción
--    elegida y se marca «ya votó» en el padrón, en la misma operación. Nadie (ni el administrador) puede saber por quién votó alguien.
--  · Alta dirección y personal de confianza (norma, num. 2.c y 4.a): no eligen ni son elegidos. Se marcan como etiquetas de la
--    persona (alta_direccion, personal_confianza) y quedan fuera del padrón; tampoco pueden ser Junta, personeros ni candidatos.
--  · Permiso nuevo csst.gestionar para administrador general, administrador de sede y gestor.
-- Cambia la tabla «permisos» y «roles_permisos» (un permiso nuevo): avisar al dueño (CLAUDE.md).

create function pg_temp.parchar(p_funcion regprocedure, p_viejo text, p_nuevo text) returns void language plpgsql as $$
declare d text;
begin
  d := pg_get_functiondef(p_funcion);
  if position(p_viejo in d) = 0 then raise exception 'No se encontró el texto a cambiar en %: %', p_funcion, p_viejo; end if;
  execute replace(d, p_viejo, p_nuevo);
end $$;

-- ───── Permiso ─────
insert into public.permisos (codigo, descripcion) values
  ('csst.gestionar', 'Llevar las elecciones del Comité o del Supervisor de SST de su empresa.');
insert into public.roles_permisos (rol, permiso) values
  ('admin_empresa', 'csst.gestionar'), ('admin_sede', 'csst.gestionar'), ('gestor', 'csst.gestionar');

-- ───── Etiquetas «alta dirección» y «personal de confianza» ─────
alter table public.etiquetas_persona drop constraint etiquetas_persona_etiqueta_check;
alter table public.etiquetas_persona add constraint etiquetas_persona_etiqueta_check check (
  etiqueta in ('miembro_comite', 'brigadista', 'monitor_seguridad', 'alta_direccion', 'personal_confianza')
  or etiqueta ~ '^r-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
);
select pg_temp.parchar('public.dar_etiqueta(uuid,text,text)'::regprocedure,
  $x$p_etiqueta in ('miembro_comite', 'brigadista', 'monitor_seguridad')$x$,
  $x$p_etiqueta in ('miembro_comite', 'brigadista', 'monitor_seguridad', 'alta_direccion', 'personal_confianza')$x$);

-- ───── Ayudas ─────
create function app.csst_gestiono(p_empresa uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select p_empresa is not null and p_empresa = app.mi_empresa() and app.tengo_permiso('csst.gestionar');
$$;

-- Plazos base de la RM 245-2021-TR (los que la norma no fija son sugerencias del modelo de Negusa).
create function app.csst_plazos_base() returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'aviso_sindicato_dias', 60,               -- días calendario antes de vencer el mandato (comunicación al sindicato)
    'convocatoria_sindicato_dias', 30,        -- días calendario que tiene el sindicato para convocar
    'convocatoria_empleador_dias_habiles', 10,-- si el sindicato no convoca, el empleador en días hábiles
    'inscripcion_dias_habiles', 6,            -- sugerencia (la norma no lo fija)
    'tachas_dias_habiles', 2,                 -- sugerencia: desde la publicación de inscritos
    'tachas_resolucion_horas', 24,            -- norma: 24 horas
    'inscritos_a_eleccion_dias_habiles', 15,  -- norma: al menos 15 días hábiles
    'personeros_dias_habiles', 5,             -- norma: hasta 5 días hábiles después de aptos
    'impugnacion_dias_habiles', 2,            -- lo fija la Junta (sugerencia)
    'impugnacion_resolucion_dias_habiles', 3, -- norma: no más de 3 días hábiles
    'instalacion_dias_habiles', 10            -- norma: no más de 10 días hábiles desde la elección
  );
$$;

-- Feriados nacionales del Perú 2026-2028 (editables en el engranaje).
create function app.csst_feriados_base() returns date[] language sql immutable set search_path = '' as $$
  select array_agg(d order by d) from (
    select make_date(a, m, dd) as d
    from generate_series(2026, 2028) a,
         (values (1,1),(5,1),(6,7),(6,29),(7,23),(7,28),(7,29),(8,6),(8,30),(10,8),(11,1),(12,8),(12,9),(12,25)) f(m, dd)
    union all select x from unnest(array['2026-04-02','2026-04-03','2027-03-25','2027-03-26','2028-04-13','2028-04-14']::date[]) x
  ) t;
$$;

-- ¿Es día hábil? (lunes a viernes que no sea feriado)
create function app.csst_es_habil(p date, p_feriados date[]) returns boolean language sql immutable set search_path = '' as $$
  select extract(isodow from p) < 6 and not (p = any(coalesce(p_feriados, '{}')));
$$;
-- Fecha que cae n días hábiles después de p.
create function app.csst_mas_habiles(p date, n int, p_feriados date[]) returns date language plpgsql immutable set search_path = '' as $$
declare d date := p; k int := 0;
begin
  if n <= 0 then return p; end if;
  while k < n loop
    d := d + 1;
    if app.csst_es_habil(d, p_feriados) then k := k + 1; end if;
  end loop;
  return d;
end $$;
-- Días hábiles que hay después de a hasta b (sin contar a, contando b).
create function app.csst_habiles_entre(a date, b date, p_feriados date[]) returns int language sql immutable set search_path = '' as $$
  select count(*)::int from generate_series(a + 1, b, interval '1 day') g where app.csst_es_habil(g::date, p_feriados);
$$;

-- ───── Configuración por empresa (engranaje) ─────
create table public.csst_config (
  empresa_id uuid primary key references public.empresas (id) on delete cascade,
  plazos jsonb not null,
  feriados date[] not null,
  modalidad text not null default 'en_linea' check (modalidad in ('en_linea', 'presencial')),
  max_marcas smallint check (max_marcas between 1 and 12), -- null = tantas como titulares
  actualizado_por uuid references public.personas (id) on delete set null,
  actualizado_en timestamptz not null default now()
);

-- ───── Procesos ─────
create table public.csst_procesos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  organo text not null check (organo in ('comite', 'supervisor')),
  anios smallint not null check (anios in (1, 2)),
  anio_inicio smallint not null check (anio_inicio between 2020 and 2100),
  titulares smallint not null check (titulares between 1 and 6),
  suplentes smallint not null check (suplentes between 0 and 6),
  modalidad text not null check (modalidad in ('en_linea', 'presencial')),
  voto_enlace boolean not null default false,
  max_marcas smallint not null check (max_marcas between 1 and 12),
  hay_sindicato boolean not null default false,
  sindicato text check (sindicato is null or char_length(btrim(sindicato)) between 3 and 200),
  ciudad text check (ciudad is null or char_length(btrim(ciudad)) between 2 and 60),
  lugar text check (lugar is null or char_length(btrim(lugar)) between 3 and 300),
  cronograma jsonb not null default '{}'::jsonb,
  padron_depurado boolean, -- respuesta a «¿la lista ya viene sin alta dirección ni personal de confianza?»
  paso smallint not null default 1 check (paso between 1 and 9), -- 9 = terminado (comité instalado)
  hechos jsonb not null default '{}'::jsonb, -- fecha en que se cerró cada paso
  votacion text not null default 'cerrada' check (votacion in ('cerrada', 'abierta', 'terminada')),
  votacion_abierta_en timestamptz,
  votacion_cerrada_en timestamptz,
  enlace_token text unique check (enlace_token is null or enlace_token ~ '^[0-9a-f]{64}$'),
  resultados jsonb,
  instalacion jsonb,
  anulado boolean not null default false,
  motivo_anulacion text,
  creado_por uuid references public.personas (id) on delete set null,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  check (organo = 'comite' or titulares = 1)
);
create index csst_procesos_empresa on public.csst_procesos (empresa_id, creado_en desc);
-- Un solo proceso en curso por empresa.
create unique index csst_procesos_uno_en_curso on public.csst_procesos (empresa_id) where not anulado and paso < 9;

create table public.csst_padron (
  id uuid primary key default gen_random_uuid(),
  proceso_id uuid not null references public.csst_procesos (id) on delete cascade,
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  tipo_documento text not null references public.tipos_documento (codigo),
  numero_documento text not null check (numero_documento ~ '^[A-Z0-9]{6,12}$'),
  apellidos_nombres text not null check (char_length(btrim(apellidos_nombres)) between 3 and 200),
  puesto text,
  area text,
  persona_id uuid references public.personas (id) on delete set null,
  excluido text check (excluido in ('alta_direccion', 'personal_confianza')),
  voto boolean not null default false, -- «ya votó» (sin hora, para no poder cruzarla con el conteo)
  unique (proceso_id, numero_documento)
);
create index csst_padron_persona on public.csst_padron (persona_id);

-- Junta Electoral (del padrón; presidente, secretario, vocal 1, vocal 2).
create table public.csst_junta (
  proceso_id uuid not null references public.csst_procesos (id) on delete cascade,
  cargo text not null check (cargo in ('presidente', 'secretario', 'vocal1', 'vocal2')),
  padron_id uuid not null references public.csst_padron (id) on delete cascade,
  primary key (proceso_id, cargo),
  unique (proceso_id, padron_id)
);

create table public.csst_candidatos (
  id uuid primary key default gen_random_uuid(),
  proceso_id uuid not null references public.csst_procesos (id) on delete cascade,
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  padron_id uuid not null references public.csst_padron (id) on delete cascade,
  inscrito_el date not null,
  requisitos boolean not null default false, -- «requisitos verificados» por la Junta (art. 47 RLSST, 18 años, etc.)
  estado text not null default 'inscrito' check (estado in ('inscrito', 'tachado', 'retirado')),
  foto text, -- ruta en el almacén csst: <empresa>/<proceso>/<candidato>.jpg
  orden smallint not null default 0,
  creado_en timestamptz not null default now(),
  unique (proceso_id, padron_id)
);

create table public.csst_personeros (
  proceso_id uuid not null references public.csst_procesos (id) on delete cascade,
  padron_id uuid not null references public.csst_padron (id) on delete cascade,
  candidato_id uuid references public.csst_candidatos (id) on delete cascade,
  designado_el date not null,
  primary key (proceso_id, padron_id)
);

-- Tachas (Anexo 5) e impugnaciones al acta (Anexo 10).
create table public.csst_reclamos (
  id uuid primary key default gen_random_uuid(),
  proceso_id uuid not null references public.csst_procesos (id) on delete cascade,
  tipo text not null check (tipo in ('tacha', 'impugnacion')),
  candidato_id uuid references public.csst_candidatos (id) on delete cascade,
  presentado_por text not null check (char_length(btrim(presentado_por)) between 3 and 200),
  puesto text,
  unidad text,
  motivo text not null check (char_length(btrim(motivo)) between 3 and 2000),
  sustento text,
  documentos text,
  presentado_el date not null,
  decision text check (decision in ('aceptada', 'rechazada')),
  argumentos text,
  resuelto_el date,
  creado_en timestamptz not null default now(),
  check ((tipo = 'tacha') = (candidato_id is not null)),
  check ((decision is null) = (resuelto_el is null))
);

-- Conteo de votos: solo números por opción (un candidato o «nulo»). No hay papeletas guardadas.
create table public.csst_conteo (
  proceso_id uuid not null references public.csst_procesos (id) on delete cascade,
  opcion text not null check (opcion = 'nulo' or opcion ~ '^[0-9a-f-]{36}$'),
  votos integer not null default 0 check (votos >= 0),
  primary key (proceso_id, opcion)
);

-- Intentos fallidos del voto por enlace (documento que no está en el padrón), para frenar a quien pruebe números al azar.
create table public.csst_intentos (
  proceso_id uuid primary key references public.csst_procesos (id) on delete cascade,
  ventana_desde timestamptz not null default now(),
  fallos integer not null default 0
);

-- ───── Seguridad: se ve solo con el permiso, en su empresa. Nadie escribe directo. ─────
alter table public.csst_config enable row level security;
alter table public.csst_procesos enable row level security;
alter table public.csst_padron enable row level security;
alter table public.csst_junta enable row level security;
alter table public.csst_candidatos enable row level security;
alter table public.csst_personeros enable row level security;
alter table public.csst_reclamos enable row level security;
alter table public.csst_conteo enable row level security;
alter table public.csst_intentos enable row level security;

create policy csst_config_ver on public.csst_config for select to authenticated using (app.csst_gestiono(empresa_id));
create policy csst_procesos_ver on public.csst_procesos for select to authenticated using (app.csst_gestiono(empresa_id));
create policy csst_padron_ver on public.csst_padron for select to authenticated using (app.csst_gestiono(empresa_id));
create policy csst_candidatos_ver on public.csst_candidatos for select to authenticated using (app.csst_gestiono(empresa_id));
create policy csst_junta_ver on public.csst_junta for select to authenticated
  using (exists (select 1 from public.csst_procesos p where p.id = proceso_id and app.csst_gestiono(p.empresa_id)));
create policy csst_personeros_ver on public.csst_personeros for select to authenticated
  using (exists (select 1 from public.csst_procesos p where p.id = proceso_id and app.csst_gestiono(p.empresa_id)));
create policy csst_reclamos_ver on public.csst_reclamos for select to authenticated
  using (exists (select 1 from public.csst_procesos p where p.id = proceso_id and app.csst_gestiono(p.empresa_id)));
create policy csst_conteo_ver on public.csst_conteo for select to authenticated
  using (exists (select 1 from public.csst_procesos p where p.id = proceso_id and app.csst_gestiono(p.empresa_id)));

revoke all on public.csst_config, public.csst_procesos, public.csst_padron, public.csst_junta, public.csst_candidatos,
  public.csst_personeros, public.csst_reclamos, public.csst_conteo, public.csst_intentos from anon, public, authenticated;
grant select on public.csst_config, public.csst_procesos, public.csst_padron, public.csst_junta, public.csst_candidatos,
  public.csst_personeros, public.csst_reclamos, public.csst_conteo to authenticated;

-- ───── Fotos de candidatos (almacén privado; ruta <empresa>/<proceso>/<archivo>) ─────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('csst', 'csst', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create function app.csst_puedo_subir(p_nombre text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.csst_procesos p
    where (storage.foldername(p_nombre))[1] = p.empresa_id::text and (storage.foldername(p_nombre))[2] = p.id::text
      and app.csst_gestiono(p.empresa_id) and not p.anulado and p.paso < 9);
$$;
-- Las fotos las ve cualquiera de la empresa (para votar desde su cuenta).
create function app.csst_puedo_ver_foto(p_nombre text) returns boolean language sql stable security definer set search_path = '' as $$
  select (storage.foldername(p_nombre))[1] = app.mi_empresa()::text;
$$;
create policy "CSST: subir foto" on storage.objects for insert to authenticated
  with check (bucket_id = 'csst' and app.csst_puedo_subir(name));
create policy "CSST: cambiar foto" on storage.objects for update to authenticated
  using (bucket_id = 'csst' and app.csst_puedo_subir(name));
create policy "CSST: borrar foto" on storage.objects for delete to authenticated
  using (bucket_id = 'csst' and app.csst_puedo_subir(name));
create policy "CSST: ver foto" on storage.objects for select to authenticated
  using (bucket_id = 'csst' and app.csst_puedo_ver_foto(name));

-- ───── Configuración ─────
create function public.csst_leer_config() returns jsonb language sql stable security definer set search_path = '' as $$
  select case when app.csst_gestiono(app.mi_empresa()) then jsonb_build_object(
    'plazos', app.csst_plazos_base() || coalesce(c.plazos, '{}'::jsonb),
    'plazos_base', app.csst_plazos_base(),
    'feriados', to_jsonb(coalesce(c.feriados, app.csst_feriados_base())),
    'modalidad', coalesce(c.modalidad, 'en_linea'),
    'max_marcas', c.max_marcas)
  else null end
  from (select 1) x left join public.csst_config c on c.empresa_id = app.mi_empresa();
$$;

create function public.csst_guardar_config(p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare e uuid := app.mi_empresa(); v_plazos jsonb := '{}'::jsonb; k text; n numeric; v_fer date[];
begin
  if not app.csst_gestiono(e) then raise exception 'No autorizado' using errcode = '42501'; end if;
  for k in select jsonb_object_keys(app.csst_plazos_base()) loop
    if p->'plazos' ? k then
      n := (p->'plazos'->>k)::numeric;
      if n is null or n < 0 or n > 365 or n <> trunc(n) then raise exception 'Plazo no válido: %', k using errcode = '22023'; end if;
      v_plazos := v_plazos || jsonb_build_object(k, n::int);
    end if;
  end loop;
  select coalesce(array_agg(distinct x::date order by x::date), '{}') into v_fer from jsonb_array_elements_text(coalesce(p->'feriados', '[]'::jsonb)) x;
  if coalesce(p->>'modalidad', 'en_linea') not in ('en_linea', 'presencial') then raise exception 'Modalidad no válida' using errcode = '22023'; end if;
  insert into public.csst_config (empresa_id, plazos, feriados, modalidad, max_marcas, actualizado_por)
  values (e, v_plazos, v_fer, coalesce(p->>'modalidad', 'en_linea'), nullif(p->>'max_marcas', '')::smallint, (select auth.uid()))
  on conflict (empresa_id) do update set plazos = excluded.plazos, feriados = excluded.feriados, modalidad = excluded.modalidad,
    max_marcas = excluded.max_marcas, actualizado_por = excluded.actualizado_por, actualizado_en = now();
end $$;

-- ───── Marcadores alta dirección / personal de confianza ─────
-- Personas activas de mi empresa con sus marcadores (para buscar y marcar a mano).
create function public.csst_personas() returns jsonb language sql stable security definer set search_path = '' as $$
  select case when app.csst_gestiono(app.mi_empresa()) then coalesce(jsonb_agg(jsonb_build_object(
      'vinculo_id', v.id, 'persona_id', p.id, 'nombre', p.apellidos_nombres, 'tipo_documento', p.tipo_documento,
      'numero_documento', p.numero_documento, 'puesto', coalesce(pu.nombre, v.puesto), 'area', coalesce(u.nombre, v.area),
      'alta_direccion', exists (select 1 from public.etiquetas_persona t where t.vinculo_id = v.id and t.etiqueta = 'alta_direccion'),
      'personal_confianza', exists (select 1 from public.etiquetas_persona t where t.vinculo_id = v.id and t.etiqueta = 'personal_confianza'))
    order by p.apellidos_nombres), '[]'::jsonb) else null end
  from public.vinculos v join public.personas p on p.id = v.persona_id
  left join public.puestos pu on pu.id = v.puesto_id
  left join public.unidades u on u.id = v.unidad_id
  where v.empresa_id = app.mi_empresa() and v.estado = 'activo';
$$;

create function public.csst_marcar(p_vinculo uuid, p_etiqueta text, p_marcar boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.vinculos;
begin
  select * into v from public.vinculos where id = p_vinculo;
  if v.id is null or v.estado <> 'activo' or not app.csst_gestiono(v.empresa_id) then raise exception 'No autorizado' using errcode = '42501'; end if;
  if p_etiqueta not in ('alta_direccion', 'personal_confianza') then raise exception 'Marcador no válido' using errcode = '22023'; end if;
  if p_marcar then
    insert into public.etiquetas_persona (vinculo_id, etiqueta, empresa_id, detalle, asignado_por)
    values (p_vinculo, p_etiqueta, v.empresa_id, null, (select auth.uid()))
    on conflict (vinculo_id, etiqueta) do update set asignado_por = excluded.asignado_por, asignado_en = now();
  else
    delete from public.etiquetas_persona where vinculo_id = p_vinculo and etiqueta = p_etiqueta;
  end if;
end $$;

-- Carga masiva por número de documento (DNI, carné de extranjería, pasaporte…). Devuelve cuántos marcó y los que no encontró.
create function public.csst_marcar_documentos(p_etiqueta text, p_documentos text[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare e uuid := app.mi_empresa(); d text; v_id uuid; marcados int := 0; faltan text[] := '{}';
begin
  if not app.csst_gestiono(e) then raise exception 'No autorizado' using errcode = '42501'; end if;
  if p_etiqueta not in ('alta_direccion', 'personal_confianza') then raise exception 'Marcador no válido' using errcode = '22023'; end if;
  if coalesce(array_length(p_documentos, 1), 0) > 2000 then raise exception 'Hasta 2000 documentos por vez' using errcode = '22023'; end if;
  foreach d in array coalesce(p_documentos, '{}') loop
    d := upper(regexp_replace(coalesce(d, ''), '[\s.-]', '', 'g'));
    continue when d = '';
    select v.id into v_id from public.vinculos v join public.personas p on p.id = v.persona_id
    where v.empresa_id = e and v.estado = 'activo' and p.numero_documento = d limit 1;
    if v_id is null then faltan := faltan || d; continue; end if;
    insert into public.etiquetas_persona (vinculo_id, etiqueta, empresa_id, detalle, asignado_por)
    values (v_id, p_etiqueta, e, null, (select auth.uid()))
    on conflict (vinculo_id, etiqueta) do nothing;
    marcados := marcados + 1;
  end loop;
  return jsonb_build_object('marcados', marcados, 'no_encontrados', to_jsonb(faltan));
end $$;

-- ───── Proceso: crear, guardar, padrón, Junta ─────
create function app.csst_proceso_mio(p_id uuid) returns public.csst_procesos language plpgsql stable security definer set search_path = '' as $$
declare r public.csst_procesos;
begin
  select * into r from public.csst_procesos where id = p_id;
  if r.id is null or not app.csst_gestiono(r.empresa_id) then raise exception 'No autorizado' using errcode = '42501'; end if;
  if r.anulado then raise exception 'Este proceso está anulado' using errcode = '22023'; end if;
  return r;
end $$;

create function public.csst_crear_proceso(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare e uuid := app.mi_empresa(); v_id uuid; v_org text := coalesce(p->>'organo', 'comite'); v_tit int; v_sup int; v_max int; cfg jsonb;
begin
  if not app.csst_gestiono(e) then raise exception 'No autorizado' using errcode = '42501'; end if;
  if exists (select 1 from public.csst_procesos where empresa_id = e and not anulado and paso < 9) then
    raise exception 'Ya hay un proceso de elección en curso. Termínalo o anúlalo antes de crear otro.' using errcode = '22023';
  end if;
  if v_org not in ('comite', 'supervisor') then raise exception 'Órgano no válido' using errcode = '22023'; end if;
  if coalesce((p->>'anios')::int, 0) not in (1, 2) then raise exception 'El periodo debe ser de 1 o 2 años' using errcode = '22023'; end if;
  v_tit := case when v_org = 'supervisor' then 1 else coalesce((p->>'titulares')::int, 2) end;
  v_sup := coalesce((p->>'suplentes')::int, v_tit);
  if v_org = 'comite' and v_tit not between 2 and 6 then raise exception 'El comité tiene de 4 a 12 miembros: de 2 a 6 representantes titulares de los trabajadores' using errcode = '22023'; end if;
  if v_sup not between 0 and 6 then raise exception 'Número de suplentes no válido' using errcode = '22023'; end if;
  cfg := public.csst_leer_config();
  v_max := coalesce((cfg->>'max_marcas')::int, v_tit);
  insert into public.csst_procesos (empresa_id, organo, anios, anio_inicio, titulares, suplentes, modalidad, max_marcas, creado_por)
  values (e, v_org, (p->>'anios')::int, coalesce((p->>'anio_inicio')::int, extract(year from now() at time zone 'America/Lima')::int + 1),
          v_tit, v_sup, coalesce(cfg->>'modalidad', 'en_linea'), least(v_max, 12), (select auth.uid()))
  returning id into v_id;
  return v_id;
end $$;

-- Guarda los datos generales y el cronograma. Revisa los plazos de la norma con la configuración de la empresa.
create function public.csst_guardar_proceso(p_id uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare r public.csst_procesos := app.csst_proceso_mio(p_id); cfg jsonb := public.csst_leer_config(); pl jsonb; fer date[];
  c jsonb; f_conv date; f_ins_d date; f_ins_h date; f_pub date; f_tach date; f_aptos date; f_pers date; f_elec date; f_imp date; f_inst date;
  v_tit int; v_sup int; v_max int;
begin
  pl := cfg->'plazos';
  select array_agg(x::date) into fer from jsonb_array_elements_text(cfg->'feriados') x;
  -- Lo que define la elección solo cambia antes de abrir la votación.
  if r.votacion <> 'cerrada' and (p ? 'titulares' or p ? 'suplentes' or p ? 'max_marcas' or p ? 'modalidad' or p ? 'voto_enlace' or p ? 'organo') then
    raise exception 'La votación ya empezó: ya no se puede cambiar cuántos se eligen, la modalidad ni las marcas' using errcode = '22023';
  end if;
  v_tit := case when coalesce(p->>'organo', r.organo) = 'supervisor' then 1 else coalesce((p->>'titulares')::int, r.titulares) end;
  v_sup := coalesce((p->>'suplentes')::int, r.suplentes);
  v_max := coalesce((p->>'max_marcas')::int, r.max_marcas);
  if coalesce(p->>'organo', r.organo) = 'comite' and v_tit not between 2 and 6 then
    raise exception 'El comité tiene de 4 a 12 miembros: de 2 a 6 representantes titulares de los trabajadores' using errcode = '22023';
  end if;
  if v_sup not between 0 and 6 then raise exception 'Número de suplentes no válido' using errcode = '22023'; end if;
  if v_max not between 1 and 12 then raise exception 'El máximo de marcas va de 1 a 12' using errcode = '22023'; end if;
  if coalesce((p->>'anios')::int, r.anios) not in (1, 2) then raise exception 'El periodo debe ser de 1 o 2 años' using errcode = '22023'; end if;

  -- Cronograma
  c := coalesce(p->'cronograma', r.cronograma);
  f_conv := (c->>'convocatoria')::date; f_ins_d := (c->>'inscripcion_desde')::date; f_ins_h := (c->>'inscripcion_hasta')::date;
  f_pub := (c->>'publicacion_inscritos')::date; f_tach := (c->>'tachas_hasta')::date; f_aptos := (c->>'publicacion_aptos')::date;
  f_pers := (c->>'personeros_hasta')::date; f_elec := (c->>'eleccion')::date; f_imp := (c->>'impugnacion_hasta')::date;
  f_inst := (c->>'instalacion')::date;
  if f_ins_d is not null and f_conv is not null and f_ins_d < f_conv then raise exception 'La inscripción no puede empezar antes de la convocatoria' using errcode = '22023'; end if;
  if f_ins_h is not null and f_ins_d is not null and f_ins_h < f_ins_d then raise exception 'La inscripción termina antes de empezar' using errcode = '22023'; end if;
  if f_pub is not null and f_ins_h is not null and f_pub <= f_ins_h then raise exception 'La lista de inscritos se publica después de cerrar la inscripción' using errcode = '22023'; end if;
  if f_tach is not null and f_pub is not null and f_tach < f_pub then raise exception 'Las tachas se presentan desde que se publica la lista de inscritos' using errcode = '22023'; end if;
  if f_aptos is not null and f_tach is not null and f_aptos < f_tach then raise exception 'Los aptos se publican después del plazo de tachas' using errcode = '22023'; end if;
  if f_pers is not null and f_aptos is not null and f_pers > app.csst_mas_habiles(f_aptos, (pl->>'personeros_dias_habiles')::int, fer) then
    raise exception 'Los personeros se designan hasta % días hábiles después de publicar los aptos', pl->>'personeros_dias_habiles' using errcode = '22023';
  end if;
  if f_elec is not null and f_pub is not null and app.csst_habiles_entre(f_pub, f_elec, fer) < (pl->>'inscritos_a_eleccion_dias_habiles')::int then
    raise exception 'Entre la publicación de inscritos y la elección deben mediar al menos % días hábiles (RM 245-2021-TR)', pl->>'inscritos_a_eleccion_dias_habiles' using errcode = '22023';
  end if;
  if f_elec is not null and f_aptos is not null and f_elec <= f_aptos then raise exception 'La elección va después de publicar los aptos' using errcode = '22023'; end if;
  if f_imp is not null and f_elec is not null and f_imp < f_elec then raise exception 'La impugnación al acta va desde el día de la elección' using errcode = '22023'; end if;
  if f_inst is not null and f_elec is not null and (f_inst < f_elec or f_inst > app.csst_mas_habiles(f_elec, (pl->>'instalacion_dias_habiles')::int, fer)) then
    raise exception 'La instalación debe ser dentro de los % días hábiles desde la elección', pl->>'instalacion_dias_habiles' using errcode = '22023';
  end if;

  update public.csst_procesos set
    organo = coalesce(p->>'organo', organo),
    anios = coalesce((p->>'anios')::int, anios),
    anio_inicio = coalesce((p->>'anio_inicio')::int, anio_inicio),
    titulares = v_tit, suplentes = v_sup, max_marcas = v_max,
    modalidad = case when p->>'modalidad' in ('en_linea', 'presencial') then p->>'modalidad' else modalidad end,
    voto_enlace = coalesce((p->>'voto_enlace')::boolean, voto_enlace),
    hay_sindicato = coalesce((p->>'hay_sindicato')::boolean, hay_sindicato),
    sindicato = case when p ? 'sindicato' then nullif(btrim(p->>'sindicato'), '') else sindicato end,
    ciudad = case when p ? 'ciudad' then nullif(btrim(p->>'ciudad'), '') else ciudad end,
    lugar = case when p ? 'lugar' then nullif(btrim(p->>'lugar'), '') else lugar end,
    cronograma = c,
    actualizado_en = now()
  where id = p_id;
end $$;

-- Padrón: reemplaza la lista completa (solo antes de abrir la votación).
-- p_filas: [{tipo_documento, numero_documento, apellidos_nombres, puesto, area, excluido}]. p_depurado: respuesta a la pregunta.
-- Quien en CRC tiene la marca de alta dirección o personal de confianza queda excluido siempre.
create function public.csst_guardar_padron(p_id uuid, p_filas jsonb, p_depurado boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.csst_procesos := app.csst_proceso_mio(p_id); f jsonb; v_doc text; v_tipo text; v_per uuid; v_exc text; n int := 0; ex int := 0;
begin
  if r.votacion <> 'cerrada' then raise exception 'La votación ya empezó: el padrón ya no cambia' using errcode = '22023'; end if;
  if r.paso > 2 then raise exception 'El padrón se publica con la convocatoria: ya no se puede reemplazar' using errcode = '22023'; end if;
  if jsonb_typeof(p_filas) <> 'array' or jsonb_array_length(p_filas) = 0 then raise exception 'La lista está vacía' using errcode = '22023'; end if;
  if jsonb_array_length(p_filas) > 5000 then raise exception 'Hasta 5000 personas por padrón' using errcode = '22023'; end if;
  delete from public.csst_junta where proceso_id = p_id;
  delete from public.csst_padron where proceso_id = p_id;
  for f in select * from jsonb_array_elements(p_filas) loop
    v_doc := upper(regexp_replace(coalesce(f->>'numero_documento', ''), '[\s.-]', '', 'g'));
    v_tipo := coalesce(nullif(f->>'tipo_documento', ''), case when v_doc ~ '^[0-9]{8}$' then 'dni' else 'ce' end);
    if not exists (select 1 from public.tipos_documento where codigo = v_tipo) then raise exception 'Tipo de documento no válido en %', v_doc using errcode = '22023'; end if;
    if v_doc !~ '^[A-Z0-9]{6,12}$' then raise exception 'Número de documento no válido: %', coalesce(f->>'numero_documento', '(vacío)') using errcode = '22023'; end if;
    if char_length(btrim(coalesce(f->>'apellidos_nombres', ''))) < 3 then raise exception 'Falta el nombre de %', v_doc using errcode = '22023'; end if;
    select p.id into v_per from public.personas p join public.vinculos v on v.persona_id = p.id
      where v.empresa_id = r.empresa_id and v.estado = 'activo' and p.numero_documento = v_doc limit 1;
    v_exc := case when f->>'excluido' in ('alta_direccion', 'personal_confianza') then f->>'excluido' end;
    if v_per is not null then
      select coalesce(v_exc, min(t.etiqueta)) into v_exc from public.etiquetas_persona t join public.vinculos v on v.id = t.vinculo_id
        where v.persona_id = v_per and v.empresa_id = r.empresa_id and t.etiqueta in ('alta_direccion', 'personal_confianza');
    end if;
    insert into public.csst_padron (proceso_id, empresa_id, tipo_documento, numero_documento, apellidos_nombres, puesto, area, persona_id, excluido)
    values (p_id, r.empresa_id, v_tipo, v_doc, btrim(f->>'apellidos_nombres'), nullif(btrim(f->>'puesto'), ''), nullif(btrim(f->>'area'), ''), v_per, v_exc)
    on conflict (proceso_id, numero_documento) do nothing;
    n := n + 1;
    if v_exc is not null then ex := ex + 1; end if;
  end loop;
  update public.csst_procesos set padron_depurado = p_depurado, actualizado_en = now() where id = p_id;
  return jsonb_build_object('total', (select count(*) from public.csst_padron where proceso_id = p_id),
                            'excluidos', (select count(*) from public.csst_padron where proceso_id = p_id and excluido is not null));
end $$;

-- Marca a mano a alguien del padrón como alta dirección o confianza (o lo devuelve al padrón). Si es persona de CRC, también la etiqueta.
create function public.csst_excluir(p_padron uuid, p_excluido text) returns void language plpgsql security definer set search_path = '' as $$
declare pa public.csst_padron; r public.csst_procesos; v_vin uuid;
begin
  select * into pa from public.csst_padron where id = p_padron;
  if pa.id is null then raise exception 'No autorizado' using errcode = '42501'; end if;
  r := app.csst_proceso_mio(pa.proceso_id);
  if r.votacion <> 'cerrada' or r.paso > 2 then raise exception 'El padrón ya se publicó: no se puede cambiar' using errcode = '22023'; end if;
  if p_excluido is not null and p_excluido not in ('alta_direccion', 'personal_confianza') then raise exception 'Marcador no válido' using errcode = '22023'; end if;
  if p_excluido is not null then
    delete from public.csst_junta where padron_id = p_padron;
    delete from public.csst_candidatos where padron_id = p_padron;
  end if;
  update public.csst_padron set excluido = p_excluido where id = p_padron;
  if pa.persona_id is not null then
    select id into v_vin from public.vinculos where persona_id = pa.persona_id and empresa_id = r.empresa_id and estado = 'activo' limit 1;
    if v_vin is not null then
      delete from public.etiquetas_persona where vinculo_id = v_vin and etiqueta in ('alta_direccion', 'personal_confianza');
      if p_excluido is not null then
        insert into public.etiquetas_persona (vinculo_id, etiqueta, empresa_id, detalle, asignado_por)
        values (v_vin, p_excluido, r.empresa_id, null, (select auth.uid())) on conflict do nothing;
      end if;
    end if;
  end if;
end $$;

-- Junta Electoral: p_junta = {presidente, secretario, vocal1, vocal2} con ids del padrón (no excluidos, no candidatos).
create function public.csst_guardar_junta(p_id uuid, p_junta jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare r public.csst_procesos := app.csst_proceso_mio(p_id); k text; v_pad uuid;
begin
  if r.paso > 2 then raise exception 'La Junta se publica con la convocatoria: ya no se puede cambiar' using errcode = '22023'; end if;
  delete from public.csst_junta where proceso_id = p_id;
  foreach k in array array['presidente', 'secretario', 'vocal1', 'vocal2'] loop
    v_pad := nullif(p_junta->>k, '')::uuid;
    continue when v_pad is null;
    if not exists (select 1 from public.csst_padron where id = v_pad and proceso_id = p_id and excluido is null) then
      raise exception 'La Junta Electoral se elige entre los trabajadores del padrón (sin alta dirección ni personal de confianza)' using errcode = '22023';
    end if;
    if exists (select 1 from public.csst_candidatos where padron_id = v_pad and estado <> 'retirado') then
      raise exception 'Un miembro de la Junta no puede ser candidato' using errcode = '22023';
    end if;
    insert into public.csst_junta (proceso_id, cargo, padron_id) values (p_id, k, v_pad);
  end loop;
end $$;

-- ───── Candidatos, tachas, personeros ─────
create function public.csst_inscribir(p_id uuid, p_padron uuid, p_fecha date) returns uuid language plpgsql security definer set search_path = '' as $$
declare r public.csst_procesos := app.csst_proceso_mio(p_id); v_id uuid;
begin
  if r.paso not in (3, 4) then raise exception 'La inscripción de candidatos es en el paso 3' using errcode = '22023'; end if;
  if not exists (select 1 from public.csst_padron where id = p_padron and proceso_id = p_id and excluido is null) then
    raise exception 'El candidato debe estar en el padrón (la alta dirección y el personal de confianza no pueden postular)' using errcode = '22023';
  end if;
  if exists (select 1 from public.csst_junta where proceso_id = p_id and padron_id = p_padron) then
    raise exception 'Un miembro de la Junta Electoral no puede ser candidato' using errcode = '22023';
  end if;
  if exists (select 1 from public.csst_personeros where proceso_id = p_id and padron_id = p_padron) then
    raise exception 'Un personero no puede ser candidato' using errcode = '22023';
  end if;
  insert into public.csst_candidatos (proceso_id, empresa_id, padron_id, inscrito_el, orden)
  values (p_id, r.empresa_id, p_padron, coalesce(p_fecha, (now() at time zone 'America/Lima')::date),
          coalesce((select max(orden) + 1 from public.csst_candidatos where proceso_id = p_id), 1))
  on conflict (proceso_id, padron_id) do update set estado = 'inscrito'
  returning id into v_id;
  return v_id;
end $$;

-- Cambios del candidato: requisitos verificados, retirar (antes de votar), foto.
create function public.csst_candidato(p_candidato uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare ca public.csst_candidatos; r public.csst_procesos;
begin
  select * into ca from public.csst_candidatos where id = p_candidato;
  if ca.id is null then raise exception 'No autorizado' using errcode = '42501'; end if;
  r := app.csst_proceso_mio(ca.proceso_id);
  if r.votacion <> 'cerrada' then raise exception 'La votación ya empezó: los candidatos ya no cambian' using errcode = '22023'; end if;
  if p ? 'foto' and p->>'foto' is not null and (p->>'foto') not like r.empresa_id::text || '/' || r.id::text || '/%' then
    raise exception 'Foto no válida' using errcode = '22023';
  end if;
  update public.csst_candidatos set
    requisitos = coalesce((p->>'requisitos')::boolean, requisitos),
    estado = case when p->>'estado' in ('inscrito', 'retirado') then p->>'estado' else estado end,
    foto = case when p ? 'foto' then p->>'foto' else foto end
  where id = p_candidato;
end $$;

create function public.csst_guardar_reclamo(p_id uuid, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare r public.csst_procesos := app.csst_proceso_mio(p_id); v_id uuid := nullif(p->>'id', '')::uuid; v_tipo text := p->>'tipo'; v_cand uuid := nullif(p->>'candidato_id', '')::uuid;
begin
  if v_tipo not in ('tacha', 'impugnacion') then raise exception 'Tipo no válido' using errcode = '22023'; end if;
  if v_tipo = 'tacha' and (r.paso not in (4, 5) or r.votacion <> 'cerrada') then raise exception 'Las tachas se presentan con la lista de inscritos (paso 4)' using errcode = '22023'; end if;
  if v_tipo = 'impugnacion' and r.paso not in (7, 8) then raise exception 'La impugnación es al acta de la elección (paso 7)' using errcode = '22023'; end if;
  if v_tipo = 'tacha' and not exists (select 1 from public.csst_candidatos where id = v_cand and proceso_id = p_id) then
    raise exception 'Elige el candidato tachado' using errcode = '22023';
  end if;
  if v_id is null then
    insert into public.csst_reclamos (proceso_id, tipo, candidato_id, presentado_por, puesto, unidad, motivo, sustento, documentos, presentado_el)
    values (p_id, v_tipo, case when v_tipo = 'tacha' then v_cand end, btrim(p->>'presentado_por'), nullif(btrim(p->>'puesto'), ''), nullif(btrim(p->>'unidad'), ''),
            btrim(p->>'motivo'), nullif(btrim(p->>'sustento'), ''), nullif(btrim(p->>'documentos'), ''),
            coalesce((p->>'presentado_el')::date, (now() at time zone 'America/Lima')::date))
    returning id into v_id;
  else
    update public.csst_reclamos set presentado_por = btrim(p->>'presentado_por'), puesto = nullif(btrim(p->>'puesto'), ''), unidad = nullif(btrim(p->>'unidad'), ''),
      motivo = btrim(p->>'motivo'), sustento = nullif(btrim(p->>'sustento'), ''), documentos = nullif(btrim(p->>'documentos'), ''),
      presentado_el = coalesce((p->>'presentado_el')::date, presentado_el)
    where id = v_id and proceso_id = p_id and decision is null;
    if not found then raise exception 'Ese reclamo ya fue resuelto' using errcode = '22023'; end if;
  end if;
  return v_id;
end $$;

-- Resolver una tacha o impugnación. Tacha aceptada = el candidato queda tachado.
create function public.csst_resolver_reclamo(p_reclamo uuid, p_decision text, p_argumentos text) returns void language plpgsql security definer set search_path = '' as $$
declare re public.csst_reclamos; r public.csst_procesos;
begin
  select * into re from public.csst_reclamos where id = p_reclamo;
  if re.id is null then raise exception 'No autorizado' using errcode = '42501'; end if;
  r := app.csst_proceso_mio(re.proceso_id);
  if p_decision not in ('aceptada', 'rechazada') then raise exception 'Decisión no válida' using errcode = '22023'; end if;
  if char_length(btrim(coalesce(p_argumentos, ''))) < 3 then raise exception 'Escribe los argumentos de la decisión' using errcode = '22023'; end if;
  if re.tipo = 'tacha' and r.votacion <> 'cerrada' then raise exception 'La votación ya empezó' using errcode = '22023'; end if;
  update public.csst_reclamos set decision = p_decision, argumentos = btrim(p_argumentos), resuelto_el = (now() at time zone 'America/Lima')::date where id = p_reclamo;
  if re.tipo = 'tacha' then
    update public.csst_candidatos set estado = case when p_decision = 'aceptada' then 'tachado' else 'inscrito' end where id = re.candidato_id;
  end if;
end $$;

create function public.csst_personero(p_id uuid, p_padron uuid, p_candidato uuid, p_quitar boolean) returns void language plpgsql security definer set search_path = '' as $$
declare r public.csst_procesos := app.csst_proceso_mio(p_id);
begin
  if r.paso not in (5, 6) or r.votacion = 'terminada' then raise exception 'Los personeros se designan después de publicar los aptos' using errcode = '22023'; end if;
  if p_quitar then delete from public.csst_personeros where proceso_id = p_id and padron_id = p_padron; return; end if;
  if not exists (select 1 from public.csst_padron where id = p_padron and proceso_id = p_id and excluido is null)
     or exists (select 1 from public.csst_junta where proceso_id = p_id and padron_id = p_padron)
     or exists (select 1 from public.csst_candidatos where proceso_id = p_id and padron_id = p_padron and estado <> 'retirado') then
    raise exception 'El personero debe ser trabajador del padrón, no candidato ni miembro de la Junta' using errcode = '22023';
  end if;
  insert into public.csst_personeros (proceso_id, padron_id, candidato_id, designado_el)
  values (p_id, p_padron, p_candidato, (now() at time zone 'America/Lima')::date)
  on conflict (proceso_id, padron_id) do update set candidato_id = excluded.candidato_id;
end $$;

-- ───── Avance de pasos ─────
create function public.csst_avanzar(p_id uuid, p_paso int) returns void language plpgsql security definer set search_path = '' as $$
declare r public.csst_procesos := app.csst_proceso_mio(p_id); n int; hoy date := (now() at time zone 'America/Lima')::date;
begin
  if p_paso not in (r.paso + 1, r.paso - 1) then raise exception 'Solo se puede avanzar o volver un paso' using errcode = '22023'; end if;
  if p_paso < r.paso then
    if r.paso >= 6 and r.votacion <> 'cerrada' then raise exception 'La votación ya empezó: no se puede volver atrás' using errcode = '22023'; end if;
    update public.csst_procesos set paso = p_paso, actualizado_en = now() where id = p_id;
    return;
  end if;
  if r.paso = 1 then
    if r.padron_depurado is null or not exists (select 1 from public.csst_padron where proceso_id = p_id and excluido is null) then
      raise exception 'Carga el padrón electoral antes de seguir' using errcode = '22023';
    end if;
    if r.organo = 'comite' and (select count(*) from public.csst_junta where proceso_id = p_id) < 4 then
      raise exception 'Completa la Junta Electoral: presidente, secretario, vocal 1 y vocal 2' using errcode = '22023';
    end if;
  elsif r.paso = 2 then
    if r.cronograma->>'eleccion' is null or r.cronograma->>'inscripcion_desde' is null or r.cronograma->>'publicacion_inscritos' is null then
      raise exception 'Completa el cronograma de la convocatoria' using errcode = '22023';
    end if;
  elsif r.paso = 3 then
    if not exists (select 1 from public.csst_candidatos where proceso_id = p_id and estado = 'inscrito') then
      raise exception 'Inscribe al menos un candidato' using errcode = '22023';
    end if;
  elsif r.paso = 4 then
    if exists (select 1 from public.csst_reclamos where proceso_id = p_id and tipo = 'tacha' and decision is null) then
      raise exception 'Resuelve las tachas pendientes antes de publicar los aptos' using errcode = '22023';
    end if;
    if exists (select 1 from public.csst_candidatos where proceso_id = p_id and estado = 'inscrito' and not requisitos) then
      raise exception 'Marca «requisitos verificados» en cada candidato inscrito (o retíralo) antes de publicar los aptos' using errcode = '22023';
    end if;
    if not exists (select 1 from public.csst_candidatos where proceso_id = p_id and estado = 'inscrito' and requisitos) then
      raise exception 'No hay candidatos aptos' using errcode = '22023';
    end if;
  elsif r.paso = 6 then
    if r.votacion <> 'terminada' then raise exception 'Cierra la votación antes de ver los resultados' using errcode = '22023'; end if;
  elsif r.paso = 7 then
    if r.resultados is null then raise exception 'Proclama a los elegidos antes de seguir' using errcode = '22023'; end if;
  elsif r.paso = 8 then
    if r.instalacion is null then raise exception 'Guarda los datos de la instalación' using errcode = '22023'; end if;
  end if;
  update public.csst_procesos set paso = p_paso, hechos = hechos || jsonb_build_object(r.paso::text, hoy), actualizado_en = now() where id = p_id;
end $$;

-- ───── Votación ─────
create function public.csst_votacion(p_id uuid, p_accion text) returns text language plpgsql security definer set search_path = '' as $$
declare r public.csst_procesos := app.csst_proceso_mio(p_id); v_token text;
begin
  if r.paso <> 6 then raise exception 'La votación es en el paso 6' using errcode = '22023'; end if;
  if p_accion = 'abrir' then
    if r.votacion <> 'cerrada' then raise exception 'La votación ya se abrió' using errcode = '22023'; end if;
    if r.modalidad <> 'en_linea' then raise exception 'En modalidad presencial se registran los resultados al final' using errcode = '22023'; end if;
    v_token := case when r.voto_enlace then encode(extensions.gen_random_bytes(32), 'hex') end;
    update public.csst_procesos set votacion = 'abierta', votacion_abierta_en = now(), enlace_token = v_token, actualizado_en = now() where id = p_id;
    insert into public.csst_conteo (proceso_id, opcion, votos)
    select p_id, c.id::text, 0 from public.csst_candidatos c where c.proceso_id = p_id and c.estado = 'inscrito' and c.requisitos
    union all select p_id, 'nulo', 0
    on conflict do nothing;
    return v_token;
  elsif p_accion = 'cerrar' then
    if r.votacion <> 'abierta' then raise exception 'La votación no está abierta' using errcode = '22023'; end if;
    update public.csst_procesos set votacion = 'terminada', votacion_cerrada_en = now(), enlace_token = null, actualizado_en = now() where id = p_id;
    return null;
  end if;
  raise exception 'Acción no válida' using errcode = '22023';
end $$;

-- Núcleo del voto: marca «ya votó» y suma 1 a cada opción, en una sola operación. Sin papeleta.
-- p_opciones vacío o null = voto nulo.
create function app.csst_emitir(r public.csst_procesos, p_padron uuid, p_opciones uuid[]) returns void language plpgsql security definer set search_path = '' as $$
declare n int := coalesce(array_length(p_opciones, 1), 0); o uuid;
begin
  if r.votacion <> 'abierta' or r.anulado then raise exception 'La votación no está abierta' using errcode = '22023'; end if;
  if n > 0 and (select count(distinct x) from unnest(p_opciones) x) <> n then raise exception 'Marcaste un candidato dos veces' using errcode = '22023'; end if;
  if n > r.max_marcas then raise exception 'Puedes marcar como máximo % candidato(s)', r.max_marcas using errcode = '22023'; end if;
  if n > 0 and (select count(*) from public.csst_candidatos c where c.id = any(p_opciones) and c.proceso_id = r.id and c.estado = 'inscrito' and c.requisitos) <> n then
    raise exception 'Uno de los candidatos no es válido' using errcode = '22023';
  end if;
  update public.csst_padron set voto = true where id = p_padron and proceso_id = r.id and excluido is null and not voto;
  if not found then raise exception 'Ya votaste en esta elección' using errcode = '23505'; end if;
  if n = 0 then
    update public.csst_conteo set votos = votos + 1 where proceso_id = r.id and opcion = 'nulo';
  else
    foreach o in array p_opciones loop
      update public.csst_conteo set votos = votos + 1 where proceso_id = r.id and opcion = o::text;
    end loop;
  end if;
end $$;

-- Votación desde la cuenta. Devuelve las elecciones abiertas de mi empresa donde estoy en el padrón.
create function public.csst_mi_votacion() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'proceso_id', r.id, 'organo', r.organo, 'anio_inicio', r.anio_inicio, 'anios', r.anios, 'max_marcas', r.max_marcas,
    'cierre', r.cronograma->>'eleccion', 'ya_vote', pa.voto,
    'candidatos', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'nombre', cp.apellidos_nombres, 'puesto', cp.puesto, 'area', cp.area, 'foto', c.foto) order by c.orden), '[]'::jsonb)
                   from public.csst_candidatos c join public.csst_padron cp on cp.id = c.padron_id
                   where c.proceso_id = r.id and c.estado = 'inscrito' and c.requisitos))), '[]'::jsonb)
  from public.csst_procesos r
  join public.csst_padron pa on pa.proceso_id = r.id and pa.excluido is null
    and (pa.persona_id = (select auth.uid()) or pa.numero_documento = (select numero_documento from public.personas where id = (select auth.uid())))
  where r.empresa_id = app.mi_empresa() and r.votacion = 'abierta' and r.modalidad = 'en_linea' and not r.anulado
    and not exists (select 1 from public.etiquetas_persona t where t.vinculo_id = (app.mi_vinculo_activo()).id and t.etiqueta in ('alta_direccion', 'personal_confianza'));
$$;

create function public.csst_votar(p_id uuid, p_opciones uuid[]) returns void language plpgsql security definer set search_path = '' as $$
declare r public.csst_procesos; v_pad uuid; v_doc text;
begin
  select * into r from public.csst_procesos where id = p_id;
  if r.id is null or r.empresa_id is distinct from app.mi_empresa() then raise exception 'No autorizado' using errcode = '42501'; end if;
  if r.modalidad <> 'en_linea' then raise exception 'Esta elección es presencial' using errcode = '22023'; end if;
  if exists (select 1 from public.etiquetas_persona t where t.vinculo_id = (app.mi_vinculo_activo()).id and t.etiqueta in ('alta_direccion', 'personal_confianza')) then
    raise exception 'La alta dirección y el personal de confianza no votan en esta elección (RM 245-2021-TR)' using errcode = '42501';
  end if;
  select numero_documento into v_doc from public.personas where id = (select auth.uid());
  select id into v_pad from public.csst_padron
    where proceso_id = p_id and excluido is null and (persona_id = (select auth.uid()) or numero_documento = v_doc) limit 1;
  if v_pad is null then raise exception 'No estás en el padrón de esta elección' using errcode = '42501'; end if;
  perform app.csst_emitir(r, v_pad, p_opciones);
end $$;

-- Voto por enlace (solo la función del servidor «votar-enlace», con la clave privada).
create function public.csst_enlace(p_token text, p_documento text, p_opciones uuid[], p_votar boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.csst_procesos; v_doc text := upper(regexp_replace(coalesce(p_documento, ''), '[\s.-]', '', 'g')); pa public.csst_padron; it public.csst_intentos;
  v_emp text; v_nombre text;
begin
  select * into r from public.csst_procesos where enlace_token = p_token and not anulado;
  if r.id is null or r.votacion <> 'abierta' or not r.voto_enlace then return jsonb_build_object('estado', 'cerrado'); end if;
  select coalesce(nullif(btrim(e.nombre_comercial), ''), e.razon_social) into v_emp from public.empresas e where e.id = r.empresa_id and e.estado = 'activa';
  if v_emp is null then return jsonb_build_object('estado', 'cerrado'); end if;
  if v_doc = '' then
    return jsonb_build_object('estado', 'abierto', 'empresa', v_emp, 'empresa_id', r.empresa_id, 'organo', r.organo, 'anio_inicio', r.anio_inicio, 'anios', r.anios,
      'max_marcas', r.max_marcas,
      'candidatos', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'nombre', cp.apellidos_nombres, 'puesto', cp.puesto, 'area', cp.area, 'foto', c.foto) order by c.orden), '[]'::jsonb)
                     from public.csst_candidatos c join public.csst_padron cp on cp.id = c.padron_id
                     where c.proceso_id = r.id and c.estado = 'inscrito' and c.requisitos));
  end if;
  -- Freno: más de 20 documentos que no están en el padrón en 10 minutos bloquea el enlace por 10 minutos.
  select * into it from public.csst_intentos where proceso_id = r.id;
  if it.proceso_id is not null and it.ventana_desde > now() - interval '10 minutes' and it.fallos >= 20 then
    return jsonb_build_object('estado', 'espera', 'minutos', greatest(1, ceil(extract(epoch from (it.ventana_desde + interval '10 minutes' - now())) / 60)::int));
  end if;
  if v_doc !~ '^[A-Z0-9]{6,12}$' then return jsonb_build_object('estado', 'no_esta'); end if;
  select * into pa from public.csst_padron where proceso_id = r.id and numero_documento = v_doc;
  if pa.id is null or pa.excluido is not null then
    insert into public.csst_intentos as i (proceso_id, ventana_desde, fallos) values (r.id, now(), 1)
    on conflict (proceso_id) do update set
      ventana_desde = case when i.ventana_desde < now() - interval '10 minutes' then now() else i.ventana_desde end,
      fallos = case when i.ventana_desde < now() - interval '10 minutes' then 1 else i.fallos + 1 end;
    return jsonb_build_object('estado', case when pa.excluido is not null then 'excluido' else 'no_esta' end);
  end if;
  if pa.voto then return jsonb_build_object('estado', 'ya_voto'); end if;
  -- Solo el primer nombre, para que la persona confirme que es ella.
  v_nombre := btrim(split_part(coalesce(nullif(btrim(split_part(pa.apellidos_nombres, ',', 2)), ''), pa.apellidos_nombres), ' ', 1));
  if not p_votar then return jsonb_build_object('estado', 'puede', 'nombre', v_nombre); end if;
  perform app.csst_emitir(r, pa.id, p_opciones);
  return jsonb_build_object('estado', 'votado');
end $$;

-- Resultados presenciales: la Junta registra quiénes votaron y el conteo de cada opción.
create function public.csst_resultados_presenciales(p_id uuid, p_votaron uuid[], p_conteo jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare r public.csst_procesos := app.csst_proceso_mio(p_id); k text; v int; total int := 0; votantes int;
begin
  if r.paso <> 6 or r.modalidad <> 'presencial' or r.votacion = 'terminada' then raise exception 'Solo en el paso 6 de una elección presencial' using errcode = '22023'; end if;
  update public.csst_padron set voto = (id = any(coalesce(p_votaron, '{}'))) where proceso_id = p_id and excluido is null;
  votantes := (select count(*) from public.csst_padron where proceso_id = p_id and voto);
  delete from public.csst_conteo where proceso_id = p_id;
  for k, v in select key, (value #>> '{}')::int from jsonb_each(coalesce(p_conteo, '{}'::jsonb)) loop
    if v < 0 then raise exception 'Los votos no pueden ser negativos' using errcode = '22023'; end if;
    if k <> 'nulo' and not exists (select 1 from public.csst_candidatos where id::text = k and proceso_id = p_id and estado = 'inscrito' and requisitos) then
      raise exception 'Candidato no válido' using errcode = '22023';
    end if;
    insert into public.csst_conteo (proceso_id, opcion, votos) values (p_id, k, v);
    total := total + v;
  end loop;
  if total > votantes * r.max_marcas then raise exception 'Hay más marcas (%) que las posibles (% votantes × % marcas)', total, votantes, r.max_marcas using errcode = '22023'; end if;
  update public.csst_procesos set votacion = 'terminada', votacion_abierta_en = coalesce(votacion_abierta_en, now()), votacion_cerrada_en = now(), actualizado_en = now() where id = p_id;
end $$;

-- Proclamación: ordena por votos (mayoría simple). Si hay empate en el límite entre elegidos y no elegidos o entre titulares y suplentes,
-- se pide el orden del sorteo (p_desempate: ids de candidatos en el orden que salió el sorteo).
create function public.csst_proclamar(p_id uuid, p_desempate uuid[]) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.csst_procesos := app.csst_proceso_mio(p_id); lista jsonb; votantes int; padron int; nulos int; marc int; a jsonb; b jsonb; corte int[]; c int;
begin
  if r.paso <> 7 or r.votacion <> 'terminada' then raise exception 'Primero cierra la votación' using errcode = '22023'; end if;
  select jsonb_agg(x order by (x->>'votos')::int desc, coalesce(array_position(p_desempate, (x->>'id')::uuid), 1000), x->>'nombre') into lista
  from (select jsonb_build_object('id', c.id, 'nombre', cp.apellidos_nombres, 'documento', cp.numero_documento, 'tipo_documento', cp.tipo_documento,
               'puesto', cp.puesto, 'area', cp.area, 'votos', coalesce(k.votos, 0)) x
        from public.csst_candidatos c join public.csst_padron cp on cp.id = c.padron_id
        left join public.csst_conteo k on k.proceso_id = p_id and k.opcion = c.id::text
        where c.proceso_id = p_id and c.estado = 'inscrito' and c.requisitos) t;
  -- Empates en los cortes (titulares | suplentes | resto) sin sorteo: se avisa.
  corte := array[r.titulares, r.titulares + r.suplentes];
  foreach c in array corte loop
    if c >= 1 and c < jsonb_array_length(coalesce(lista, '[]')) then
      a := lista->(c - 1); b := lista->c;
      if (a->>'votos')::int = (b->>'votos')::int and (a->>'votos')::int > 0
         and (p_desempate is null or array_position(p_desempate, (a->>'id')::uuid) is null or array_position(p_desempate, (b->>'id')::uuid) is null) then
        return jsonb_build_object('empate', true, 'votos', (a->>'votos')::int,
          'candidatos', (select jsonb_agg(e) from jsonb_array_elements(lista) e where (e->>'votos')::int = (a->>'votos')::int));
      end if;
    end if;
  end loop;
  select count(*) filter (where voto), count(*) into votantes, padron from public.csst_padron where proceso_id = p_id and excluido is null;
  select coalesce(sum(votos) filter (where opcion = 'nulo'), 0), coalesce(sum(votos) filter (where opcion <> 'nulo'), 0) into nulos, marc from public.csst_conteo where proceso_id = p_id;
  update public.csst_procesos set resultados = jsonb_build_object(
      'candidatos', coalesce(lista, '[]'::jsonb),
      'titulares', (select coalesce(jsonb_agg(e order by n), '[]'::jsonb) from jsonb_array_elements(coalesce(lista, '[]')) with ordinality t(e, n) where n <= r.titulares and (e->>'votos')::int > 0),
      'suplentes', (select coalesce(jsonb_agg(e order by n), '[]'::jsonb) from jsonb_array_elements(coalesce(lista, '[]')) with ordinality t(e, n) where n > r.titulares and n <= r.titulares + r.suplentes and (e->>'votos')::int > 0),
      'nulos', nulos, 'marcaciones', marc, 'votantes', votantes, 'padron', padron,
      'desempate', to_jsonb(p_desempate), 'proclamado_el', (now() at time zone 'America/Lima')::date),
    actualizado_en = now()
  where id = p_id;
  return jsonb_build_object('empate', false);
end $$;

create function public.csst_guardar_instalacion(p_id uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare r public.csst_procesos := app.csst_proceso_mio(p_id); cfg jsonb := public.csst_leer_config(); fer date[]; f date;
begin
  if r.paso <> 8 then raise exception 'La instalación es el paso 8' using errcode = '22023'; end if;
  select array_agg(x::date) into fer from jsonb_array_elements_text(cfg->'feriados') x;
  f := (p->>'fecha')::date;
  if f is null then raise exception 'Escribe la fecha de instalación' using errcode = '22023'; end if;
  if r.cronograma->>'eleccion' is not null and f > app.csst_mas_habiles((r.cronograma->>'eleccion')::date, (cfg->'plazos'->>'instalacion_dias_habiles')::int, fer) then
    raise exception 'La instalación debe ser dentro de los % días hábiles desde la elección (RM 245-2021-TR)', cfg->'plazos'->>'instalacion_dias_habiles' using errcode = '22023';
  end if;
  update public.csst_procesos set instalacion = p, actualizado_en = now() where id = p_id;
end $$;

create function public.csst_anular(p_id uuid, p_motivo text) returns void language plpgsql security definer set search_path = '' as $$
declare r public.csst_procesos := app.csst_proceso_mio(p_id);
begin
  if char_length(btrim(coalesce(p_motivo, ''))) < 5 then raise exception 'Escribe el motivo (al menos 5 letras)' using errcode = '22023'; end if;
  update public.csst_procesos set anulado = true, motivo_anulacion = btrim(p_motivo), enlace_token = null,
    votacion = case when votacion = 'abierta' then 'terminada' else votacion end, actualizado_en = now() where id = p_id;
end $$;

-- ───── Permisos de ejecución ─────
revoke all on function app.csst_gestiono(uuid), app.csst_plazos_base(), app.csst_feriados_base(), app.csst_es_habil(date, date[]),
  app.csst_mas_habiles(date, int, date[]), app.csst_habiles_entre(date, date, date[]), app.csst_puedo_subir(text), app.csst_puedo_ver_foto(text),
  app.csst_proceso_mio(uuid), app.csst_emitir(public.csst_procesos, uuid, uuid[]) from public, anon;
grant execute on function app.csst_gestiono(uuid), app.csst_plazos_base(), app.csst_feriados_base(), app.csst_es_habil(date, date[]),
  app.csst_mas_habiles(date, int, date[]), app.csst_habiles_entre(date, date, date[]), app.csst_puedo_subir(text), app.csst_puedo_ver_foto(text) to authenticated;
revoke all on function app.csst_emitir(public.csst_procesos, uuid, uuid[]), app.csst_proceso_mio(uuid) from authenticated;

revoke all on function public.csst_leer_config(), public.csst_guardar_config(jsonb), public.csst_personas(), public.csst_marcar(uuid, text, boolean),
  public.csst_marcar_documentos(text, text[]), public.csst_crear_proceso(jsonb), public.csst_guardar_proceso(uuid, jsonb),
  public.csst_guardar_padron(uuid, jsonb, boolean), public.csst_excluir(uuid, text), public.csst_guardar_junta(uuid, jsonb),
  public.csst_inscribir(uuid, uuid, date), public.csst_candidato(uuid, jsonb), public.csst_guardar_reclamo(uuid, jsonb),
  public.csst_resolver_reclamo(uuid, text, text), public.csst_personero(uuid, uuid, uuid, boolean), public.csst_avanzar(uuid, int),
  public.csst_votacion(uuid, text), public.csst_mi_votacion(), public.csst_votar(uuid, uuid[]), public.csst_enlace(text, text, uuid[], boolean),
  public.csst_resultados_presenciales(uuid, uuid[], jsonb), public.csst_proclamar(uuid, uuid[]), public.csst_guardar_instalacion(uuid, jsonb),
  public.csst_anular(uuid, text) from public, anon, authenticated;
grant execute on function public.csst_leer_config(), public.csst_guardar_config(jsonb), public.csst_personas(), public.csst_marcar(uuid, text, boolean),
  public.csst_marcar_documentos(text, text[]), public.csst_crear_proceso(jsonb), public.csst_guardar_proceso(uuid, jsonb),
  public.csst_guardar_padron(uuid, jsonb, boolean), public.csst_excluir(uuid, text), public.csst_guardar_junta(uuid, jsonb),
  public.csst_inscribir(uuid, uuid, date), public.csst_candidato(uuid, jsonb), public.csst_guardar_reclamo(uuid, jsonb),
  public.csst_resolver_reclamo(uuid, text, text), public.csst_personero(uuid, uuid, uuid, boolean), public.csst_avanzar(uuid, int),
  public.csst_votacion(uuid, text), public.csst_mi_votacion(), public.csst_votar(uuid, uuid[]),
  public.csst_resultados_presenciales(uuid, uuid[], jsonb), public.csst_proclamar(uuid, uuid[]), public.csst_guardar_instalacion(uuid, jsonb),
  public.csst_anular(uuid, text) to authenticated;
grant execute on function public.csst_enlace(text, text, uuid[], boolean) to service_role;
