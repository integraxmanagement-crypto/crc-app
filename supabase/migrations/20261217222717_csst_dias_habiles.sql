-- Comité de SST → Elecciones (17/12/2026), ajustes pedidos por el dueño:
--  · el cronograma de cada proceso puede contar el sábado y/o el domingo como laborables y tener feriados propios del proceso
--    (claves sabado_laborable, domingo_laborable y feriados_extra dentro de procesos.cronograma);
--  · los personeros solo existen en la votación presencial (en la virtual no aplican).

create function pg_temp.parchar(p_funcion regprocedure, p_viejo text, p_nuevo text) returns void language plpgsql as $$
declare d text;
begin
  d := pg_get_functiondef(p_funcion);
  if position(p_viejo in d) = 0 then raise exception 'No se encontró el texto a cambiar en %: %', p_funcion, p_viejo; end if;
  execute replace(d, p_viejo, p_nuevo);
end $$;

-- Día hábil: lunes a viernes, y sábado o domingo solo si el proceso los marcó como laborables (se pasa con set_config local).
create or replace function app.csst_es_habil(p date, p_feriados date[]) returns boolean language sql stable set search_path = '' as $$
  select not (p = any(coalesce(p_feriados, '{}')))
    and case extract(isodow from p)::int
      when 6 then coalesce(nullif(current_setting('csst.sab', true), ''), 'false')::boolean
      when 7 then coalesce(nullif(current_setting('csst.dom', true), ''), 'false')::boolean
      else true end;
$$;
create or replace function app.csst_mas_habiles(p date, n int, p_feriados date[]) returns date language plpgsql stable set search_path = '' as $$
declare d date := p; k int := 0; vueltas int := 0;
begin
  if n <= 0 then return p; end if;
  while k < n and vueltas < 4000 loop
    d := d + 1; vueltas := vueltas + 1;
    if app.csst_es_habil(d, p_feriados) then k := k + 1; end if;
  end loop;
  return d;
end $$;
create or replace function app.csst_habiles_entre(a date, b date, p_feriados date[]) returns int language sql stable set search_path = '' as $$
  select count(*)::int from generate_series(a + 1, b, interval '1 day') g where app.csst_es_habil(g::date, p_feriados);
$$;

-- csst_guardar_proceso: feriados y fines de semana del proceso; sin personeros en la votación virtual.
select pg_temp.parchar('public.csst_guardar_proceso(uuid,jsonb)'::regprocedure,
  $x$  c := coalesce(p->'cronograma', r.cronograma);$x$,
  $x$  c := coalesce(p->'cronograma', r.cronograma);
  fer := coalesce(fer, '{}') || coalesce((select array_agg(x::date) from jsonb_array_elements_text(coalesce(c->'feriados_extra', '[]'::jsonb)) x), '{}');
  perform set_config('csst.sab', coalesce(c->>'sabado_laborable', 'false'), true);
  perform set_config('csst.dom', coalesce(c->>'domingo_laborable', 'false'), true);$x$);
select pg_temp.parchar('public.csst_guardar_proceso(uuid,jsonb)'::regprocedure,
  $x$if f_pers is not null and f_aptos is not null and f_pers >$x$,
  $x$if f_pers is not null and f_aptos is not null and coalesce(p->>'modalidad', r.modalidad) = 'presencial' and f_pers >$x$);

-- csst_guardar_instalacion usa el mismo calendario del proceso.
select pg_temp.parchar('public.csst_guardar_instalacion(uuid,jsonb)'::regprocedure,
  $x$  f := (p->>'fecha')::date;$x$,
  $x$  fer := coalesce(fer, '{}') || coalesce((select array_agg(x::date) from jsonb_array_elements_text(coalesce(r.cronograma->'feriados_extra', '[]'::jsonb)) x), '{}');
  perform set_config('csst.sab', coalesce(r.cronograma->>'sabado_laborable', 'false'), true);
  perform set_config('csst.dom', coalesce(r.cronograma->>'domingo_laborable', 'false'), true);
  f := (p->>'fecha')::date;$x$);

-- Personeros: solo en votación presencial.
select pg_temp.parchar('public.csst_personero(uuid,uuid,uuid,boolean)'::regprocedure,
  $x$  if r.paso not in (5, 6) or r.votacion = 'terminada' then$x$,
  $x$  if r.modalidad <> 'presencial' and not p_quitar then raise exception 'Los personeros solo se designan en la votación presencial' using errcode = '22023'; end if;
  if r.paso not in (5, 6) or r.votacion = 'terminada' then$x$);

-- Inscripción: la fecha de la carta debe estar dentro del periodo de inscripción del cronograma.
select pg_temp.parchar('public.csst_inscribir(uuid,uuid,date)'::regprocedure,
  $x$  if not exists (select 1 from public.csst_padron where id = p_padron and proceso_id = p_id and excluido is null) then$x$,
  $x$  if r.cronograma->>'inscripcion_desde' is not null
     and coalesce(p_fecha, (now() at time zone 'America/Lima')::date) not between (r.cronograma->>'inscripcion_desde')::date
         and coalesce((r.cronograma->>'inscripcion_hasta')::date, (r.cronograma->>'inscripcion_desde')::date) then
    raise exception 'La fecha de la carta debe estar dentro del periodo de inscripción (del % al %)',
      to_char((r.cronograma->>'inscripcion_desde')::date, 'DD/MM/YYYY'),
      to_char(coalesce((r.cronograma->>'inscripcion_hasta')::date, (r.cronograma->>'inscripcion_desde')::date), 'DD/MM/YYYY') using errcode = '22023';
  end if;
  if not exists (select 1 from public.csst_padron where id = p_padron and proceso_id = p_id and excluido is null) then$x$);
