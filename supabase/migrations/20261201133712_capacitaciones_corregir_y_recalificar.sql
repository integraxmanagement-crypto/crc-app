-- Capacitaciones: corregir una evaluación que ya tiene intentos (pedido del dueño, 01/12/2026).
--  · Con intentos se pueden corregir los textos de las preguntas y opciones, la respuesta correcta, los puntajes y la nota
--    mínima. No se pueden agregar, quitar ni reordenar preguntas, ni cambiar su tipo, sus opciones o si son opcionales.
--  · Al guardar se vuelven a calificar TODOS los intentos del tema con lo corregido (nota, aprobado o desaprobado).
--    Las respuestas libres ya calificadas conservan su proporción (3 de 4 pasa a 7,5 de 10); las pendientes siguen pendientes.
--  · La forma de calificar está en una sola función (app.cap_puntuar), que usan el envío y la recalificación.
-- Cambia cap_intentos (tabla de Capacitaciones): agrega «recalificado_en».

alter table public.cap_intentos add column recalificado_en timestamptz;

-- Forma del examen: tipo, si es opcional y los identificadores de sus opciones (no los textos ni la respuesta correcta).
create function app.cap_estructura(pregs jsonb) returns jsonb language sql immutable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'tipo', x ->> 'tipo',
    'opcional', coalesce((x ->> 'opcional')::boolean, false),
    'ids', case x ->> 'tipo'
             when 'multiple' then (select jsonb_agg(o ->> 'id') from jsonb_array_elements(x -> 'opciones') o)
             when 'unir' then jsonb_build_object(
               'izquierda', (select jsonb_agg(o ->> 'id') from jsonb_array_elements(x -> 'opciones' -> 'izquierda') o),
               'derecha', (select jsonb_agg(o ->> 'id') from jsonb_array_elements(x -> 'opciones' -> 'derecha') o))
             else null end) order by n), '[]'::jsonb)
  from jsonb_array_elements(coalesce(pregs, '[]'::jsonb)) with ordinality as e(x, n);
$$;

-- Califica una respuesta. «anterior» es lo que tenía ese intento (para conservar la nota puesta a mano a una respuesta libre).
create function app.cap_puntuar(p public.cap_preguntas, r jsonb, anterior jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
declare ok boolean; pts numeric := 0; aciertos integer; total integer; pend boolean := false; ant_pts numeric; ant_max numeric;
begin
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
  else -- libre
    ant_pts := nullif(anterior ->> 'obtenido', '')::numeric;
    ant_max := nullif(anterior ->> 'puntaje', '')::numeric;
    if r is null then
      ok := null; pts := 0;
    elsif anterior is not null and not coalesce((anterior ->> 'pendiente')::boolean, false) and ant_pts is not null and ant_max > 0 then
      pts := round(ant_pts * p.puntaje / ant_max, 2); ok := pts >= p.puntaje;
    else
      pend := not p.opcional; pts := case when pend then null else 0 end;
    end if;
  end if;
  return jsonb_build_object('id', p.id, 'correcta', case when p.opcional then null else ok end,
    'obtenido', case when p.opcional then null else pts end, 'puntaje', p.puntaje, 'opcional', p.opcional, 'pendiente', pend,
    'parcial', coalesce(not p.opcional and pts > 0 and not ok and p.tipo in ('unir', 'libre'), false));
end $$;

-- Vuelve a calificar todos los intentos de un tema con sus preguntas, respuestas correctas, puntajes y nota mínima actuales.
create function app.cap_recalificar(p_tema uuid) returns integer language plpgsql security definer set search_path = '' as $$
declare t public.cap_temas; i public.cap_intentos; p public.cap_preguntas; v_detalle jsonb; snapshot jsonb; maximo numeric; c record; n integer := 0;
begin
  select * into t from public.cap_temas where id = p_tema;
  for i in select * from public.cap_intentos where tema_id = p_tema loop
    v_detalle := '[]'; snapshot := '[]'; maximo := 0;
    for p in select * from public.cap_preguntas where tema_id = p_tema order by orden loop
      v_detalle := v_detalle || jsonb_build_array(app.cap_puntuar(p, i.respuestas -> p.id::text,
        (select d from jsonb_array_elements(i.detalle) d where d ->> 'id' = p.id::text limit 1)));
      snapshot := snapshot || jsonb_build_array(jsonb_build_object('id', p.id, 'tipo', p.tipo, 'enunciado', p.enunciado, 'puntaje', p.puntaje,
        'opcional', p.opcional, 'opciones', p.opciones));
      if not p.opcional then maximo := maximo + p.puntaje; end if;
    end loop;
    select * into c from app.cap_cerrar_nota(v_detalle, maximo, t.nota_minima);
    update public.cap_intentos set detalle = v_detalle, preguntas = snapshot, puntaje_obtenido = c.obtenido, puntaje_maximo = maximo,
      nota = c.nota, nota_minima = t.nota_minima, estado = c.estado, recalificado_en = now()
    where id = i.id;
    n := n + 1;
  end loop;
  return n;
end $$;

revoke all on function app.cap_estructura(jsonb), app.cap_puntuar(public.cap_preguntas, jsonb, jsonb), app.cap_recalificar(uuid) from public, anon;
grant execute on function app.cap_estructura(jsonb), app.cap_puntuar(public.cap_preguntas, jsonb, jsonb) to authenticated;
-- La recalificación solo la llama cap_guardar_tema (que ya revisó quién puede editar el tema).

create or replace function public.cap_guardar_tema(p_id uuid, p_datos jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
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
  -- Con intentos se pueden corregir textos, respuestas correctas y puntajes, pero no la forma del examen.
  if hay_intentos and app.cap_estructura(pregs) is distinct from app.cap_estructura((
       select coalesce(jsonb_agg(jsonb_build_object('tipo', p.tipo, 'opciones', p.opciones, 'opcional', p.opcional) order by p.orden), '[]')
       from public.cap_preguntas p where p.tema_id = p_id)) then
    raise exception 'Ya hay personas que dieron este examen: puedes corregir los textos, la respuesta correcta y los puntajes, pero no agregar, quitar ni reordenar preguntas, ni cambiar su tipo, sus opciones o si es opcional. Si necesitas otro examen, crea un tema nuevo.' using errcode = '22023';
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

create or replace function public.cap_enviar_examen(p_tema uuid, p_respuestas jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  t public.cap_temas := app.cap_tema_para_mi(p_tema); v public.vinculos := app.mi_vinculo_activo(); est record;
  p public.cap_preguntas; r jsonb;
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
    r := p_respuestas -> p.id::text;
    if p.tipo = 'libre' then -- se guarda sin espacios sobrantes; en blanco cuenta como sin responder
      r := case when jsonb_typeof(r) = 'string' and char_length(btrim(r #>> '{}')) > 0 then to_jsonb(left(btrim(r #>> '{}'), 4000)) else null end;
    end if;
    if r is not null then resp := resp || jsonb_build_object(p.id::text, r); end if;
    if not p.opcional then maximo := maximo + p.puntaje; end if;
    detalle := detalle || jsonb_build_array(app.cap_puntuar(p, r, null));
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
