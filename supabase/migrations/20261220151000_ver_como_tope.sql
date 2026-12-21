-- Tope de uso de la función «ver-como» (20/12/2026): 120 aperturas por hora y persona. Igual que antes para las demás funciones.
create or replace function public.consumir_cupo(p_persona uuid, p_accion text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  tope integer := case p_accion
    when 'crear-cuenta' then 60 when 'dar-contrasena' then 30 when 'carga-personal' then 20
    when 'registrar-inspeccion' then 600 when 'confirmar-entrega-epp' then 120 when 'cambiar-contrasena' then 10
    when 'ver-como' then 120 else null end;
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
