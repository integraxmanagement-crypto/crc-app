-- Ideas y comentarios (pedido del dueño, 17/11/2026): cualquier persona con sesión envía una idea desde «¿Cómo podemos mejorar?».
-- Solo el dueño de la plataforma las ve todas y puede responderlas. Quien envía no vuelve a ver su idea ni las respuestas.
-- Nadie escribe directo en estas tablas: la idea entra por enviar_idea() y la respuesta por responder_idea().
-- No cambia tablas existentes.

create table public.ideas (
  id uuid primary key default gen_random_uuid(),
  persona_id uuid not null references public.personas (id),
  empresa_id uuid references public.empresas (id),
  nombre text not null check (char_length(btrim(nombre)) between 2 and 120),
  descripcion text not null check (char_length(btrim(descripcion)) between 5 and 2000),
  creada_en timestamptz not null default now()
);
create index ideas_creada_en_idx on public.ideas (creada_en desc);
create index ideas_persona_idx on public.ideas (persona_id, creada_en desc);
alter table public.ideas enable row level security;
create policy "Ideas: solo el dueño" on public.ideas for select to authenticated using ((select app.es_dueno_plataforma()));
revoke all on public.ideas from anon, authenticated;
grant select on public.ideas to authenticated;

create table public.ideas_respuestas (
  id uuid primary key default gen_random_uuid(),
  idea_id uuid not null references public.ideas (id) on delete cascade,
  persona_id uuid not null references public.personas (id),
  texto text not null check (char_length(btrim(texto)) between 1 and 2000),
  creada_en timestamptz not null default now()
);
create index ideas_respuestas_idea_idx on public.ideas_respuestas (idea_id, creada_en);
alter table public.ideas_respuestas enable row level security;
create policy "Respuestas a ideas: solo el dueño" on public.ideas_respuestas for select to authenticated using ((select app.es_dueno_plataforma()));
revoke all on public.ideas_respuestas from anon, authenticated;
grant select on public.ideas_respuestas to authenticated;

-- Enviar una idea: cualquiera con sesión, a su propio nombre de cuenta. Tope de 10 por hora para que no se llene de basura.
create function public.enviar_idea(p_nombre text, p_descripcion text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare yo uuid := (select auth.uid()); nuevo uuid; empresa uuid;
begin
  if yo is null or not exists (select 1 from public.personas where id = yo) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_nombre, ''))) < 2 then
    raise exception 'Escribe tu nombre.' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_descripcion, ''))) < 5 then
    raise exception 'Cuéntanos tu idea (al menos unas palabras).' using errcode = '22023';
  end if;
  if char_length(p_nombre) > 120 or char_length(p_descripcion) > 2000 then
    raise exception 'El texto es demasiado largo.' using errcode = '22023';
  end if;
  if (select count(*) from public.ideas where persona_id = yo and creada_en > now() - interval '1 hour') >= 10 then
    raise exception 'Enviaste muchas ideas seguidas. Inténtalo más tarde.' using errcode = '22023';
  end if;
  select v.empresa_id into empresa from public.vinculos v where v.persona_id = yo and v.estado = 'activo' limit 1;
  insert into public.ideas (persona_id, empresa_id, nombre, descripcion)
  values (yo, empresa, btrim(p_nombre), btrim(p_descripcion)) returning id into nuevo;
  return nuevo;
end $$;
revoke all on function public.enviar_idea(text, text) from public, anon;
grant execute on function public.enviar_idea(text, text) to authenticated;

-- Responder o comentar una idea: solo el dueño de la plataforma.
create function public.responder_idea(p_idea uuid, p_texto text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare yo uuid := (select auth.uid()); nuevo uuid;
begin
  if yo is null or not (select app.es_dueno_plataforma()) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  if not exists (select 1 from public.ideas where id = p_idea) then
    raise exception 'La idea ya no existe.' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_texto, ''))) < 1 or char_length(p_texto) > 2000 then
    raise exception 'Escribe tu respuesta (hasta 2000 letras).' using errcode = '22023';
  end if;
  insert into public.ideas_respuestas (idea_id, persona_id, texto) values (p_idea, yo, btrim(p_texto)) returning id into nuevo;
  return nuevo;
end $$;
revoke all on function public.responder_idea(uuid, text) from public, anon;
grant execute on function public.responder_idea(uuid, text) to authenticated;
