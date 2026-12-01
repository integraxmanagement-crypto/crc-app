-- Documentos (pedido del dueño, 01/12/2026). Debajo de «Equipo de SST».
--  · La ven el administrador general, los administradores de sede y los gestores: todos, los documentos de toda la empresa.
--  · Edita el administrador general y los gestores a los que él da permiso con el engranaje (doc_editores).
--  · Solo PDF (máx. 20 MB). Una versión nueva reemplaza a la anterior y la anterior se borra (decisión del dueño).
--  · Un documento «público» se puede ver (sin descargar) desde el QR general de la empresa, sin cuenta: eso lo sirve
--    la función del servidor «documentos-publicos», que usa doc_qr y doc_publicos (solo el servidor).

create table public.doc_clases (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  nombre text not null check (char_length(btrim(nombre)) between 2 and 60),
  creado_en timestamptz not null default now()
);
create unique index doc_clases_nombre on public.doc_clases (empresa_id, lower(btrim(nombre)));

create table public.documentos (
  id uuid primary key,
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  clase_id uuid not null references public.doc_clases (id),
  codigo text not null check (char_length(btrim(codigo)) between 1 and 40),
  nombre text not null check (char_length(btrim(nombre)) between 3 and 200),
  version text not null check (char_length(btrim(version)) between 1 and 20),
  aprobado_el date not null,
  vence_el date, -- null = «No aplica»
  publico boolean not null default false,
  archivo_ruta text not null,
  archivo_bytes integer not null check (archivo_bytes between 1 and 20971520),
  actualizado_por uuid references public.personas (id) on delete set null,
  actualizado_en timestamptz not null default now(),
  creado_en timestamptz not null default now(),
  check (vence_el is null or vence_el >= aprobado_el)
);
create unique index documentos_codigo on public.documentos (empresa_id, upper(btrim(codigo)));
create index documentos_clase on public.documentos (clase_id);

-- Gestores a los que el administrador general dio permiso de editar (el engranaje).
create table public.doc_editores (
  persona_id uuid primary key references public.personas (id) on delete cascade,
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  dado_por uuid references public.personas (id) on delete set null,
  dado_en timestamptz not null default now()
);

-- QR general de cada empresa: un código al azar (no el identificador de la empresa).
create table public.doc_qr (
  empresa_id uuid primary key references public.empresas (id) on delete cascade,
  token text not null unique check (token ~ '^[0-9a-f]{64}$'),
  creado_en timestamptz not null default now()
);

-- ¿Veo Documentos? Administrador general, administrador de sede o gestor con vínculo activo.
create function app.doc_veo() returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((app.mi_vinculo_activo()).rol in ('admin_empresa', 'admin_sede', 'gestor'), false);
$$;

-- ¿Edito Documentos? El administrador general, o un gestor con el permiso del engranaje en su empresa.
create function app.doc_edito() returns boolean language sql stable security definer set search_path = '' as $$
  select case (app.mi_vinculo_activo()).rol
    when 'admin_empresa' then true
    when 'gestor' then exists (select 1 from public.doc_editores d
                               where d.persona_id = (select auth.uid()) and d.empresa_id = (select app.mi_empresa()))
    else false end;
$$;

alter table public.doc_clases enable row level security;
alter table public.documentos enable row level security;
alter table public.doc_editores enable row level security;
alter table public.doc_qr enable row level security;

create policy "Documentos: clases de mi empresa" on public.doc_clases for select to authenticated
  using (empresa_id = (select app.mi_empresa()) and (select app.doc_veo()));
create policy "Documentos: documentos de mi empresa" on public.documentos for select to authenticated
  using (empresa_id = (select app.mi_empresa()) and (select app.doc_veo()));
create policy "Documentos: editores de mi empresa" on public.doc_editores for select to authenticated
  using (empresa_id = (select app.mi_empresa()) and (select app.doc_veo()));
-- doc_qr: sin política; el código se pide con doc_qr_token().

revoke all on public.doc_clases, public.documentos, public.doc_editores, public.doc_qr from anon, public, authenticated;
grant select on public.doc_clases, public.documentos, public.doc_editores to authenticated;

-- ───── Almacén de los PDF: privado; carpeta <empresa>/<documento>/<8 letras>.pdf ─────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documentos', 'documentos', false, 20971520, array['application/pdf'])
on conflict (id) do nothing;

create function app.doc_puedo_subir(p_nombre text) returns boolean language sql stable security definer set search_path = '' as $$
  select p_nombre ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f]{8}\.pdf$'
    and split_part(p_nombre, '/', 1) = (select app.mi_empresa())::text
    and (select app.doc_edito())
    -- documento nuevo (aún sin fila) o uno de mi empresa
    and not exists (select 1 from public.documentos d
                    where d.id::text = split_part(p_nombre, '/', 2) and d.empresa_id <> (select app.mi_empresa()));
$$;
create function app.doc_puedo_ver_archivo(p_nombre text) returns boolean language sql stable security definer set search_path = '' as $$
  select split_part(p_nombre, '/', 1) = (select app.mi_empresa())::text and (select app.doc_veo());
$$;
-- Solo se borran archivos que ya no son el vigente de ningún documento (la versión anterior, un intento a medias).
create function app.doc_puedo_borrar_archivo(p_nombre text) returns boolean language sql stable security definer set search_path = '' as $$
  select split_part(p_nombre, '/', 1) = (select app.mi_empresa())::text and (select app.doc_edito())
    and not exists (select 1 from public.documentos d where d.archivo_ruta = p_nombre);
$$;

create policy "Documentos: subir PDF" on storage.objects for insert to authenticated
  with check (bucket_id = 'documentos' and app.doc_puedo_subir(name));
create policy "Documentos: ver PDF" on storage.objects for select to authenticated
  using (bucket_id = 'documentos' and app.doc_puedo_ver_archivo(name));
create policy "Documentos: borrar PDF que ya no se usa" on storage.objects for delete to authenticated
  using (bucket_id = 'documentos' and app.doc_puedo_borrar_archivo(name));

-- ───── Funciones que usa la app ─────

-- Qué puedo hacer: { veo, edito, general }.
create function public.doc_mi_acceso() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('veo', app.doc_veo(), 'edito', app.doc_edito(),
                            'general', coalesce((app.mi_vinculo_activo()).rol = 'admin_empresa', false));
$$;

-- Crear o renombrar una clase (procedimiento, instructivo, manual…).
create function public.doc_guardar_clase(p_id uuid, p_nombre text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_empresa uuid := app.mi_empresa(); v_id uuid; v_nombre text := btrim(regexp_replace(coalesce(p_nombre, ''), '\s+', ' ', 'g'));
begin
  if not app.doc_edito() then raise exception 'No autorizado' using errcode = '42501'; end if;
  if char_length(v_nombre) not between 2 and 60 then raise exception 'El nombre de la clase debe tener entre 2 y 60 letras' using errcode = '22023'; end if;
  if exists (select 1 from public.doc_clases c where c.empresa_id = v_empresa and lower(btrim(c.nombre)) = lower(v_nombre) and c.id is distinct from p_id) then
    raise exception 'Ya existe la clase «%»', v_nombre using errcode = '22023';
  end if;
  if p_id is null then
    insert into public.doc_clases (empresa_id, nombre) values (v_empresa, v_nombre) returning id into v_id;
  else
    update public.doc_clases set nombre = v_nombre where id = p_id and empresa_id = v_empresa returning id into v_id;
    if v_id is null then raise exception 'La clase no existe' using errcode = '22023'; end if;
  end if;
  return v_id;
end $$;

-- Quitar una clase que ningún documento usa.
create function public.doc_borrar_clase(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not app.doc_edito() then raise exception 'No autorizado' using errcode = '42501'; end if;
  if exists (select 1 from public.documentos d where d.clase_id = p_id) then
    raise exception 'Hay documentos de esta clase: cámbialos de clase antes de quitarla' using errcode = '22023';
  end if;
  delete from public.doc_clases where id = p_id and empresa_id = app.mi_empresa();
end $$;

-- Crear o editar un documento. Con «archivo_ruta» nuevo, el PDF vigente pasa a ser ese y se devuelve la ruta del anterior
-- (la app lo borra del almacén). El tamaño se toma del almacén, no de lo que diga el equipo.
create function public.doc_guardar(p_datos jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := app.mi_empresa();
  v_id uuid;
  v_doc public.documentos;
  v_ruta text := nullif(btrim(coalesce(p_datos->>'archivo_ruta', '')), '');
  v_bytes integer;
  v_aprobado date;
  v_vence date;
  v_codigo text := btrim(regexp_replace(coalesce(p_datos->>'codigo', ''), '\s+', ' ', 'g'));
  v_nombre text := btrim(regexp_replace(coalesce(p_datos->>'nombre', ''), '\s+', ' ', 'g'));
  v_version text := btrim(coalesce(p_datos->>'version', ''));
  v_clase uuid;
  v_anterior text;
begin
  if not app.doc_edito() then raise exception 'No autorizado' using errcode = '42501'; end if;
  begin
    v_id := (p_datos->>'id')::uuid;
    v_clase := (p_datos->>'clase_id')::uuid;
    v_aprobado := (p_datos->>'aprobado_el')::date;
    v_vence := nullif(p_datos->>'vence_el', '')::date;
  exception when others then
    raise exception 'Datos no válidos' using errcode = '22023';
  end;
  if v_id is null then raise exception 'Falta el documento' using errcode = '22023'; end if;
  if char_length(v_codigo) not between 1 and 40 then raise exception 'Escribe el código (hasta 40 caracteres)' using errcode = '22023'; end if;
  if char_length(v_nombre) not between 3 and 200 then raise exception 'Escribe el nombre del documento (3 a 200 letras)' using errcode = '22023'; end if;
  if char_length(v_version) not between 1 and 20 then raise exception 'Escribe la versión (hasta 20 caracteres)' using errcode = '22023'; end if;
  if v_aprobado is null then raise exception 'Escribe la fecha de aprobación' using errcode = '22023'; end if;
  if v_aprobado > (now() at time zone 'America/Lima')::date then raise exception 'La fecha de aprobación no puede ser futura' using errcode = '22023'; end if;
  if v_vence is not null and v_vence < v_aprobado then raise exception 'El vencimiento no puede ser antes de la aprobación' using errcode = '22023'; end if;
  if not exists (select 1 from public.doc_clases c where c.id = v_clase and c.empresa_id = v_empresa) then
    raise exception 'Elige la clase del documento' using errcode = '22023';
  end if;
  if exists (select 1 from public.documentos d where d.empresa_id = v_empresa and upper(btrim(d.codigo)) = upper(v_codigo) and d.id <> v_id) then
    raise exception 'Ya hay un documento con el código «%»', v_codigo using errcode = '22023';
  end if;

  select * into v_doc from public.documentos where id = v_id;
  if v_doc.id is not null and v_doc.empresa_id <> v_empresa then raise exception 'No autorizado' using errcode = '42501'; end if;
  if v_doc.id is null and v_ruta is null then raise exception 'Sube el PDF del documento' using errcode = '22023'; end if;

  if v_ruta is not null and v_ruta is distinct from v_doc.archivo_ruta then
    if v_ruta !~ ('^' || v_empresa::text || '/' || v_id::text || '/[0-9a-f]{8}\.pdf$') then
      raise exception 'El PDF no está en la carpeta del documento' using errcode = '22023';
    end if;
    select (o.metadata->>'size')::integer into v_bytes from storage.objects o where o.bucket_id = 'documentos' and o.name = v_ruta;
    if v_bytes is null then raise exception 'El PDF no terminó de subir. Intenta de nuevo.' using errcode = '22023'; end if;
    if v_bytes not between 1 and 20971520 then raise exception 'El PDF pesa más de 20 MB' using errcode = '22023'; end if;
    v_anterior := v_doc.archivo_ruta;
  end if;

  if v_doc.id is null then
    insert into public.documentos (id, empresa_id, clase_id, codigo, nombre, version, aprobado_el, vence_el, publico, archivo_ruta, archivo_bytes, actualizado_por)
    values (v_id, v_empresa, v_clase, v_codigo, v_nombre, v_version, v_aprobado, v_vence, coalesce((p_datos->>'publico')::boolean, false),
            v_ruta, v_bytes, (select auth.uid()));
  else
    update public.documentos set clase_id = v_clase, codigo = v_codigo, nombre = v_nombre, version = v_version,
      aprobado_el = v_aprobado, vence_el = v_vence, publico = coalesce((p_datos->>'publico')::boolean, publico),
      archivo_ruta = coalesce(v_ruta, archivo_ruta), archivo_bytes = coalesce(v_bytes, archivo_bytes),
      actualizado_por = (select auth.uid()), actualizado_en = now()
    where id = v_id;
  end if;
  return jsonb_build_object('anterior', v_anterior);
end $$;

-- Eliminar un documento. Devuelve la ruta del PDF para que la app lo borre del almacén.
create function public.doc_eliminar(p_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_ruta text;
begin
  if not app.doc_edito() then raise exception 'No autorizado' using errcode = '42501'; end if;
  delete from public.documentos where id = p_id and empresa_id = app.mi_empresa() returning archivo_ruta into v_ruta;
  if v_ruta is null then raise exception 'El documento no existe' using errcode = '22023'; end if;
  return v_ruta;
end $$;

-- El engranaje: gestores de la empresa y si pueden editar. Solo el administrador general.
create function public.doc_gestores() returns table (persona_id uuid, apellidos_nombres text, puede_editar boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if coalesce((app.mi_vinculo_activo()).rol, '') <> 'admin_empresa' then raise exception 'No autorizado' using errcode = '42501'; end if;
  return query
    select v.persona_id, p.apellidos_nombres,
           exists (select 1 from public.doc_editores d where d.persona_id = v.persona_id and d.empresa_id = v.empresa_id)
    from public.vinculos v join public.personas p on p.id = v.persona_id
    where v.empresa_id = app.mi_empresa() and v.estado = 'activo' and v.rol = 'gestor'
    order by p.apellidos_nombres;
end $$;

create function public.doc_dar_edicion(p_persona uuid, p_puede boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v_empresa uuid := app.mi_empresa();
begin
  if coalesce((app.mi_vinculo_activo()).rol, '') <> 'admin_empresa' then raise exception 'No autorizado' using errcode = '42501'; end if;
  if p_puede then
    if not exists (select 1 from public.vinculos v where v.persona_id = p_persona and v.empresa_id = v_empresa and v.estado = 'activo' and v.rol = 'gestor') then
      raise exception 'Solo se puede dar este permiso a gestores de tu empresa' using errcode = '22023';
    end if;
    insert into public.doc_editores (persona_id, empresa_id, dado_por) values (p_persona, v_empresa, (select auth.uid()))
    on conflict (persona_id) do update set empresa_id = excluded.empresa_id, dado_por = excluded.dado_por, dado_en = now();
  else
    delete from public.doc_editores where persona_id = p_persona and empresa_id = v_empresa;
  end if;
end $$;

-- Código del QR general de mi empresa (se crea la primera vez).
create function public.doc_qr_token() returns text
language plpgsql security definer set search_path = '' as $$
declare v_empresa uuid := app.mi_empresa(); v_token text;
begin
  if not app.doc_veo() then raise exception 'No autorizado' using errcode = '42501'; end if;
  select token into v_token from public.doc_qr where empresa_id = v_empresa;
  if v_token is null then
    insert into public.doc_qr (empresa_id, token)
    values (v_empresa, replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''))
    on conflict (empresa_id) do nothing;
    select token into v_token from public.doc_qr where empresa_id = v_empresa;
  end if;
  return v_token;
end $$;

-- Solo el servidor (función documentos-publicos): la empresa del QR y sus documentos públicos, sin rutas de archivos.
create function public.doc_publicos(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when q.empresa_id is null then null else jsonb_build_object(
    'empresa', coalesce(nullif(btrim(e.nombre_comercial), ''), e.razon_social),
    'documentos', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'codigo', d.codigo, 'nombre', d.nombre, 'version', d.version,
                                                                 'aprobado_el', d.aprobado_el, 'vence_el', d.vence_el, 'clase', c.nombre)
                                             order by c.nombre, d.codigo)
                            from public.documentos d join public.doc_clases c on c.id = d.clase_id
                            where d.empresa_id = q.empresa_id and d.publico), '[]'::jsonb)) end
  from (select 1) uno
  left join public.doc_qr q on q.token = p_token and p_token ~ '^[0-9a-f]{64}$'
  left join public.empresas e on e.id = q.empresa_id and e.estado = 'activa';
$$;

revoke all on function app.doc_veo(), app.doc_edito(), app.doc_puedo_subir(text), app.doc_puedo_ver_archivo(text),
  app.doc_puedo_borrar_archivo(text) from public, anon;
grant execute on function app.doc_veo(), app.doc_edito(), app.doc_puedo_subir(text), app.doc_puedo_ver_archivo(text),
  app.doc_puedo_borrar_archivo(text) to authenticated;
revoke all on function public.doc_mi_acceso(), public.doc_guardar_clase(uuid, text), public.doc_borrar_clase(uuid),
  public.doc_guardar(jsonb), public.doc_eliminar(uuid), public.doc_gestores(), public.doc_dar_edicion(uuid, boolean),
  public.doc_qr_token(), public.doc_publicos(text) from public, anon, authenticated;
grant execute on function public.doc_mi_acceso(), public.doc_guardar_clase(uuid, text), public.doc_borrar_clase(uuid),
  public.doc_guardar(jsonb), public.doc_eliminar(uuid), public.doc_gestores(), public.doc_dar_edicion(uuid, boolean),
  public.doc_qr_token() to authenticated;
grant execute on function public.doc_publicos(text) to service_role;
