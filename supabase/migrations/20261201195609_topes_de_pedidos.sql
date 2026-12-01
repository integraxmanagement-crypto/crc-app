-- Topes de pedidos en las funciones pesadas del servidor (revisión de seguridad, punto 9; pedido del dueño, 01/12/2026).
-- Cuenta cuántas veces cada persona usa cada función en la última hora. Si pasa el tope, la función responde
-- «demasiados pedidos» hasta que se renueve la hora. Sin costo: vive en la propia base de datos.
-- Topes por hora y persona (holgados para el uso normal; frenan a quien abuse o a un programa automático):
--   crear-cuenta 60 · dar-contrasena 30 · carga-personal 20 (cada una hasta 300 filas) · registrar-inspeccion 600
--   (las inspecciones sin señal se envían juntas al volver la señal) · confirmar-entrega-epp 120 · cambiar-contrasena 10.
-- Solo la usan las funciones del servidor (con la clave privada); nadie la puede llamar desde la app. No cambia tablas existentes.

create table public.limites_uso (
  persona_id uuid not null references public.personas (id) on delete cascade,
  accion text not null check (char_length(accion) between 3 and 40),
  ventana_desde timestamptz not null default now(),
  usados integer not null default 0,
  primary key (persona_id, accion)
);
alter table public.limites_uso enable row level security;
revoke all on public.limites_uso from anon, public, authenticated;

-- Suma un uso y dice si todavía está dentro del tope. La ventana es de una hora desde el primer uso.
create function public.consumir_cupo(p_persona uuid, p_accion text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  tope integer := case p_accion
    when 'crear-cuenta' then 60 when 'dar-contrasena' then 30 when 'carga-personal' then 20
    when 'registrar-inspeccion' then 600 when 'confirmar-entrega-epp' then 120 when 'cambiar-contrasena' then 10 else null end;
  fila public.limites_uso;
begin
  if tope is null or p_persona is null then raise exception 'Acción sin tope definido' using errcode = '22023'; end if;
  insert into public.limites_uso as l (persona_id, accion, ventana_desde, usados) values (p_persona, p_accion, now(), 1)
  on conflict (persona_id, accion) do update
    set ventana_desde = case when l.ventana_desde < now() - interval '1 hour' then now() else l.ventana_desde end,
        usados = case when l.ventana_desde < now() - interval '1 hour' then 1 else l.usados + 1 end
  returning * into fila;
  return jsonb_build_object('permitido', fila.usados <= tope, 'tope', tope,
    'minutos', greatest(1, ceil(extract(epoch from (fila.ventana_desde + interval '1 hour' - now())) / 60)::integer));
end $$;
revoke all on function public.consumir_cupo(uuid, text) from public, anon, authenticated;
grant execute on function public.consumir_cupo(uuid, text) to service_role;
