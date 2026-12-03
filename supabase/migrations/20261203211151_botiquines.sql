-- Inspección de botiquines (pedido del dueño, 03/12/2026), en «Salud».
--  · Tipo de activo base «Botiquín» y plantilla base «Inspección de botiquines» (mensual, 1 inspección = 1 botiquín). Cada empresa la copia.
--  · bot_insumos: la lista propia de cada botiquín (medicamento o insumo, cantidad necesaria, vencimiento «MM/AAAA», «DD/MM/AAAA» o
--    «No aplica»). Se arma desde cero o copiando la de otro botiquín. Quitar no borra: queda marcado con quién y cuándo.
--  · bot_historial: quién agregó, cambió, repuso o quitó cada medicamento, y cuándo (y desde qué inspección).
--  · Cada inspección guarda la foto de la lista de ese día (inspecciones.filas): el registro de marzo sale con lo de marzo.
--  · Al recibir una inspección, lo encontrado actualiza la lista: vencimiento repuesto, cantidad necesaria y medicamentos agregados.
-- Pueden cambiar la lista quienes inspeccionan (permiso inspecciones.registrar) y quienes editan activos (decisión del dueño).
-- No cambia tablas de empresas, sedes, unidades, puestos, personas, vínculos, roles ni permisos.

create function pg_temp.parchar(p_funcion regprocedure, p_viejo text, p_nuevo text) returns void language plpgsql as $$
declare d text;
begin
  d := pg_get_functiondef(p_funcion);
  if position(p_viejo in d) = 0 then raise exception 'No se encontró el texto a cambiar en %: %', p_funcion, p_viejo; end if;
  execute replace(d, p_viejo, p_nuevo);
end $$;

-- ───── Contenido base ─────
insert into public.tipos_activo (codigo, nombre, subtipos, campos, dotacion) values ('botiquin', 'Botiquín', '[]'::jsonb, '[]'::jsonb, false);

with p as (insert into public.plantillas (codigo, nombre, descripcion, aplica_a, tipo_activo_id, frecuencia)
  values ('botiquines', 'Inspección de botiquines',
    '1 inspección = 1 botiquín, cada mes. Revisa cada medicamento o insumo: cantidad existente frente a la necesaria y vencimiento. Faltantes, vencidos o por vencer (2 meses) generan plan de acción.',
    'activo', (select id from public.tipos_activo where codigo = 'botiquin' and empresa_id is null), 'mensual') returning id),
r as (select $j${"version":1,"firmas":[],"reglas":[{"tipo":"filas","etiqueta":"No conforme","seccion":"insumos"}],"resultado_defecto":"Conforme","puntaje":false,"na_favorable":true,"hallazgo_vencimiento":false,"observacion_general":false,"secciones":[{"clave":"insumos","titulo":"Medicamentos e insumos","puntos":[{"clave":"BQ-ID","texto":"Identificador del medicamento","tipo":"texto","obligatorio":false,"critico":false,"hallazgo":"nunca","obs_si_no_cumple":false,"foto_si_no_cumple":false,"pide_accion":false},{"clave":"BQ-NOMBRE","texto":"Medicamento o insumo","tipo":"texto","obligatorio":true,"critico":false,"hallazgo":"nunca","obs_si_no_cumple":false,"foto_si_no_cumple":false,"pide_accion":false},{"clave":"BQ-NEC","texto":"Cantidad necesaria","tipo":"numero","obligatorio":true,"critico":false,"hallazgo":"nunca","obs_si_no_cumple":false,"foto_si_no_cumple":false,"pide_accion":false,"min":0},{"clave":"BQ-EXI","texto":"Cantidad existente","tipo":"numero","obligatorio":true,"critico":false,"hallazgo":"nunca","obs_si_no_cumple":false,"foto_si_no_cumple":false,"pide_accion":false,"min":0},{"clave":"BQ-VENCE","texto":"Fecha de vencimiento (MM/AAAA, DD/MM/AAAA o «No aplica»)","tipo":"texto","obligatorio":true,"critico":false,"hallazgo":"nunca","obs_si_no_cumple":false,"foto_si_no_cumple":false,"pide_accion":false},{"clave":"BQ-EST","texto":"Conforme (X = no conforme)","tipo":"cumple","obligatorio":false,"critico":false,"hallazgo":"nunca","obs_si_no_cumple":false,"foto_si_no_cumple":false,"pide_accion":false}],"repetible":{"activa_con":null,"minimo":1,"genera_hallazgo":false,"botiquin":true}},{"clave":"cierre","titulo":"Cierre","puntos":[{"clave":"BQ-R01","texto":"Conclusiones y recomendaciones","tipo":"texto_largo","obligatorio":false,"critico":false,"hallazgo":"nunca","obs_si_no_cumple":false,"foto_si_no_cumple":false,"pide_accion":false}]}]}$j$::jsonb as receta)
insert into public.plantillas_versiones (plantilla_id, numero, estado, logo, receta, huella, publicado_en)
select p.id, 1, 'vigente', 'positivo', r.receta, encode(extensions.digest(convert_to(r.receta::text, 'UTF8'), 'sha256'), 'hex'), now() from p, r;

-- ───── Lista de cada botiquín ─────
create table public.bot_insumos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  activo_id uuid not null references public.activos(id) on delete cascade,
  nombre text not null check (length(trim(nombre)) between 2 and 120),
  cantidad integer not null check (cantidad between 0 and 9999),
  vence text not null default 'No aplica' check (vence = 'No aplica' or vence ~ '^\d{2}/\d{4}$' or vence ~ '^\d{2}/\d{2}/\d{4}$'),
  orden integer not null default 0,
  vigente boolean not null default true,
  creado_por uuid references public.personas(id),
  creado_en timestamptz not null default now(),
  quitado_por uuid references public.personas(id),
  quitado_en timestamptz
);
create index bot_insumos_activo on public.bot_insumos (activo_id, vigente, orden);
create unique index bot_insumos_nombre on public.bot_insumos (activo_id, lower(trim(nombre))) where vigente;

create table public.bot_historial (
  id bigint generated always as identity primary key,
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  activo_id uuid not null references public.activos(id) on delete cascade,
  insumo_id uuid not null references public.bot_insumos(id) on delete cascade,
  accion text not null check (accion in ('agregar', 'cambiar', 'reponer', 'quitar', 'copiar')),
  antes jsonb,
  despues jsonb,
  inspeccion_id uuid references public.inspecciones(id) on delete set null,
  por uuid references public.personas(id),
  en timestamptz not null default now()
);
create index bot_historial_activo on public.bot_historial (activo_id, en desc);

alter table public.bot_insumos enable row level security;
alter table public.bot_historial enable row level security;
-- Se ve lo de los botiquines que la persona ve (la regla de activos decide por empresa y sede).
create policy bot_insumos_ver on public.bot_insumos for select to authenticated
  using (activo_id in (select a.id from public.activos a));
create policy bot_historial_ver on public.bot_historial for select to authenticated
  using (activo_id in (select a.id from public.activos a));

-- Vencimiento en el formato de la lista: «MM/AAAA», «DD/MM/AAAA» o «No aplica» (vacío = No aplica). Null si no es válido.
create function app.bot_vence(p jsonb) returns text language plpgsql immutable set search_path = '' as $$
declare t text := trim(coalesce(p #>> '{}', '')); m text[];
begin
  if t = '' or lower(t) = 'no aplica' then return 'No aplica'; end if;
  m := regexp_match(t, '^(\d{1,2})/(\d{4})$');
  if m is not null then
    if m[1]::int between 1 and 12 then return lpad(m[1], 2, '0') || '/' || m[2]; end if;
    return null;
  end if;
  m := regexp_match(t, '^(\d{1,2})/(\d{1,2})/(\d{4})$');
  if m is not null then
    begin
      perform make_date(m[3]::int, m[2]::int, m[1]::int);
      return lpad(m[1], 2, '0') || '/' || lpad(m[2], 2, '0') || '/' || m[3];
    exception when others then return null;
    end;
  end if;
  return null;
end $$;

-- ¿Puedo cambiar la lista de este botiquín? (quien inspecciona o quien edita activos, en su sede)
create function app.bot_puedo(p_activo uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.activos a join public.tipos_activo t on t.id = a.tipo_id
    where a.id = p_activo and t.codigo = 'botiquin' and a.estado = 'activo'
      and (app.puedo_en_empresa(a.empresa_id, 'inspecciones.registrar') or app.puedo_en_empresa(a.empresa_id, 'activos.editar'))
      and (app.es_dueno_plataforma() or a.sede_id in (select app.mis_sedes_visibles())));
$$;
revoke all on function app.bot_puedo(uuid), app.bot_vence(jsonb) from public, anon;
grant execute on function app.bot_puedo(uuid), app.bot_vence(jsonb) to authenticated;

-- Agregar (p_id vacío) o cambiar un medicamento. p_datos: { nombre, cantidad, vence }.
create function public.bot_guardar_insumo(p_activo uuid, p_id uuid, p_datos jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare a public.activos; x public.bot_insumos; v_nombre text := regexp_replace(trim(coalesce(p_datos ->> 'nombre', '')), '\s+', ' ', 'g');
  v_cant numeric; v_vence text := app.bot_vence(p_datos -> 'vence'); v_id uuid;
begin
  if p_id is not null then
    select * into x from public.bot_insumos where id = p_id;
    if x.id is null or not x.vigente then raise exception 'Ese medicamento ya no está en el botiquín' using errcode = '22023'; end if;
    p_activo := x.activo_id;
  end if;
  if not app.bot_puedo(p_activo) then raise exception 'No puedes cambiar este botiquín' using errcode = '42501'; end if;
  select * into a from public.activos where id = p_activo;
  if length(v_nombre) not between 2 and 120 then raise exception 'Escribe el nombre del medicamento o insumo (2 a 120 letras)' using errcode = '22023'; end if;
  begin v_cant := (p_datos ->> 'cantidad')::numeric;
  exception when others then raise exception 'La cantidad debe ser un número' using errcode = '22023';
  end;
  if v_cant is null or v_cant < 0 or v_cant > 9999 or v_cant <> trunc(v_cant) then
    raise exception 'La cantidad necesaria debe ser un número entero entre 0 y 9999' using errcode = '22023'; end if;
  if v_vence is null then raise exception 'Escribe el vencimiento como MM/AAAA, DD/MM/AAAA o «No aplica»' using errcode = '22023'; end if;
  begin
    if x.id is null then
      insert into public.bot_insumos (empresa_id, activo_id, nombre, cantidad, vence, orden, creado_por)
      values (a.empresa_id, a.id, v_nombre, v_cant::int, v_vence,
              coalesce((select max(orden) + 1 from public.bot_insumos where activo_id = a.id), 1), (select auth.uid()))
      returning id into v_id;
      insert into public.bot_historial (empresa_id, activo_id, insumo_id, accion, despues, por)
      values (a.empresa_id, a.id, v_id, 'agregar', jsonb_build_object('nombre', v_nombre, 'cantidad', v_cant::int, 'vence', v_vence), (select auth.uid()));
    else
      update public.bot_insumos set nombre = v_nombre, cantidad = v_cant::int, vence = v_vence where id = x.id returning id into v_id;
      insert into public.bot_historial (empresa_id, activo_id, insumo_id, accion, antes, despues, por)
      values (a.empresa_id, a.id, x.id, 'cambiar', jsonb_build_object('nombre', x.nombre, 'cantidad', x.cantidad, 'vence', x.vence),
              jsonb_build_object('nombre', v_nombre, 'cantidad', v_cant::int, 'vence', v_vence), (select auth.uid()));
    end if;
  exception when unique_violation then
    raise exception 'Ese botiquín ya tiene un medicamento con ese nombre' using errcode = '23505';
  end;
  return v_id;
end $$;

-- Quitar un medicamento (la app pide doble confirmación). No se borra: queda marcado y en el historial.
create function public.bot_quitar_insumo(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare x public.bot_insumos;
begin
  select * into x from public.bot_insumos where id = p_id;
  if x.id is null or not x.vigente then raise exception 'Ese medicamento ya no está en el botiquín' using errcode = '22023'; end if;
  if not app.bot_puedo(x.activo_id) then raise exception 'No puedes cambiar este botiquín' using errcode = '42501'; end if;
  update public.bot_insumos set vigente = false, quitado_por = (select auth.uid()), quitado_en = now() where id = x.id;
  insert into public.bot_historial (empresa_id, activo_id, insumo_id, accion, antes, por)
  values (x.empresa_id, x.activo_id, x.id, 'quitar', jsonb_build_object('nombre', x.nombre, 'cantidad', x.cantidad, 'vence', x.vence), (select auth.uid()));
end $$;

-- Copiar la lista de otro botiquín de la misma empresa (se agregan los que falten; los que ya están no se tocan). Devuelve cuántos agregó.
create function public.bot_copiar_lista(p_destino uuid, p_origen uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare a public.activos; o public.activos; x public.bot_insumos; v_id uuid; n integer := 0;
begin
  if not app.bot_puedo(p_destino) then raise exception 'No puedes cambiar este botiquín' using errcode = '42501'; end if;
  select * into a from public.activos where id = p_destino;
  select * into o from public.activos where id = p_origen;
  if o.id is null or o.empresa_id <> a.empresa_id or o.id = a.id or not (app.es_dueno_plataforma() or o.sede_id in (select app.mis_sedes_visibles())) then
    raise exception 'Elige otro botiquín de la empresa' using errcode = '22023'; end if;
  for x in select * from public.bot_insumos where activo_id = o.id and vigente order by orden loop
    if exists (select 1 from public.bot_insumos where activo_id = a.id and vigente and lower(trim(nombre)) = lower(trim(x.nombre))) then continue; end if;
    insert into public.bot_insumos (empresa_id, activo_id, nombre, cantidad, vence, orden, creado_por)
    values (a.empresa_id, a.id, x.nombre, x.cantidad, x.vence, coalesce((select max(orden) + 1 from public.bot_insumos where activo_id = a.id), 1), (select auth.uid()))
    returning id into v_id;
    insert into public.bot_historial (empresa_id, activo_id, insumo_id, accion, despues, por)
    values (a.empresa_id, a.id, v_id, 'copiar', jsonb_build_object('nombre', x.nombre, 'cantidad', x.cantidad, 'vence', x.vence, 'desde', o.codigo), (select auth.uid()));
    n := n + 1;
  end loop;
  return n;
end $$;

revoke all on function public.bot_guardar_insumo(uuid, uuid, jsonb), public.bot_quitar_insumo(uuid), public.bot_copiar_lista(uuid, uuid) from public, anon;
grant execute on function public.bot_guardar_insumo(uuid, uuid, jsonb), public.bot_quitar_insumo(uuid), public.bot_copiar_lista(uuid, uuid) to authenticated;

-- Al recibir una inspección de botiquín, lo encontrado actualiza su lista: vencimiento repuesto y cantidad necesaria de los que ya
-- estaban, y los medicamentos nuevos que se agregaron en la inspección. Lo que ya no está en la lista (quitado) no se revive.
create function app.bot_aplicar_inspeccion(p_inspeccion uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare i public.inspecciones; f jsonb; x public.bot_insumos; v_vence text; v_cant numeric; v_nombre text; v_id uuid;
begin
  select * into i from public.inspecciones where id = p_inspeccion;
  if i.id is null or i.activo_id is null or jsonb_typeof(i.filas -> 'insumos') is distinct from 'array'
     or not exists (select 1 from public.activos a join public.tipos_activo t on t.id = a.tipo_id where a.id = i.activo_id and t.codigo = 'botiquin') then
    return;
  end if;
  for f in select value from jsonb_array_elements(i.filas -> 'insumos') loop
    v_vence := app.bot_vence(f -> 'BQ-VENCE' -> 'valor');
    v_nombre := regexp_replace(trim(coalesce(f -> 'BQ-NOMBRE' ->> 'valor', '')), '\s+', ' ', 'g');
    begin v_cant := (f -> 'BQ-NEC' ->> 'valor')::numeric; exception when others then v_cant := null; end;
    if v_vence is null or length(v_nombre) < 2 or v_cant is null or v_cant < 0 or v_cant > 9999 or v_cant <> trunc(v_cant) then continue; end if;
    x := null;
    if (f -> 'BQ-ID' ->> 'valor') ~ '^[0-9a-f-]{36}$' then
      select * into x from public.bot_insumos where id = (f -> 'BQ-ID' ->> 'valor')::uuid and activo_id = i.activo_id;
    end if;
    if x.id is not null then
      if x.vigente and (x.vence <> v_vence or x.cantidad <> v_cant::int) then
        update public.bot_insumos set vence = v_vence, cantidad = v_cant::int where id = x.id;
        insert into public.bot_historial (empresa_id, activo_id, insumo_id, accion, antes, despues, inspeccion_id, por)
        values (i.empresa_id, i.activo_id, x.id, 'reponer', jsonb_build_object('cantidad', x.cantidad, 'vence', x.vence),
                jsonb_build_object('cantidad', v_cant::int, 'vence', v_vence), i.id, i.inspector_id);
      end if;
    elsif not exists (select 1 from public.bot_insumos where activo_id = i.activo_id and vigente and lower(trim(nombre)) = lower(v_nombre)) then
      insert into public.bot_insumos (empresa_id, activo_id, nombre, cantidad, vence, orden, creado_por)
      values (i.empresa_id, i.activo_id, left(v_nombre, 120), v_cant::int, v_vence,
              coalesce((select max(orden) + 1 from public.bot_insumos where activo_id = i.activo_id), 1), i.inspector_id)
      returning id into v_id;
      insert into public.bot_historial (empresa_id, activo_id, insumo_id, accion, despues, inspeccion_id, por)
      values (i.empresa_id, i.activo_id, v_id, 'agregar', jsonb_build_object('nombre', v_nombre, 'cantidad', v_cant::int, 'vence', v_vence), i.id, i.inspector_id);
    end if;
  end loop;
end $$;
revoke all on function app.bot_aplicar_inspeccion(uuid) from public, anon, authenticated;

select pg_temp.parchar('public.grabar_inspeccion(uuid,jsonb)'::regprocedure,
  E'  return jsonb_build_object(''estado'', ''grabada'', ''id'', v_id, ''numero'', v_numero, ''huella'', i.huella);',
  E'  -- Botiquín (03/12/2026): lo encontrado actualiza la lista del botiquín.\n  perform app.bot_aplicar_inspeccion(v_id);\n  return jsonb_build_object(''estado'', ''grabada'', ''id'', v_id, ''numero'', v_numero, ''huella'', i.huella);');
