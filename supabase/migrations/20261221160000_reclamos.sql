-- Reclamos y consultas (pedido del dueño, 21/12/2026): cualquier persona con cuenta escribe un reclamo, una consulta o un pedido sobre sus datos
-- al dueño de la plataforma. Quien escribe ve solo lo suyo y la respuesta; el dueño ve todos y responde. No es el libro de reclamaciones oficial.
-- Nadie escribe directo en estas tablas: entra por enviar_reclamo() y se responde por responder_reclamo(). No cambia tablas existentes.

create sequence public.reclamos_numero_seq;

create table public.reclamos (
  id uuid primary key default gen_random_uuid(),
  numero text not null unique,
  persona_id uuid not null references public.personas (id),
  empresa_id uuid references public.empresas (id),
  nombre text not null check (char_length(btrim(nombre)) between 2 and 120),
  documento_tipo text,
  documento_numero text,
  tipo text not null check (tipo in ('reclamo', 'consulta', 'datos')),
  detalle text not null check (char_length(btrim(detalle)) between 5 and 3000),
  pedido text check (pedido is null or char_length(pedido) <= 1000),
  estado text not null default 'recibido' check (estado in ('recibido', 'en_atencion', 'respondido')),
  creada_en timestamptz not null default now(),
  limite_en timestamptz not null default now() + interval '14 days',
  respondida_en timestamptz
);
create index reclamos_creada_idx on public.reclamos (creada_en desc);
create index reclamos_persona_idx on public.reclamos (persona_id, creada_en desc);
alter table public.reclamos enable row level security;
create policy "Reclamos: el dueño ve todos y cada persona los suyos" on public.reclamos for select to authenticated
  using ((select app.es_dueno_plataforma()) or persona_id = (select auth.uid()));
revoke all on public.reclamos from anon, authenticated;
grant select on public.reclamos to authenticated;

create table public.reclamos_respuestas (
  id uuid primary key default gen_random_uuid(),
  reclamo_id uuid not null references public.reclamos (id) on delete cascade,
  persona_id uuid not null references public.personas (id),
  texto text not null check (char_length(btrim(texto)) between 1 and 3000),
  creada_en timestamptz not null default now()
);
create index reclamos_respuestas_idx on public.reclamos_respuestas (reclamo_id, creada_en);
alter table public.reclamos_respuestas enable row level security;
create policy "Respuestas a reclamos: el dueño y quien reclamó" on public.reclamos_respuestas for select to authenticated
  using ((select app.es_dueno_plataforma()) or exists (select 1 from public.reclamos r where r.id = reclamo_id and r.persona_id = (select auth.uid())));
revoke all on public.reclamos_respuestas from anon, authenticated;
grant select on public.reclamos_respuestas to authenticated;

-- Enviar: cualquiera con cuenta, a su nombre. Tope de 5 por hora. Devuelve el número de seguimiento.
create function public.enviar_reclamo(p_tipo text, p_nombre text, p_detalle text, p_pedido text) returns text
language plpgsql security definer set search_path = '' as $$
declare yo uuid := (select auth.uid()); num text; emp uuid; td text; nd text;
begin
  if yo is null or not exists (select 1 from public.personas where id = yo) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  if coalesce(p_tipo, '') not in ('reclamo', 'consulta', 'datos') then
    raise exception 'Elige qué quieres enviar.' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_nombre, ''))) < 2 or char_length(p_nombre) > 120 then
    raise exception 'Escribe tu nombre.' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_detalle, ''))) < 5 or char_length(p_detalle) > 3000 then
    raise exception 'Cuéntanos qué pasó (entre 5 y 3000 letras).' using errcode = '22023';
  end if;
  if char_length(coalesce(p_pedido, '')) > 1000 then
    raise exception 'El pedido es demasiado largo.' using errcode = '22023';
  end if;
  if (select count(*) from public.reclamos where persona_id = yo and creada_en > now() - interval '1 hour') >= 5 then
    raise exception 'Enviaste varios mensajes seguidos. Inténtalo más tarde.' using errcode = '22023';
  end if;
  select v.empresa_id into emp from public.vinculos v where v.persona_id = yo and v.estado = 'activo' limit 1;
  select p.tipo_documento, p.numero_documento into td, nd from public.personas p where p.id = yo;
  num := 'R-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.reclamos_numero_seq')::text, 4, '0');
  insert into public.reclamos (numero, persona_id, empresa_id, nombre, documento_tipo, documento_numero, tipo, detalle, pedido)
  values (num, yo, emp, btrim(p_nombre), td, nd, p_tipo, btrim(p_detalle), nullif(btrim(coalesce(p_pedido, '')), ''));
  return num;
end $$;
revoke all on function public.enviar_reclamo(text, text, text, text) from public, anon;
grant execute on function public.enviar_reclamo(text, text, text, text) to authenticated;

-- Responder y cambiar el estado: solo el dueño de la plataforma.
create function public.responder_reclamo(p_reclamo uuid, p_texto text, p_estado text) returns void
language plpgsql security definer set search_path = '' as $$
declare yo uuid := (select auth.uid());
begin
  if yo is null or not (select app.es_dueno_plataforma()) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  if coalesce(p_estado, '') not in ('en_atencion', 'respondido') then
    raise exception 'Estado no válido.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.reclamos where id = p_reclamo) then
    raise exception 'El reclamo ya no existe.' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_texto, ''))) < 1 or char_length(p_texto) > 3000 then
    raise exception 'Escribe tu respuesta (hasta 3000 letras).' using errcode = '22023';
  end if;
  insert into public.reclamos_respuestas (reclamo_id, persona_id, texto) values (p_reclamo, yo, btrim(p_texto));
  update public.reclamos set estado = p_estado,
    respondida_en = case when p_estado = 'respondido' then coalesce(respondida_en, now()) else respondida_en end
  where id = p_reclamo;
end $$;
revoke all on function public.responder_reclamo(uuid, text, text) from public, anon;
grant execute on function public.responder_reclamo(uuid, text, text) to authenticated;

-- «Ver como»: las tablas nuevas también quedan en solo lectura para esas sesiones.
select app.proteger_tablas_solo_lectura();
