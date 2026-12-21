-- Bloqueo de ingreso en dos rondas (pedido del dueño, 21/12/2026).
--   · 3 contraseñas equivocadas seguidas con el mismo documento  → bloqueo de 15 minutos.
--   · Pasado ese tiempo, 3 equivocadas más (6 seguidas en total)   → bloqueo PERMANENTE:
--     solo se levanta cuando un administrador (o el dueño) da una contraseña nueva a la persona.
-- «Seguidas» = desde el último ingreso correcto o desde la última contraseña dada por un administrador.
-- Excepción: las cuentas de dueños de la plataforma NO se bloquean para siempre (no hay nadie por encima que las
-- restablezca salvo la herramienta de rescate): siguen con bloqueo temporal de 15 minutos tras 3 fallos seguidos.
-- Sin cambios: el tope por dirección de internet (30 fallos en 15 minutos → 15 minutos).

create or replace function public.fallos_seguidos(p_tipo text, p_numero text) returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::integer from public.intentos_ingreso i
  where i.tipo_documento = p_tipo and i.numero_documento = p_numero and i.resultado in ('fallo', 'en_curso')
    and i.creado_en > greatest(
      coalesce((select max(x.creado_en) from public.intentos_ingreso x
                where x.tipo_documento = p_tipo and x.numero_documento = p_numero and x.resultado = 'exito'), '-infinity'::timestamptz),
      coalesce((select max(c.dado_en) from public.contrasenas_dadas c join public.personas pe on pe.id = c.persona_id
                where pe.tipo_documento = p_tipo and pe.numero_documento = p_numero), '-infinity'::timestamptz));
$$;

create or replace function public.bloqueo_ingreso(p_tipo text, p_numero text, p_ip text) returns timestamptz
language sql stable security definer set search_path = '' as $$
  with dueno as (
    select exists (select 1 from public.personas pe join public.duenos_plataforma d on d.persona_id = pe.id
                   where pe.tipo_documento = p_tipo and pe.numero_documento = p_numero) as es
  ),
  desde as (
    select greatest(
      coalesce((select max(x.creado_en) from public.intentos_ingreso x
                where x.tipo_documento = p_tipo and x.numero_documento = p_numero and x.resultado = 'exito'), '-infinity'::timestamptz),
      coalesce((select max(c.dado_en) from public.contrasenas_dadas c join public.personas pe on pe.id = c.persona_id
                where pe.tipo_documento = p_tipo and pe.numero_documento = p_numero), '-infinity'::timestamptz)) as t
  ),
  fallos_doc as (
    select i.creado_en, row_number() over (order by i.creado_en) as n
    from public.intentos_ingreso i, desde d
    where i.tipo_documento = p_tipo and i.numero_documento = p_numero and i.resultado in ('fallo', 'en_curso') and i.creado_en > d.t
  ),
  fallos_dueno as (
    select creado_en from fallos_doc where creado_en > now() - interval '15 minutes'
  ),
  fallos_ip as (
    select creado_en from public.intentos_ingreso
    where p_ip is not null and ip = p_ip and resultado in ('fallo', 'en_curso') and creado_en > now() - interval '15 minutes'
  )
  select greatest(
    case when not (select es from dueno) then
      case when (select count(*) from fallos_doc) >= 6 then 'infinity'::timestamptz
           when (select count(*) from fallos_doc) >= 3 then (select creado_en from fallos_doc where n = 3) + interval '15 minutes'
      end
    end,
    case when (select es from dueno) and (select count(*) from fallos_dueno) >= 3
         then (select max(creado_en) from fallos_dueno) + interval '15 minutes' end,
    case when (select count(*) from fallos_ip) >= 30 then (select max(creado_en) from fallos_ip) + interval '15 minutes' end
  );
$$;

create or replace function public.reservar_intento(p_tipo text, p_numero text, p_ip text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_hasta timestamptz; v_id bigint; v_n integer; v_dueno boolean;
begin
  perform pg_advisory_xact_lock(hashtextextended('crc-ingreso-doc:' || p_tipo || ':' || p_numero, 0));
  if p_ip is not null then perform pg_advisory_xact_lock(hashtextextended('crc-ingreso-ip:' || p_ip, 0)); end if;
  v_hasta := public.bloqueo_ingreso(p_tipo, p_numero, p_ip);
  if v_hasta is not null and v_hasta > now() then
    insert into public.intentos_ingreso (tipo_documento, numero_documento, resultado, ip) values (p_tipo, p_numero, 'bloqueado', p_ip);
    if v_hasta = 'infinity'::timestamptz then return jsonb_build_object('permanente', true); end if;
    v_n := public.fallos_seguidos(p_tipo, p_numero);
    v_dueno := exists (select 1 from public.personas pe join public.duenos_plataforma d on d.persona_id = pe.id
                       where pe.tipo_documento = p_tipo and pe.numero_documento = p_numero);
    -- aviso_permanente: este bloqueo es la primera ronda; si se repite, la cuenta quedará bloqueada hasta una contraseña nueva.
    return jsonb_build_object('hasta', v_hasta, 'aviso_permanente', (v_n between 3 and 5 and not v_dueno));
  end if;
  insert into public.intentos_ingreso (tipo_documento, numero_documento, resultado, ip) values (p_tipo, p_numero, 'en_curso', p_ip) returning id into v_id;
  return jsonb_build_object('id', v_id);
end $$;

revoke all on function public.fallos_seguidos(text, text) from public, anon, authenticated;
grant execute on function public.fallos_seguidos(text, text) to service_role;
