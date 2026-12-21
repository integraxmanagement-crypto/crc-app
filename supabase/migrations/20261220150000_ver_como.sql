-- «Ver como» (pedido del dueño, 20/12/2026): el dueño de la plataforma puede abrir la app tal como la ve una persona concreta, SOLO LECTURA.
-- Cómo funciona: la función del servidor `ver-como` abre una sesión de esa persona y anota su identificador aquí. Desde ese momento
-- la base de datos rechaza cualquier escritura de esa sesión (tablas y archivos) y las funciones del servidor la rechazan también.
-- La anotación nunca se borra: así una sesión «ver como» no puede volverse de escritura cuando vence.
-- No cambia tablas ni columnas existentes; agrega una tabla de registro, funciones y un seguro de escritura en cada tabla.

create table public.ver_como_sesiones (
  session_id uuid primary key,
  dueno_id uuid not null references public.personas (id),
  persona_id uuid not null references public.personas (id),
  creado_en timestamptz not null default now()
);
alter table public.ver_como_sesiones enable row level security;
-- Quién miró como quién y cuándo (solo lo ve el dueño). Nadie escribe aquí desde la app: solo la función del servidor, con su clave privada.
create policy "Ver como: el dueño ve el registro" on public.ver_como_sesiones for select to authenticated using ((select app.es_dueno_plataforma()));
revoke all on public.ver_como_sesiones from anon, authenticated;
grant select on public.ver_como_sesiones to authenticated;
create index ver_como_sesiones_persona on public.ver_como_sesiones (persona_id, creado_en desc);

-- ¿La sesión que llama es una sesión «ver como»?
create function app.sesion_solo_lectura() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.ver_como_sesiones where session_id = nullif((select auth.jwt()) ->> 'session_id', '')::uuid);
$$;
revoke all on function app.sesion_solo_lectura() from public, anon;
grant execute on function app.sesion_solo_lectura() to authenticated;

-- Seguro de escritura: antes de cualquier insert, update, delete o truncate.
create function app.bloquear_escritura_solo_lectura() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if app.sesion_solo_lectura() then
    raise exception 'Estás viendo como otra persona: solo puedes mirar, no cambiar nada.' using errcode = 'VC001';
  end if;
  return null;
end $$;
revoke all on function app.bloquear_escritura_solo_lectura() from public, anon, authenticated;

-- Pone el seguro en todas las tablas de public. Se vuelve a correr cuando se crea una tabla nueva (la prueba avisa si falta alguna).
-- Quedan fuera solo los contadores que la app escribe incluso al mirar: topes de uso e intentos de ingreso.
create function app.proteger_tablas_solo_lectura() returns integer language plpgsql security definer set search_path = '' as $$
declare t record; n integer := 0;
begin
  for t in
    select c.relname from pg_class c join pg_namespace s on s.oid = c.relnamespace
    where s.nspname = 'public' and c.relkind in ('r', 'p') and c.relname not in ('limites_uso', 'intentos_ingreso')
  loop
    execute format('drop trigger if exists solo_lectura on public.%I', t.relname);
    execute format('create trigger solo_lectura before insert or update or delete or truncate on public.%I for each statement execute function app.bloquear_escritura_solo_lectura()', t.relname);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function app.proteger_tablas_solo_lectura() from public, anon, authenticated;
select app.proteger_tablas_solo_lectura();

-- Archivos: tampoco se sube, cambia ni borra nada desde una sesión «ver como».
create policy "Ver como: no sube archivos" on storage.objects as restrictive for insert to authenticated with check (not (select app.sesion_solo_lectura()));
create policy "Ver como: no cambia archivos" on storage.objects as restrictive for update to authenticated using (not (select app.sesion_solo_lectura()));
create policy "Ver como: no borra archivos" on storage.objects as restrictive for delete to authenticated using (not (select app.sesion_solo_lectura()));

-- Lista de personas para elegir a quién ver (solo el dueño, y no desde una sesión «ver como»). Busca por nombre, documento o empresa;
-- devuelve hasta 30 con el documento tapado. No incluye a los dueños de la plataforma ni a cuentas inhabilitadas.
create function public.ver_como_lista(p_buscar text) returns table (persona_id uuid, apellidos_nombres text, documento text, empresa text, rol_codigo text, rol text)
language plpgsql stable security definer set search_path = '' as $$
declare q text := btrim(coalesce(p_buscar, ''));
begin
  perform app.exigir_dueno();
  if app.sesion_solo_lectura() then raise exception 'No autorizado' using errcode = '42501'; end if;
  if char_length(q) < 2 then return; end if;
  return query
    select p.id, p.apellidos_nombres,
           upper(p.tipo_documento) || ' ···' || right(p.numero_documento, 3),
           coalesce(e.nombre_comercial, e.razon_social), v.rol, r.nombre
    from public.vinculos v
    join public.personas p on p.id = v.persona_id
    join public.empresas e on e.id = v.empresa_id and e.estado = 'activa'
    left join public.roles r on r.codigo = v.rol
    where v.estado = 'activo'
      and not exists (select 1 from public.duenos_plataforma d where d.persona_id = p.id)
      and (p.apellidos_nombres ilike '%' || replace(replace(q, '%', ''), '_', '') || '%'
           or p.numero_documento ilike replace(replace(q, '%', ''), '_', '') || '%'
           or coalesce(e.nombre_comercial, '') ilike '%' || replace(replace(q, '%', ''), '_', '') || '%'
           or e.razon_social ilike '%' || replace(replace(q, '%', ''), '_', '') || '%')
    order by p.apellidos_nombres
    limit 30;
end $$;
revoke all on function public.ver_como_lista(text) from public, anon;
grant execute on function public.ver_como_lista(text) to authenticated;

-- Para la prueba: tablas de public que todavía no tienen el seguro (solo el dueño).
create function public.ver_como_tablas_sin_seguro() returns text[] language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.exigir_dueno();
  return coalesce((
    select array_agg(c.relname::text order by c.relname) from pg_class c join pg_namespace s on s.oid = c.relnamespace
    where s.nspname = 'public' and c.relkind in ('r', 'p') and c.relname not in ('limites_uso', 'intentos_ingreso')
      and not exists (select 1 from pg_trigger g where g.tgrelid = c.oid and g.tgname = 'solo_lectura')), '{}');
end $$;
revoke all on function public.ver_como_tablas_sin_seguro() from public, anon;
grant execute on function public.ver_como_tablas_sin_seguro() to authenticated;
