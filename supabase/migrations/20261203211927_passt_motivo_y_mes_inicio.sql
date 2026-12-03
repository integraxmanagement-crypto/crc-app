-- Programa anual (pedido del dueño, 03/12/2026):
--  1. Motivo al final: en un programa aprobado, cada cambio se guarda al instante sin pedir motivo y queda «pendiente de motivo» en el
--     historial. Con «Terminar cambios» se escribe un solo motivo para todos los pendientes (passt_dar_motivo). Mientras falte, el
--     programa no se publica en Documentos.
--  2. Mes de inicio de la frecuencia: una actividad periódica empieza en el mes elegido (trimestral desde febrero = feb, may, ago, nov)
--     y se programa en la ÚLTIMA semana de cada mes que le toca (en programas por mes, en ese mes). Sin mes de inicio = enero.
-- Solo cambia tablas del programa anual (passt_historial, passt_nodos). No toca empresas, sedes, personas, roles ni permisos.

create function pg_temp.parchar(p_funcion regprocedure, p_viejo text, p_nuevo text) returns void language plpgsql as $$
declare d text;
begin
  d := pg_get_functiondef(p_funcion);
  if position(p_viejo in d) = 0 then raise exception 'No se encontró el texto a cambiar en %: %', p_funcion, p_viejo; end if;
  execute replace(d, p_viejo, p_nuevo);
end $$;

-- ───── 1. Motivo al final ─────
alter table public.passt_historial add column pendiente boolean not null default false;
create index passt_historial_pendiente on public.passt_historial (programa_id) where pendiente;

-- Un cambio de un programa aprobado sin motivo queda pendiente (lo que no es un cambio de programación no pide motivo).
create or replace function app.passt_anotar(pr public.passt_programas, p_nodo uuid, p_cambio text, p_detalle jsonb, p_motivo text) returns void
language sql security definer set search_path = '' as $$
  insert into public.passt_historial (programa_id, empresa_id, nodo_id, cambio, detalle, motivo, hecho_por, pendiente)
  values (pr.id, pr.empresa_id, p_nodo, p_cambio, p_detalle, nullif(trim(coalesce(p_motivo, '')), ''), (select auth.uid()),
          pr.estado = 'aprobado' and nullif(trim(coalesce(p_motivo, '')), '') is null
            and p_cambio not in ('creado', 'aprobado', 'duplicado', 'marcado', 'desmarcado'));
$$;

-- El motivo ya no se pide en cada cambio: se escribe al final, una vez.
select pg_temp.parchar('app.passt_para_cambiar(uuid,text)'::regprocedure,
  E'    if length(trim(coalesce(p_motivo, ''''))) < 3 then\n      raise exception ''El programa está aprobado: escribe el motivo del cambio'' using errcode = ''22023'';\n    end if;\n',
  E'    -- El motivo se escribe al terminar los cambios (passt_dar_motivo), no en cada uno (03/12/2026).\n');

-- Escribe un motivo para todos los cambios pendientes del programa. Devuelve cuántos cambios quedaron con ese motivo.
create function public.passt_dar_motivo(p_programa uuid, p_motivo text) returns integer
language plpgsql security definer set search_path = '' as $$
declare pr public.passt_programas; n integer;
begin
  select * into pr from public.passt_programas where id = p_programa;
  if pr.id is null or not app.puedo_programa(pr.empresa_id, pr.sede_id, 'passt.reprogramar') then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_motivo, ''))) < 3 then raise exception 'Escribe el motivo de los cambios (mínimo 3 letras)' using errcode = '22023'; end if;
  update public.passt_historial set motivo = left(trim(p_motivo), 500), pendiente = false where programa_id = pr.id and pendiente;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.passt_dar_motivo(uuid, text) from public, anon;
grant execute on function public.passt_dar_motivo(uuid, text) to authenticated;

-- No se publica en Documentos con cambios sin motivo.
select pg_temp.parchar('public.doc_publicar_programa(uuid,text)'::regprocedure,
  E'  if pr.estado <> ''aprobado'' or not pr.vigente then raise exception ''Primero aprueba el programa'' using errcode = ''22023''; end if;\n',
  E'  if pr.estado <> ''aprobado'' or not pr.vigente then raise exception ''Primero aprueba el programa'' using errcode = ''22023''; end if;\n  if exists (select 1 from public.passt_historial h where h.programa_id = pr.id and h.pendiente) then\n    raise exception ''Hay cambios sin motivo: toca «Terminar cambios» y escribe el motivo antes de publicar'' using errcode = ''22023'';\n  end if;\n');

-- ───── 2. Mes de inicio de la frecuencia ─────
alter table public.passt_nodos add column mes_inicio integer check (mes_inicio between 1 and 12);
comment on column public.passt_nodos.mes_inicio is 'Mes desde el que corre la frecuencia de una actividad periódica (vacío = enero).';

-- Programa solas las semanas de una actividad periódica: desde el mes de inicio, cada «paso» de meses, en la última semana del mes
-- (semanal: todas las semanas desde el mes de inicio). En programas que se siguen por mes, el mes se marca en su primera semana.
create or replace function app.passt_aplicar_frecuencia(p_nodo uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare n public.passt_nodos; pr public.passt_programas; v_total integer; v_lunes1 date; v_paso integer; v_inicio integer;
begin
  select * into n from public.passt_nodos where id = p_nodo;
  if n.id is null or n.tipo <> 'actividad' or n.frecuencia is null then return; end if;
  select * into pr from public.passt_programas where id = n.programa_id;
  v_total := app.semanas_del_anio(pr.anio);
  v_lunes1 := make_date(pr.anio, 1, 4) - (extract(isodow from make_date(pr.anio, 1, 4))::integer - 1);
  v_paso := case n.frecuencia when 'mensual' then 1 when 'bimestral' then 2 when 'trimestral' then 3 when 'semestral' then 6 when 'anual' then 12 else 0 end;
  v_inicio := coalesce(n.mes_inicio, 1);
  insert into public.passt_semanas (actividad_id, empresa_id, semana, programada)
  select n.id, n.empresa_id, w, false from generate_series(1, v_total) w
  on conflict (actividad_id, semana) do nothing;
  update public.passt_semanas set programada = false where actividad_id = n.id;
  with semanas as (
    -- el mes de cada semana es el de su jueves
    select w, extract(month from v_lunes1 + (w - 1) * 7 + 3)::integer as mes from generate_series(1, v_total) w
  ), elegidas as (
    select w from semanas where v_paso = 0 and mes >= v_inicio
    union all
    select case when pr.seguimiento = 'mes' then min(w) else max(w) end from semanas
    where v_paso > 0 and mes >= v_inicio and (mes - v_inicio) % v_paso = 0
    group by mes
  )
  update public.passt_semanas s set programada = true
  where s.actividad_id = n.id and s.semana in (select w from elegidas);
end $$;

-- guardar_nodo: guarda el mes de inicio y vuelve a programar si cambia.
select pg_temp.parchar('public.guardar_nodo(uuid,uuid,jsonb)'::regprocedure,
  'v_unidad uuid; v_frec text;',
  'v_unidad uuid; v_frec text; v_mes integer;');
select pg_temp.parchar('public.guardar_nodo(uuid,uuid,jsonb)'::regprocedure,
  E'    if v_frec is distinct from n.frecuencia and not app.puedo_programa(pr.empresa_id, pr.sede_id, ''passt.reprogramar'') then',
  E'    v_mes := case when v_frec is null then null else nullif(p_datos ->> ''mes_inicio'', '''')::integer end;\n    if v_mes is not null and v_mes not between 1 and 12 then raise exception ''Mes de inicio no válido'' using errcode = ''22023''; end if;\n    if (v_frec is distinct from n.frecuencia or v_mes is distinct from n.mes_inicio) and not app.puedo_programa(pr.empresa_id, pr.sede_id, ''passt.reprogramar'') then');
select pg_temp.parchar('public.guardar_nodo(uuid,uuid,jsonb)'::regprocedure,
  'plantilla_id, unidad_id, frecuencia, responsable_rol, responsable_texto)',
  'plantilla_id, unidad_id, frecuencia, responsable_rol, responsable_texto, mes_inicio)');
select pg_temp.parchar('public.guardar_nodo(uuid,uuid,jsonb)'::regprocedure,
  E'            case when v_tipo = ''actividad'' then app.texto(p_datos, ''responsable_texto'') end)\n    returning id into v_id;',
  E'            case when v_tipo = ''actividad'' then app.texto(p_datos, ''responsable_texto'') end,\n            case when v_tipo = ''actividad'' then v_mes end)\n    returning id into v_id;');
select pg_temp.parchar('public.guardar_nodo(uuid,uuid,jsonb)'::regprocedure,
  E'      responsable_texto = case when tipo = ''actividad'' then app.texto(p_datos, ''responsable_texto'') end\n    where id = p_id',
  E'      responsable_texto = case when tipo = ''actividad'' then app.texto(p_datos, ''responsable_texto'') end,\n      mes_inicio = case when tipo = ''actividad'' then v_mes end\n    where id = p_id');
select pg_temp.parchar('public.guardar_nodo(uuid,uuid,jsonb)'::regprocedure,
  'if v_tipo = ''actividad'' and v_frec is not null and v_frec is distinct from n.frecuencia then perform app.passt_aplicar_frecuencia(v_id); end if;',
  'if v_tipo = ''actividad'' and v_frec is not null and (v_frec is distinct from n.frecuencia or v_mes is distinct from n.mes_inicio) then perform app.passt_aplicar_frecuencia(v_id); end if;');

-- duplicar_programa: el año nuevo conserva el mes de inicio.
select pg_temp.parchar('public.duplicar_programa(uuid,jsonb)'::regprocedure,
  'plantilla_id, unidad_id, frecuencia, responsable_rol, responsable_texto)',
  'plantilla_id, unidad_id, frecuencia, responsable_rol, responsable_texto, mes_inicio)');
select pg_temp.parchar('public.duplicar_programa(uuid,jsonb)'::regprocedure,
  'n.plantilla_id, n.unidad_id, n.frecuencia, n.responsable_rol, n.responsable_texto)',
  'n.plantilla_id, n.unidad_id, n.frecuencia, n.responsable_rol, n.responsable_texto, n.mes_inicio)');
