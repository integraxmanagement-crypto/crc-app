-- Capacitaciones (pedido del dueño, 19/12/2026): los temas tienen año, y se puede copiar un examen de otro año sin volver a escribirlo.
-- No toca tablas de otros módulos. La app publicada sigue funcionando: no envía «anio» y el tema toma el año actual.
alter table public.cap_temas add column anio smallint;
update public.cap_temas set anio = extract(year from creado_en)::smallint;
alter table public.cap_temas alter column anio set not null;
alter table public.cap_temas alter column anio set default extract(year from now())::smallint;
alter table public.cap_temas add constraint cap_temas_anio check (anio between 2020 and 2100);
create index cap_temas_empresa_anio on public.cap_temas (empresa_id, anio);

create or replace function public.cap_guardar_tema(p_id uuid, p_datos jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  emp uuid := app.mi_empresa(); t public.cap_temas; sede uuid := nullif(p_datos ->> 'sede_id', '')::uuid;
  grupo uuid := nullif(p_datos ->> 'grupo_id', '')::uuid; v_video boolean := coalesce((p_datos ->> 'con_video')::boolean, false);
  url text := nullif(btrim(coalesce(p_datos ->> 'video_url', '')), ''); alc text := coalesce(p_datos -> 'alcance' ->> 'tipo', 'todos');
  roles text[] := '{}'; areas uuid[] := '{}'; pregs jsonb := '[]'; q jsonb; n integer := 0; nuevo uuid; hay_intentos boolean := false;
  vig smallint := nullif(p_datos ->> 'vigencia_meses', '')::smallint; minima numeric := coalesce((p_datos ->> 'nota_minima')::numeric, 14);
  v_anio smallint := coalesce(nullif(p_datos ->> 'anio', '')::smallint, extract(year from now())::smallint);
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
  if v_anio not between 2020 and 2100 then raise exception 'El año del tema no es válido.' using errcode = '22023'; end if;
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
  -- Con intentos se pueden corregir textos, respuestas correctas y puntajes, pero no la forma del examen.
  if hay_intentos and app.cap_estructura(pregs) is distinct from app.cap_estructura((
       select coalesce(jsonb_agg(jsonb_build_object('tipo', p.tipo, 'opciones', p.opciones, 'opcional', p.opcional) order by p.orden), '[]')
       from public.cap_preguntas p where p.tema_id = p_id)) then
    raise exception 'Ya hay personas que dieron este examen: puedes corregir los textos, la respuesta correcta y los puntajes, pero no agregar, quitar ni reordenar preguntas, ni cambiar su tipo, sus opciones o si es opcional. Si necesitas otro examen, crea un tema nuevo.' using errcode = '22023';
  end if;

  if p_id is null then
    insert into public.cap_temas (empresa_id, sede_id, grupo_id, titulo, descripcion, con_video, video_url, obligatorio, nota_minima,
                                  vigencia_meses, alcance_tipo, alcance_roles, alcance_areas, creado_por, anio)
    values (emp, sede, grupo, btrim(p_datos ->> 'titulo'), nullif(btrim(coalesce(p_datos ->> 'descripcion', '')), ''), v_video,
            case when v_video then url end, coalesce((p_datos ->> 'obligatorio')::boolean, true), minima, vig, alc, roles, areas, (select auth.uid()), v_anio)
    returning id into nuevo;
  else
    update public.cap_temas set sede_id = sede, grupo_id = grupo, titulo = btrim(p_datos ->> 'titulo'),
      descripcion = nullif(btrim(coalesce(p_datos ->> 'descripcion', '')), ''), con_video = v_video,
      video_url = case when v_video then url end, obligatorio = coalesce((p_datos ->> 'obligatorio')::boolean, true),
      nota_minima = minima, vigencia_meses = vig, alcance_tipo = alc, alcance_roles = roles, alcance_areas = areas, anio = coalesce(nullif(p_datos ->> 'anio', '')::smallint, anio), actualizado_en = now()
    where id = p_id;
    nuevo := p_id;
  end if;
  if not hay_intentos then
    delete from public.cap_preguntas where tema_id = nuevo;
    insert into public.cap_preguntas (tema_id, orden, tipo, enunciado, opciones, clave, puntaje, opcional)
    select nuevo, o::smallint, x ->> 'tipo', x ->> 'enunciado', x -> 'opciones', x -> 'clave', (x ->> 'puntaje')::numeric, (x ->> 'opcional')::boolean
    from jsonb_array_elements(pregs) with ordinality as e(x, o);
  else
    -- Se corrigen en su lugar (las respuestas guardadas apuntan a cada pregunta) y se vuelve a calificar a todos.
    update public.cap_preguntas p set enunciado = x ->> 'enunciado', opciones = x -> 'opciones', clave = x -> 'clave', puntaje = (x ->> 'puntaje')::numeric
    from jsonb_array_elements(pregs) with ordinality as e(x, o)
    where p.tema_id = nuevo and p.orden = o;
    perform app.cap_recalificar(nuevo);
  end if;
  -- Si los puntajes no suman 20, el tema queda como borrador (inactivo) hasta completarlo.
  if app.cap_suma(nuevo) <> 20 then
    update public.cap_temas set estado = 'inactivo' where id = nuevo and estado = 'lanzado';
  end if;
  return nuevo;
end $$;
revoke all on function public.cap_guardar_tema(uuid, jsonb) from public, anon;
grant execute on function public.cap_guardar_tema(uuid, jsonb) to authenticated;


-- Copiar un tema (con todas sus preguntas y respuestas correctas) al año indicado. La copia queda INACTIVA, sin intentos, y se puede editar como un tema nuevo.
create function public.cap_copiar_tema(p_tema uuid, p_anio smallint) returns uuid language plpgsql security definer set search_path = '' as $$
declare t public.cap_temas; nuevo uuid;
begin
  if p_anio is null or p_anio not between 2020 and 2100 then raise exception 'El año no es válido.' using errcode = '22023'; end if;
  select * into t from public.cap_temas where id = p_tema;
  if t.id is null or not app.cap_puedo_editar(t.empresa_id, t.sede_id) then raise exception 'No autorizado' using errcode = '42501'; end if;
  insert into public.cap_temas (empresa_id, sede_id, grupo_id, titulo, descripcion, con_video, video_url, obligatorio, nota_minima,
                                vigencia_meses, alcance_tipo, alcance_roles, alcance_areas, creado_por, anio)
  values (t.empresa_id, t.sede_id, t.grupo_id, t.titulo, t.descripcion, t.con_video, t.video_url, t.obligatorio, t.nota_minima,
          t.vigencia_meses, t.alcance_tipo, t.alcance_roles, t.alcance_areas, (select auth.uid()), p_anio)
  returning id into nuevo;
  insert into public.cap_preguntas (tema_id, orden, tipo, enunciado, opciones, clave, puntaje, opcional)
  select nuevo, orden, tipo, enunciado, opciones, clave, puntaje, opcional from public.cap_preguntas where tema_id = p_tema;
  return nuevo;
end $$;
revoke all on function public.cap_copiar_tema(uuid, smallint) from public, anon;
grant execute on function public.cap_copiar_tema(uuid, smallint) to authenticated;
