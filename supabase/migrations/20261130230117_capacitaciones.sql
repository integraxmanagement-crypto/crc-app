-- Capacitaciones (pedido del dueño, 30/11/2026), paso 1: base de datos y seguridad.
--  · Temas de capacitación por empresa (de toda la empresa o de una sede), agrupados (De ley, Brigadistas, Comité…).
--  · Cada tema: solo evaluación, o evaluación con un video que hay que abrir antes; obligatorio u opcional; nota mínima
--    (escala de 0 a 20); una sola vez o se renueva cada N meses; lanzado o inactivo.
--  · Alcance: todos, uno o varios roles adicionales (comité, brigadistas, monitores) o una o varias áreas (con sus subáreas).
--    Las personas nuevas entran solas: a quién le toca un tema se calcula, no se guarda.
--  · Preguntas de 4 tipos (libre, opción múltiple, verdadero/falso, unir), con puntaje y opcionales que no suman.
--  · La nota se calcula EN EL SERVIDOR: las respuestas correctas nunca llegan al equipo de quien da el examen.
--  · Las respuestas libres las califica un administrador o gestor; hasta entonces el intento queda «en revisión».
-- Quién puede lo decide el rol del vínculo (app.rol_capacitaciones), como en Gestión de EPPs y de condiciones:
-- NO toca las tablas de roles ni de permisos. No cambia tablas existentes.

-- ───────────────────────── Quién puede ─────────────────────────
-- 'gestiona': crea, edita, lanza, inactiva y califica (administrador general, de sede y gestor).
-- 've': ve los indicadores (usuario gestor). 'propio': solo sus capacitaciones (usuario).
create function app.rol_capacitaciones() returns text language sql stable security definer set search_path = '' as $$
  select case (app.mi_vinculo_activo()).rol
    when 'admin_empresa' then 'gestiona' when 'admin_sede' then 'gestiona' when 'gestor' then 'gestiona'
    when 'usuario_gestor' then 've' when 'usuario' then 'propio' else null end;
$$;

-- Personas (vínculos activos) de mi empresa cuyo avance puedo ver: el administrador general, todas; los demás, las que
-- comparten alguna de sus sedes (igual que la regla de vínculos). Se arma una vez por consulta.
create function app.cap_vinculos_visibles() returns setof uuid language sql stable security definer set search_path = '' as $$
  select v.id from public.vinculos v
  where v.empresa_id = (select app.mi_empresa()) and v.estado = 'activo'
    and ((select app.soy_general()) or v.id in (select app.mis_vinculos_por_sede()) or v.id = (select (app.mi_vinculo_activo()).id));
$$;

-- ───────────────────────── Tablas ─────────────────────────
create table public.cap_grupos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  nombre text not null check (char_length(btrim(nombre)) between 2 and 60),
  orden smallint not null default 0,
  vigente boolean not null default true,
  creado_en timestamptz not null default now()
);
create unique index cap_grupos_nombre on public.cap_grupos (empresa_id, lower(btrim(nombre)));

create table public.cap_temas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  sede_id uuid references public.sedes (id) on delete restrict,        -- null: toda la empresa
  grupo_id uuid not null references public.cap_grupos (id) on delete restrict,
  titulo text not null check (char_length(btrim(titulo)) between 3 and 120),
  descripcion text check (descripcion is null or char_length(descripcion) <= 1000),
  con_video boolean not null default false,
  video_url text check (video_url is null or (video_url ~* '^https?://[^\s]+$' and char_length(video_url) <= 500)),
  obligatorio boolean not null default true,
  nota_minima numeric(4,1) not null default 14 check (nota_minima between 0 and 20),
  vigencia_meses smallint check (vigencia_meses is null or vigencia_meses between 1 and 120),
  alcance_tipo text not null default 'todos' check (alcance_tipo in ('todos', 'roles', 'areas')),
  alcance_roles text[] not null default '{}',
  alcance_areas uuid[] not null default '{}',
  estado text not null default 'inactivo' check (estado in ('lanzado', 'inactivo')),
  lanzado_en timestamptz,
  creado_por uuid not null references public.personas (id),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  check (con_video = (video_url is not null)),
  check (alcance_roles <@ array['miembro_comite', 'brigadista', 'monitor_seguridad']::text[]),
  check ((alcance_tipo = 'roles') = (cardinality(alcance_roles) > 0)),
  check ((alcance_tipo = 'areas') = (cardinality(alcance_areas) > 0))
);
create index cap_temas_empresa on public.cap_temas (empresa_id, estado);

-- Las respuestas correctas («clave») están aquí: esta tabla solo la leen quienes pueden editar el tema.
create table public.cap_preguntas (
  id uuid primary key default gen_random_uuid(),
  tema_id uuid not null references public.cap_temas (id) on delete cascade,
  orden smallint not null,
  tipo text not null check (tipo in ('libre', 'multiple', 'vf', 'unir')),
  enunciado text not null check (char_length(btrim(enunciado)) between 3 and 1000),
  opciones jsonb,
  clave jsonb,
  puntaje numeric(5,2) not null check (puntaje between 0 and 100),
  opcional boolean not null default false,
  check (opcional = (puntaje = 0)),
  unique (tema_id, orden)
);

-- Cada examen enviado. Guarda una copia de las preguntas (sin las respuestas correctas) para el PDF y para que
-- un cambio posterior del tema no altere lo que la persona contestó.
create table public.cap_intentos (
  id uuid primary key default gen_random_uuid(),
  tema_id uuid not null references public.cap_temas (id) on delete restrict,
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  vinculo_id uuid not null references public.vinculos (id) on delete restrict,
  persona_id uuid not null references public.personas (id) on delete restrict,
  enviado_en timestamptz not null default now(),
  preguntas jsonb not null,
  respuestas jsonb not null,
  detalle jsonb not null,
  puntaje_obtenido numeric(6,2),
  puntaje_maximo numeric(6,2) not null,
  nota numeric(4,1) check (nota is null or nota between 0 and 20),
  nota_minima numeric(4,1) not null,
  estado text not null check (estado in ('en_revision', 'aprobado', 'desaprobado')),
  revisado_por uuid references public.personas (id),
  revisado_en timestamptz,
  check ((estado = 'en_revision') = (nota is null))
);
create index cap_intentos_tema_persona on public.cap_intentos (tema_id, persona_id, enviado_en);
create index cap_intentos_empresa on public.cap_intentos (empresa_id, estado);
create index cap_intentos_vinculo on public.cap_intentos (vinculo_id);

-- Cuándo abrió cada persona el video de un tema (requisito para dar el examen).
create table public.cap_videos_abiertos (
  tema_id uuid not null references public.cap_temas (id) on delete cascade,
  persona_id uuid not null references public.personas (id) on delete cascade,
  abierto_en timestamptz not null default now(),
  primary key (tema_id, persona_id)
);

-- ───────────────────────── A quién le toca y en qué estado está ─────────────────────────
-- ¿El tema alcanza a esta persona? (sin mirar si está lanzado). Sede: la del tema, o toda la empresa; el administrador
-- general pertenece a todas las sedes. Alcance: todos, sus roles adicionales, o su área o una de sus subáreas.
create function app.cap_alcanza(t public.cap_temas, v public.vinculos) returns boolean
language sql stable security definer set search_path = '' as $$
  select t.empresa_id = v.empresa_id and v.estado = 'activo'
    and (t.sede_id is null or v.rol = 'admin_empresa'
         or exists (select 1 from public.vinculos_sedes vs where vs.vinculo_id = v.id and vs.sede_id = t.sede_id))
    and case t.alcance_tipo
          when 'todos' then true
          when 'roles' then exists (select 1 from public.etiquetas_persona e where e.vinculo_id = v.id and e.etiqueta = any (t.alcance_roles))
          when 'areas' then v.unidad_id is not null
                            and exists (select 1 from unnest(t.alcance_areas) a where v.unidad_id in (select app.rama_unidad(a)))
          else false end;
$$;

-- Estado de una persona en un tema: 'aprobado' (un intento aprobado y vigente), 'en_revision', 'vencido' (aprobó pero
-- venció la vigencia), 'desaprobado' (lo dio y no llegó a la nota mínima) o 'pendiente' (nunca lo dio).
-- Devuelve también la nota que cuenta (la mejor) y el intento al que corresponde.
create function app.cap_estado(p_tema uuid, p_persona uuid, p_vigencia smallint)
returns table (estado text, nota numeric, intento_id uuid, enviado_en timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare desde timestamptz := case when p_vigencia is null then '-infinity'::timestamptz else now() - make_interval(months => p_vigencia) end;
begin
  return query select 'aprobado'::text, i.nota, i.id, i.enviado_en from public.cap_intentos i
    where i.tema_id = p_tema and i.persona_id = p_persona and i.estado = 'aprobado' and i.enviado_en > desde
    order by i.nota desc, i.enviado_en desc limit 1;
  if found then return; end if;
  return query select 'en_revision'::text, null::numeric, i.id, i.enviado_en from public.cap_intentos i
    where i.tema_id = p_tema and i.persona_id = p_persona and i.estado = 'en_revision' and i.enviado_en > desde
    order by i.enviado_en desc limit 1;
  if found then return; end if;
  return query select 'vencido'::text, i.nota, i.id, i.enviado_en from public.cap_intentos i
    where i.tema_id = p_tema and i.persona_id = p_persona and i.estado = 'aprobado'
    order by i.enviado_en desc limit 1;
  if found then return; end if;
  return query select 'desaprobado'::text, i.nota, i.id, i.enviado_en from public.cap_intentos i
    where i.tema_id = p_tema and i.persona_id = p_persona and i.estado = 'desaprobado'
    order by i.nota desc, i.enviado_en desc limit 1;
  if found then return; end if;
  return query select 'pendiente'::text, null::numeric, null::uuid, null::timestamptz;
end $$;

-- Temas que me tocan (lanzados). Se arma una vez por consulta.
create function app.cap_mis_temas() returns setof uuid language sql stable security definer set search_path = '' as $$
  select t.id from public.cap_temas t, (select app.mi_vinculo_activo() as v) m
  where (m.v).id is not null and t.estado = 'lanzado' and app.cap_alcanza(t, m.v);
$$;

-- Temas que veo como administrador, gestor o usuario gestor: de toda la empresa o de una sede que puedo ver.
create function app.cap_temas_visibles() returns setof uuid language sql stable security definer set search_path = '' as $$
  select t.id from public.cap_temas t
  where (select app.rol_capacitaciones()) in ('gestiona', 've') and t.empresa_id = (select app.mi_empresa())
    and (t.sede_id is null or t.sede_id in (select app.mis_sedes_visibles()));
$$;

-- ¿Puedo crear o editar este tema? Uno de toda la empresa, solo el administrador general; uno de sede, quien tiene esa sede.
create function app.cap_puedo_editar(p_empresa uuid, p_sede uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(app.rol_capacitaciones() = 'gestiona' and p_empresa = app.mi_empresa()
    and case when p_sede is null then (app.mi_vinculo_activo()).rol = 'admin_empresa'
             else exists (select 1 from public.sedes s where s.id = p_sede and s.empresa_id = p_empresa and s.activa) and app.puedo_sede(p_sede) end, false);
$$;

-- ───────────────────────── Reglas de lectura ─────────────────────────
alter table public.cap_grupos enable row level security;
alter table public.cap_temas enable row level security;
alter table public.cap_preguntas enable row level security;
alter table public.cap_intentos enable row level security;
alter table public.cap_videos_abiertos enable row level security;

create policy "Capacitaciones: grupos de mi empresa" on public.cap_grupos for select to authenticated using (
  empresa_id = (select app.mi_empresa()));
create policy "Capacitaciones: temas visibles o que me tocan" on public.cap_temas for select to authenticated using (
  id in (select app.cap_temas_visibles()) or id in (select app.cap_mis_temas()));
-- Las preguntas con sus respuestas correctas: solo quien puede editar el tema.
create policy "Capacitaciones: preguntas de temas que edito" on public.cap_preguntas for select to authenticated using (
  exists (select 1 from public.cap_temas t where t.id = cap_preguntas.tema_id and app.cap_puedo_editar(t.empresa_id, t.sede_id)));
-- Intentos: los míos; los de otras personas, solo quien gestiona y puede ver a esa persona.
create policy "Capacitaciones: mis intentos o los que gestiono" on public.cap_intentos for select to authenticated using (
  persona_id = (select auth.uid())
  or ((select app.rol_capacitaciones()) = 'gestiona' and empresa_id = (select app.mi_empresa())
      and vinculo_id in (select app.cap_vinculos_visibles()) and tema_id in (select app.cap_temas_visibles())));
create policy "Capacitaciones: mis videos abiertos" on public.cap_videos_abiertos for select to authenticated using (
  persona_id = (select auth.uid()));

revoke all on public.cap_grupos, public.cap_temas, public.cap_preguntas, public.cap_intentos, public.cap_videos_abiertos from anon, public, authenticated;
grant select on public.cap_grupos, public.cap_temas, public.cap_preguntas, public.cap_intentos, public.cap_videos_abiertos to authenticated;

-- ───────────────────────── Grupos ─────────────────────────
-- Crea los grupos de partida la primera vez que alguien que gestiona abre la sección.
create function public.cap_preparar() returns void language plpgsql security definer set search_path = '' as $$
declare emp uuid := app.mi_empresa();
begin
  if emp is null or app.rol_capacitaciones() is distinct from 'gestiona' then return; end if;
  if exists (select 1 from public.cap_grupos where empresa_id = emp) then return; end if;
  insert into public.cap_grupos (empresa_id, nombre, orden) values
    (emp, 'De ley', 1), (emp, 'Brigadistas', 2), (emp, 'Comité', 3), (emp, 'Otros', 4)
  on conflict do nothing;
end $$;

create function public.cap_guardar_grupo(p_id uuid, p_nombre text, p_vigente boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare emp uuid := app.mi_empresa(); nuevo uuid;
begin
  if emp is null or app.rol_capacitaciones() is distinct from 'gestiona' then raise exception 'No autorizado' using errcode = '42501'; end if;
  if char_length(btrim(coalesce(p_nombre, ''))) not between 2 and 60 then raise exception 'El nombre del grupo debe tener entre 2 y 60 letras.' using errcode = '22023'; end if;
  if exists (select 1 from public.cap_grupos where empresa_id = emp and lower(btrim(nombre)) = lower(btrim(p_nombre)) and id is distinct from p_id) then
    raise exception 'Ya hay un grupo con ese nombre.' using errcode = '22023';
  end if;
  if p_id is null then
    insert into public.cap_grupos (empresa_id, nombre, orden, vigente)
    values (emp, btrim(p_nombre), coalesce((select max(orden) + 1 from public.cap_grupos where empresa_id = emp), 1), coalesce(p_vigente, true))
    returning id into nuevo;
    return nuevo;
  end if;
  update public.cap_grupos set nombre = btrim(p_nombre), vigente = coalesce(p_vigente, vigente) where id = p_id and empresa_id = emp;
  if not found then raise exception 'No autorizado' using errcode = '42501'; end if;
  return p_id;
end $$;

-- ───────────────────────── Crear y editar temas ─────────────────────────
-- Revisa una pregunta y la devuelve ordenada. Lanza un error en simple si algo falta.
create function app.cap_pregunta_valida(q jsonb, n integer) returns jsonb language plpgsql immutable set search_path = '' as $$
declare
  tipo text := q ->> 'tipo'; enun text := btrim(coalesce(q ->> 'enunciado', ''));
  opcional boolean := coalesce((q ->> 'opcional')::boolean, false);
  pts numeric := case when opcional then 0 else coalesce((q ->> 'puntaje')::numeric, 0) end;
  ops jsonb := q -> 'opciones'; clave jsonb := q -> 'clave'; ids text[]; izq text[]; der text[]; e jsonb;
begin
  if tipo is null or tipo not in ('libre', 'multiple', 'vf', 'unir') then raise exception 'Pregunta %: elige el tipo.', n using errcode = '22023'; end if;
  if char_length(enun) not between 3 and 1000 then raise exception 'Pregunta %: escribe el enunciado (3 a 1000 letras).', n using errcode = '22023'; end if;
  if not opcional and (pts <= 0 or pts > 100) then raise exception 'Pregunta %: ponle un puntaje mayor que 0 (máximo 100).', n using errcode = '22023'; end if;
  if tipo = 'libre' then
    ops := null; clave := null;
  elsif tipo = 'vf' then
    ops := null;
    if jsonb_typeof(clave) is distinct from 'boolean' then raise exception 'Pregunta %: marca si es verdadero o falso.', n using errcode = '22023'; end if;
  elsif tipo = 'multiple' then
    if jsonb_typeof(ops) is distinct from 'array' or jsonb_array_length(ops) not between 2 and 10 then
      raise exception 'Pregunta %: pon entre 2 y 10 opciones.', n using errcode = '22023';
    end if;
    for e in select * from jsonb_array_elements(ops) loop
      if char_length(coalesce(e ->> 'id', '')) not between 1 and 12 or char_length(btrim(coalesce(e ->> 'texto', ''))) not between 1 and 300 then
        raise exception 'Pregunta %: cada opción necesita un texto (máximo 300 letras).', n using errcode = '22023';
      end if;
    end loop;
    select array_agg(x ->> 'id') into ids from jsonb_array_elements(ops) x;
    if cardinality(ids) <> (select count(distinct u) from unnest(ids) u) then raise exception 'Pregunta %: hay opciones repetidas.', n using errcode = '22023'; end if;
    if jsonb_typeof(clave) is distinct from 'array' or jsonb_array_length(clave) = 0
       or exists (select 1 from jsonb_array_elements_text(clave) c where c <> all (ids)) then
      raise exception 'Pregunta %: marca al menos una opción correcta.', n using errcode = '22023';
    end if;
  else -- unir
    if jsonb_typeof(ops -> 'izquierda') is distinct from 'array' or jsonb_typeof(ops -> 'derecha') is distinct from 'array'
       or jsonb_array_length(ops -> 'izquierda') not between 2 and 10 or jsonb_array_length(ops -> 'derecha') not between 2 and 10 then
      raise exception 'Pregunta %: pon entre 2 y 10 elementos en cada columna.', n using errcode = '22023';
    end if;
    for e in select * from jsonb_array_elements((ops -> 'izquierda') || (ops -> 'derecha')) loop
      if char_length(coalesce(e ->> 'id', '')) not between 1 and 12 or char_length(btrim(coalesce(e ->> 'texto', ''))) not between 1 and 300 then
        raise exception 'Pregunta %: cada elemento necesita un texto (máximo 300 letras).', n using errcode = '22023';
      end if;
    end loop;
    select array_agg(x ->> 'id') into izq from jsonb_array_elements(ops -> 'izquierda') x;
    select array_agg(x ->> 'id') into der from jsonb_array_elements(ops -> 'derecha') x;
    if jsonb_typeof(clave) is distinct from 'object'
       or (select count(*) from jsonb_object_keys(clave)) <> cardinality(izq)
       or exists (select 1 from unnest(izq) i where (clave ->> i) is null or (clave ->> i) <> all (der)) then
      raise exception 'Pregunta %: une cada elemento de la izquierda con uno de la derecha.', n using errcode = '22023';
    end if;
  end if;
  return jsonb_build_object('tipo', tipo, 'enunciado', enun, 'opciones', ops, 'clave', clave, 'puntaje', pts, 'opcional', opcional);
end $$;

-- Crea (p_id null) o edita un tema con todas sus preguntas. Si alguien ya dio el examen, las preguntas no se pueden
-- cambiar (para que todos sean evaluados con el mismo examen): para otro examen se crea un tema nuevo.
create function public.cap_guardar_tema(p_id uuid, p_datos jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  emp uuid := app.mi_empresa(); t public.cap_temas; sede uuid := nullif(p_datos ->> 'sede_id', '')::uuid;
  grupo uuid := nullif(p_datos ->> 'grupo_id', '')::uuid; v_video boolean := coalesce((p_datos ->> 'con_video')::boolean, false);
  url text := nullif(btrim(coalesce(p_datos ->> 'video_url', '')), ''); alc text := coalesce(p_datos -> 'alcance' ->> 'tipo', 'todos');
  roles text[] := '{}'; areas uuid[] := '{}'; pregs jsonb := '[]'; q jsonb; n integer := 0; nuevo uuid; hay_intentos boolean := false;
  vig smallint := nullif(p_datos ->> 'vigencia_meses', '')::smallint; minima numeric := coalesce((p_datos ->> 'nota_minima')::numeric, 14);
begin
  if p_datos is null or length(p_datos::text) > 200000 then raise exception 'El tema es demasiado grande.' using errcode = '22023'; end if;
  if p_id is not null then
    select * into t from public.cap_temas where id = p_id;
    if t.id is null or not app.cap_puedo_editar(t.empresa_id, t.sede_id) then raise exception 'No autorizado' using errcode = '42501'; end if;
    hay_intentos := exists (select 1 from public.cap_intentos where tema_id = p_id);
  end if;
  if not app.cap_puedo_editar(emp, sede) then raise exception 'No autorizado' using errcode = '42501'; end if;
  if char_length(btrim(coalesce(p_datos ->> 'titulo', ''))) not between 3 and 120 then raise exception 'Escribe el título del tema (3 a 120 letras).' using errcode = '22023'; end if;
  if not exists (select 1 from public.cap_grupos where id = grupo and empresa_id = emp and vigente) then raise exception 'Elige el grupo del tema.' using errcode = '22023'; end if;
  if v_video and (url is null or url !~* '^https?://[^\s]+$' or char_length(url) > 500) then
    raise exception 'Pega el enlace del video (debe empezar con https://).' using errcode = '22023';
  end if;
  if minima not between 0 and 20 then raise exception 'La nota mínima va de 0 a 20.' using errcode = '22023'; end if;
  if vig is not null and vig not between 1 and 120 then raise exception 'La renovación va de 1 a 120 meses.' using errcode = '22023'; end if;
  if alc = 'roles' then
    select coalesce(array_agg(distinct r), '{}') into roles from jsonb_array_elements_text(coalesce(p_datos -> 'alcance' -> 'roles', '[]')) r;
    if cardinality(roles) = 0 or not roles <@ array['miembro_comite', 'brigadista', 'monitor_seguridad'] then
      raise exception 'Elige a qué roles adicionales aplica.' using errcode = '22023';
    end if;
  elsif alc = 'areas' then
    select coalesce(array_agg(distinct a::uuid), '{}') into areas from jsonb_array_elements_text(coalesce(p_datos -> 'alcance' -> 'areas', '[]')) a;
    if cardinality(areas) = 0 or exists (select 1 from unnest(areas) a where not exists (select 1 from public.unidades u where u.id = a and u.empresa_id = emp)) then
      raise exception 'Elige a qué áreas aplica.' using errcode = '22023';
    end if;
  elsif alc <> 'todos' then
    raise exception 'Elige a quién aplica el tema.' using errcode = '22023';
  end if;
  if jsonb_typeof(coalesce(p_datos -> 'preguntas', '[]')) <> 'array' or jsonb_array_length(coalesce(p_datos -> 'preguntas', '[]')) > 100 then
    raise exception 'Un tema puede tener hasta 100 preguntas.' using errcode = '22023';
  end if;
  for q in select * from jsonb_array_elements(coalesce(p_datos -> 'preguntas', '[]')) loop
    n := n + 1;
    pregs := pregs || jsonb_build_array(app.cap_pregunta_valida(q, n));
  end loop;
  if hay_intentos and pregs is distinct from (
       select coalesce(jsonb_agg(jsonb_build_object('tipo', p.tipo, 'enunciado', p.enunciado, 'opciones', p.opciones, 'clave', p.clave,
                                                   'puntaje', p.puntaje, 'opcional', p.opcional) order by p.orden), '[]')
       from public.cap_preguntas p where p.tema_id = p_id) then
    raise exception 'Ya hay personas que dieron este examen: las preguntas no se pueden cambiar. Si necesitas otro examen, crea un tema nuevo.' using errcode = '22023';
  end if;

  if p_id is null then
    insert into public.cap_temas (empresa_id, sede_id, grupo_id, titulo, descripcion, con_video, video_url, obligatorio, nota_minima,
                                  vigencia_meses, alcance_tipo, alcance_roles, alcance_areas, creado_por)
    values (emp, sede, grupo, btrim(p_datos ->> 'titulo'), nullif(btrim(coalesce(p_datos ->> 'descripcion', '')), ''), v_video,
            case when v_video then url end, coalesce((p_datos ->> 'obligatorio')::boolean, true), minima, vig, alc, roles, areas, (select auth.uid()))
    returning id into nuevo;
  else
    update public.cap_temas set sede_id = sede, grupo_id = grupo, titulo = btrim(p_datos ->> 'titulo'),
      descripcion = nullif(btrim(coalesce(p_datos ->> 'descripcion', '')), ''), con_video = v_video,
      video_url = case when v_video then url end, obligatorio = coalesce((p_datos ->> 'obligatorio')::boolean, true),
      nota_minima = minima, vigencia_meses = vig, alcance_tipo = alc, alcance_roles = roles, alcance_areas = areas, actualizado_en = now()
    where id = p_id;
    nuevo := p_id;
  end if;
  if not hay_intentos then
    delete from public.cap_preguntas where tema_id = nuevo;
    insert into public.cap_preguntas (tema_id, orden, tipo, enunciado, opciones, clave, puntaje, opcional)
    select nuevo, o::smallint, x ->> 'tipo', x ->> 'enunciado', x -> 'opciones', x -> 'clave', (x ->> 'puntaje')::numeric, (x ->> 'opcional')::boolean
    from jsonb_array_elements(pregs) with ordinality as e(x, o);
  end if;
  return nuevo;
end $$;

-- Lanzar o pasar a inactivo. Para lanzar hace falta al menos una pregunta que sume nota.
create function public.cap_cambiar_estado(p_tema uuid, p_estado text) returns void language plpgsql security definer set search_path = '' as $$
declare t public.cap_temas;
begin
  select * into t from public.cap_temas where id = p_tema;
  if t.id is null or not app.cap_puedo_editar(t.empresa_id, t.sede_id) then raise exception 'No autorizado' using errcode = '42501'; end if;
  if p_estado not in ('lanzado', 'inactivo') then raise exception 'El estado debe ser «lanzado» o «inactivo».' using errcode = '22023'; end if;
  if p_estado = 'lanzado' and not exists (select 1 from public.cap_preguntas where tema_id = p_tema and not opcional) then
    raise exception 'Para lanzar el tema agrega al menos una pregunta con puntaje.' using errcode = '22023';
  end if;
  update public.cap_temas set estado = p_estado, lanzado_en = case when p_estado = 'lanzado' then coalesce(lanzado_en, now()) else lanzado_en end,
    actualizado_en = now() where id = p_tema;
end $$;

-- ───────────────────────── Dar el examen ─────────────────────────
-- ¿Me toca este tema y está lanzado? Devuelve el tema o lanza «No autorizado».
create function app.cap_tema_para_mi(p_tema uuid) returns public.cap_temas language plpgsql stable security definer set search_path = '' as $$
declare t public.cap_temas; v public.vinculos := app.mi_vinculo_activo();
begin
  select * into t from public.cap_temas where id = p_tema;
  if t.id is null or v.id is null or t.estado <> 'lanzado' or not app.cap_alcanza(t, v) then
    raise exception 'Este tema no está disponible para ti.' using errcode = '42501';
  end if;
  return t;
end $$;

create function public.cap_abrir_video(p_tema uuid) returns timestamptz language plpgsql security definer set search_path = '' as $$
declare t public.cap_temas := app.cap_tema_para_mi(p_tema); cuando timestamptz;
begin
  if not t.con_video then raise exception 'Este tema no tiene video.' using errcode = '22023'; end if;
  insert into public.cap_videos_abiertos (tema_id, persona_id) values (p_tema, (select auth.uid())) on conflict do nothing;
  select abierto_en into cuando from public.cap_videos_abiertos where tema_id = p_tema and persona_id = (select auth.uid());
  return cuando;
end $$;

-- El examen para darlo: preguntas SIN las respuestas correctas. En «unir», la columna derecha sale desordenada.
create function public.cap_examen(p_tema uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare t public.cap_temas := app.cap_tema_para_mi(p_tema); abierto timestamptz; est record;
begin
  select abierto_en into abierto from public.cap_videos_abiertos where tema_id = p_tema and persona_id = (select auth.uid());
  select * into est from app.cap_estado(p_tema, (select auth.uid()), t.vigencia_meses);
  return jsonb_build_object(
    'tema', jsonb_build_object('id', t.id, 'titulo', t.titulo, 'descripcion', t.descripcion, 'con_video', t.con_video, 'video_url', t.video_url,
                               'nota_minima', t.nota_minima, 'obligatorio', t.obligatorio, 'vigencia_meses', t.vigencia_meses),
    'video_abierto_en', abierto,
    'estado', est.estado, 'nota', est.nota,
    'puede_dar', (not t.con_video or abierto is not null) and est.estado not in ('aprobado', 'en_revision'),
    'preguntas', case when t.con_video and abierto is null then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'tipo', p.tipo, 'enunciado', p.enunciado, 'puntaje', p.puntaje, 'opcional', p.opcional,
        'opciones', case p.tipo
          when 'unir' then jsonb_build_object('izquierda', p.opciones -> 'izquierda',
            'derecha', (select jsonb_agg(d order by md5(p.id::text || (d ->> 'id'))) from jsonb_array_elements(p.opciones -> 'derecha') d))
          else p.opciones end) order by p.orden)
      from public.cap_preguntas p where p.tema_id = t.id), '[]'::jsonb) end);
end $$;

-- Recalcula la nota y el estado de un intento a partir de su detalle.
create function app.cap_cerrar_nota(p_detalle jsonb, p_maximo numeric, p_minima numeric, out obtenido numeric, out nota numeric, out estado text)
language plpgsql immutable set search_path = '' as $$
begin
  obtenido := coalesce((select sum((d ->> 'obtenido')::numeric) from jsonb_array_elements(p_detalle) d
                        where not (d ->> 'opcional')::boolean and d ->> 'obtenido' is not null), 0);
  if exists (select 1 from jsonb_array_elements(p_detalle) d where (d ->> 'pendiente')::boolean) then
    nota := null; estado := 'en_revision';
  else
    nota := case when p_maximo > 0 then round(20 * obtenido / p_maximo, 1) else 0 end;
    estado := case when nota >= p_minima then 'aprobado' else 'desaprobado' end;
  end if;
end $$;

-- Envía el examen: el servidor lo califica y devuelve el resultado (qué salió bien o mal, sin decir la respuesta correcta).
create function public.cap_enviar_examen(p_tema uuid, p_respuestas jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  t public.cap_temas := app.cap_tema_para_mi(p_tema); v public.vinculos := app.mi_vinculo_activo(); est record;
  p public.cap_preguntas; r jsonb; ok boolean; pts numeric; aciertos integer; total integer; pend boolean;
  detalle jsonb := '[]'; snapshot jsonb := '[]'; maximo numeric := 0; c record; nuevo uuid; resp jsonb := '{}';
begin
  if p_respuestas is null or jsonb_typeof(p_respuestas) <> 'object' or length(p_respuestas::text) > 100000 then
    raise exception 'Las respuestas no son válidas.' using errcode = '22023';
  end if;
  if t.con_video and not exists (select 1 from public.cap_videos_abiertos where tema_id = p_tema and persona_id = v.persona_id) then
    raise exception 'Primero abre el video de la capacitación.' using errcode = '22023';
  end if;
  select * into est from app.cap_estado(p_tema, v.persona_id, t.vigencia_meses);
  if est.estado = 'aprobado' then raise exception 'Ya aprobaste este tema.' using errcode = '22023'; end if;
  if est.estado = 'en_revision' then raise exception 'Tu examen anterior está en revisión: espera la nota antes de darlo de nuevo.' using errcode = '22023'; end if;
  for p in select * from public.cap_preguntas where tema_id = p_tema order by orden loop
    r := p_respuestas -> p.id::text; ok := null; pts := 0; pend := false;
    if p.tipo = 'vf' then
      ok := coalesce(jsonb_typeof(r) = 'boolean' and r = p.clave, false);
      pts := case when ok then p.puntaje else 0 end;
    elsif p.tipo = 'multiple' then
      ok := coalesce(jsonb_typeof(r) = 'array' and (select coalesce(array_agg(distinct x order by x), '{}') from jsonb_array_elements_text(r) x)
                                         = (select array_agg(distinct x order by x) from jsonb_array_elements_text(p.clave) x), false);
      pts := case when ok then p.puntaje else 0 end;
    elsif p.tipo = 'unir' then
      select count(*) into total from jsonb_object_keys(p.clave);
      aciertos := case when jsonb_typeof(r) = 'object' then (select count(*) from jsonb_each_text(p.clave) k where r ->> k.key = k.value) else 0 end;
      ok := aciertos = total;
      pts := round(p.puntaje * aciertos / greatest(total, 1), 2);
    else -- libre: si escribió algo, lo califica después un administrador o gestor
      r := case when jsonb_typeof(r) = 'string' and char_length(btrim(r #>> '{}')) > 0 then to_jsonb(left(btrim(r #>> '{}'), 4000)) else null end;
      pend := r is not null and not p.opcional;
      pts := case when pend then null else 0 end;
    end if;
    if r is not null then resp := resp || jsonb_build_object(p.id::text, r); end if;
    if not p.opcional then maximo := maximo + p.puntaje; end if;
    detalle := detalle || jsonb_build_array(jsonb_build_object('id', p.id, 'correcta', case when p.opcional then null else ok end,
      'obtenido', case when p.opcional then null else pts end, 'puntaje', p.puntaje, 'opcional', p.opcional, 'pendiente', pend,
      'parcial', p.tipo = 'unir' and not p.opcional and pts > 0 and not ok));
    snapshot := snapshot || jsonb_build_array(jsonb_build_object('id', p.id, 'tipo', p.tipo, 'enunciado', p.enunciado, 'puntaje', p.puntaje,
      'opcional', p.opcional, 'opciones', p.opciones));
  end loop;
  if maximo = 0 then raise exception 'Este tema no tiene preguntas evaluadas.' using errcode = '22023'; end if;
  select * into c from app.cap_cerrar_nota(detalle, maximo, t.nota_minima);
  insert into public.cap_intentos (tema_id, empresa_id, vinculo_id, persona_id, preguntas, respuestas, detalle, puntaje_obtenido, puntaje_maximo,
                                   nota, nota_minima, estado)
  values (t.id, t.empresa_id, v.id, v.persona_id, snapshot, resp, detalle, c.obtenido, maximo, c.nota, t.nota_minima, c.estado)
  returning id into nuevo;
  return jsonb_build_object('intento_id', nuevo, 'estado', c.estado, 'nota', c.nota, 'nota_minima', t.nota_minima,
                            'puntaje_obtenido', c.obtenido, 'puntaje_maximo', maximo, 'detalle', detalle);
end $$;

-- Calificar las respuestas libres de un intento en revisión (quien gestiona; nunca el propio examen).
create function public.cap_calificar(p_intento uuid, p_puntajes jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare i public.cap_intentos; d jsonb; nuevo jsonb := '[]'; val numeric; c record;
begin
  select * into i from public.cap_intentos where id = p_intento;
  if i.id is null or app.rol_capacitaciones() is distinct from 'gestiona' or i.empresa_id is distinct from app.mi_empresa()
     or i.vinculo_id not in (select app.cap_vinculos_visibles()) or i.tema_id not in (select app.cap_temas_visibles()) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  if i.persona_id = (select auth.uid()) then raise exception 'No puedes calificar tu propio examen.' using errcode = '42501'; end if;
  if i.estado <> 'en_revision' then raise exception 'Este examen ya tiene nota.' using errcode = '22023'; end if;
  for d in select * from jsonb_array_elements(i.detalle) loop
    if (d ->> 'pendiente')::boolean then
      val := nullif(p_puntajes ->> (d ->> 'id'), '')::numeric;
      if val is null or val < 0 or val > (d ->> 'puntaje')::numeric then
        raise exception 'Pon un puntaje de 0 a % en cada respuesta libre.', (d ->> 'puntaje') using errcode = '22023';
      end if;
      d := d || jsonb_build_object('obtenido', val, 'pendiente', false, 'correcta', val >= (d ->> 'puntaje')::numeric, 'parcial', val > 0 and val < (d ->> 'puntaje')::numeric);
    end if;
    nuevo := nuevo || jsonb_build_array(d);
  end loop;
  select * into c from app.cap_cerrar_nota(nuevo, i.puntaje_maximo, i.nota_minima);
  update public.cap_intentos set detalle = nuevo, puntaje_obtenido = c.obtenido, nota = c.nota, estado = c.estado,
    revisado_por = (select auth.uid()), revisado_en = now()
  where id = p_intento;
  return jsonb_build_object('estado', c.estado, 'nota', c.nota);
end $$;

-- ───────────────────────── Lecturas para las pantallas ─────────────────────────
-- Mis capacitaciones: los temas lanzados que me tocan, con mi estado en cada uno.
create function public.cap_mis_capacitaciones() returns table (
  tema_id uuid, titulo text, grupo text, obligatorio boolean, con_video boolean, nota_minima numeric, vigencia_meses smallint,
  estado text, nota numeric, intento_id uuid, enviado_en timestamptz
) language sql stable security definer set search_path = '' as $$
  select t.id, t.titulo, g.nombre, t.obligatorio, t.con_video, t.nota_minima, t.vigencia_meses, e.estado, e.nota, e.intento_id, e.enviado_en
  from public.cap_temas t join public.cap_grupos g on g.id = t.grupo_id
  cross join lateral app.cap_estado(t.id, (select auth.uid()), t.vigencia_meses) e
  where t.id in (select app.cap_mis_temas())
  order by t.obligatorio desc, g.orden, t.titulo;
$$;

-- Matriz para indicadores y «detalle por trabajador»: una fila por persona y tema que le toca (los que no le tocan son «NA»).
create function public.cap_matriz() returns table (
  vinculo_id uuid, persona_id uuid, apellidos_nombres text, unidad_id uuid, area text, sedes uuid[],
  tema_id uuid, estado text, nota numeric, intento_id uuid, enviado_en timestamptz
) language plpgsql stable security definer set search_path = '' as $$
begin
  if coalesce(app.rol_capacitaciones(), '') not in ('gestiona', 've') then raise exception 'No autorizado' using errcode = '42501'; end if;
  return query
  select v.id, v.persona_id, p.apellidos_nombres, v.unidad_id, v.area,
         case when v.rol = 'admin_empresa' then null else (select array_agg(vs.sede_id) from public.vinculos_sedes vs where vs.vinculo_id = v.id) end,
         t.id, e.estado, e.nota, e.intento_id, e.enviado_en
  from public.vinculos v
  join public.personas p on p.id = v.persona_id
  join public.cap_temas t on t.estado = 'lanzado' and t.id in (select app.cap_temas_visibles()) and app.cap_alcanza(t, v)
  cross join lateral app.cap_estado(t.id, v.persona_id, t.vigencia_meses) e
  where v.id in (select app.cap_vinculos_visibles());
end $$;

revoke all on function app.rol_capacitaciones(), app.cap_vinculos_visibles(), app.cap_alcanza(public.cap_temas, public.vinculos),
  app.cap_estado(uuid, uuid, smallint), app.cap_mis_temas(), app.cap_temas_visibles(), app.cap_puedo_editar(uuid, uuid),
  app.cap_pregunta_valida(jsonb, integer), app.cap_tema_para_mi(uuid), app.cap_cerrar_nota(jsonb, numeric, numeric) from public, anon;
grant execute on function app.rol_capacitaciones(), app.cap_vinculos_visibles(), app.cap_alcanza(public.cap_temas, public.vinculos),
  app.cap_estado(uuid, uuid, smallint), app.cap_mis_temas(), app.cap_temas_visibles(), app.cap_puedo_editar(uuid, uuid),
  app.cap_pregunta_valida(jsonb, integer), app.cap_tema_para_mi(uuid), app.cap_cerrar_nota(jsonb, numeric, numeric) to authenticated;
revoke all on function public.cap_preparar(), public.cap_guardar_grupo(uuid, text, boolean), public.cap_guardar_tema(uuid, jsonb),
  public.cap_cambiar_estado(uuid, text), public.cap_abrir_video(uuid), public.cap_examen(uuid), public.cap_enviar_examen(uuid, jsonb),
  public.cap_calificar(uuid, jsonb), public.cap_mis_capacitaciones(), public.cap_matriz() from public, anon;
grant execute on function public.cap_preparar(), public.cap_guardar_grupo(uuid, text, boolean), public.cap_guardar_tema(uuid, jsonb),
  public.cap_cambiar_estado(uuid, text), public.cap_abrir_video(uuid), public.cap_examen(uuid), public.cap_enviar_examen(uuid, jsonb),
  public.cap_calificar(uuid, jsonb), public.cap_mis_capacitaciones(), public.cap_matriz() to authenticated;
