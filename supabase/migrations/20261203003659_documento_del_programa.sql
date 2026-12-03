-- El programa anual también en Documentos (pedido del dueño, 02/12/2026): un solo documento «Programa anual de SST» por
-- empresa (y por sede, si el programa es de una sede), en la clase «Programas», público, con el PDF de línea base (solo lo
-- programado, sin avance) del último programa publicado. Se publica al aprobar el programa y, después de cambios, con el
-- botón «Publicar en Documentos». Lo puede hacer quien puede aprobar ese programa. Se reemplaza el PDF (sin historial).
-- No toca empresas, sedes, personas, vínculos, roles ni permisos.

create table public.doc_programas (
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  alcance text not null, -- 'general' o el id de la sede del programa
  documento_id uuid not null unique,
  programa_id uuid references public.passt_programas (id) on delete set null,
  publicado_por uuid references public.personas (id) on delete set null,
  publicado_en timestamptz,
  primary key (empresa_id, alcance)
);
alter table public.doc_programas enable row level security;
revoke all on public.doc_programas from anon, public, authenticated;
-- Sin política de lectura: solo lo usan las funciones de abajo.

-- ¿Puedo publicar en Documentos el PDF de este documento de programa? (quien puede aprobar un programa de ese alcance)
create function app.doc_puedo_publicar_doc(p_doc uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.doc_programas dp
    join public.passt_programas pr on pr.empresa_id = dp.empresa_id and coalesce(pr.sede_id::text, 'general') = dp.alcance and pr.vigente
    where dp.documento_id = p_doc and app.puedo_programa(pr.empresa_id, pr.sede_id, 'passt.aprobar'));
$$;
revoke all on function app.doc_puedo_publicar_doc(uuid) from public, anon;
grant execute on function app.doc_puedo_publicar_doc(uuid) to authenticated;

-- Subir y borrar en el almacén: además de quien edita Documentos, quien publica el programa (solo en la carpeta de su documento).
create or replace function app.doc_puedo_subir(p_nombre text) returns boolean language sql stable security definer set search_path = '' as $$
  select p_nombre ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f]{8}\.pdf$' and (
    (split_part(p_nombre, '/', 1) = (select app.mi_empresa())::text
      and (select app.doc_edito())
      and not exists (select 1 from public.documentos d
                      where d.id::text = split_part(p_nombre, '/', 2) and d.empresa_id <> (select app.mi_empresa())))
    or exists (select 1 from public.doc_programas dp
               where dp.documento_id::text = split_part(p_nombre, '/', 2) and dp.empresa_id::text = split_part(p_nombre, '/', 1)
                 and app.doc_puedo_publicar_doc(dp.documento_id)));
$$;
create or replace function app.doc_puedo_borrar_archivo(p_nombre text) returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.documentos d where d.archivo_ruta = p_nombre) and (
    (split_part(p_nombre, '/', 1) = (select app.mi_empresa())::text and (select app.doc_edito()))
    or exists (select 1 from public.doc_programas dp
               where dp.documento_id::text = split_part(p_nombre, '/', 2) and dp.empresa_id::text = split_part(p_nombre, '/', 1)
                 and app.doc_puedo_publicar_doc(dp.documento_id)));
$$;

-- Paso 1: el documento del programa (se crea la primera vez). Devuelve dónde subir el PDF.
create function public.doc_preparar_programa(p_programa uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare pr public.passt_programas; v_alcance text; v_doc uuid;
begin
  select * into pr from public.passt_programas where id = p_programa;
  if pr.id is null or not app.puedo_programa(pr.empresa_id, pr.sede_id, 'passt.aprobar') then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  if pr.estado <> 'aprobado' or not pr.vigente then raise exception 'Primero aprueba el programa' using errcode = '22023'; end if;
  v_alcance := coalesce(pr.sede_id::text, 'general');
  insert into public.doc_programas (empresa_id, alcance, documento_id) values (pr.empresa_id, v_alcance, gen_random_uuid())
  on conflict (empresa_id, alcance) do nothing;
  select documento_id into v_doc from public.doc_programas where empresa_id = pr.empresa_id and alcance = v_alcance;
  return jsonb_build_object('documento_id', v_doc, 'empresa_id', pr.empresa_id);
end $$;

-- Paso 2: el PDF ya subido pasa a ser el del documento «Programa anual de SST». Devuelve la ruta del PDF anterior (para borrarlo).
create function public.doc_publicar_programa(p_programa uuid, p_ruta text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  pr public.passt_programas; dp public.doc_programas; d public.documentos;
  v_clase uuid; v_codigo text; v_nombre text; v_bytes integer; v_aprobado date; v_anterior text;
begin
  select * into pr from public.passt_programas where id = p_programa;
  if pr.id is null or not app.puedo_programa(pr.empresa_id, pr.sede_id, 'passt.aprobar') then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  if pr.estado <> 'aprobado' or not pr.vigente then raise exception 'Primero aprueba el programa' using errcode = '22023'; end if;
  select * into dp from public.doc_programas where empresa_id = pr.empresa_id and alcance = coalesce(pr.sede_id::text, 'general');
  if dp.documento_id is null then raise exception 'Prepara primero el documento' using errcode = '22023'; end if;
  if p_ruta is null or p_ruta !~ ('^' || pr.empresa_id::text || '/' || dp.documento_id::text || '/[0-9a-f]{8}\.pdf$') then
    raise exception 'El PDF no está en la carpeta del documento' using errcode = '22023';
  end if;
  select (o.metadata ->> 'size')::integer into v_bytes from storage.objects o where o.bucket_id = 'documentos' and o.name = p_ruta;
  if v_bytes is null then raise exception 'El PDF no terminó de subir. Intenta de nuevo.' using errcode = '22023'; end if;
  if v_bytes not between 1 and 20971520 then raise exception 'El PDF pesa más de 20 MB' using errcode = '22023'; end if;

  -- Clase «Programas» (se crea si no existe).
  select id into v_clase from public.doc_clases where empresa_id = pr.empresa_id and lower(btrim(nombre)) = 'programas';
  if v_clase is null then
    insert into public.doc_clases (empresa_id, nombre) values (pr.empresa_id, 'Programas') returning id into v_clase;
  end if;

  select * into d from public.documentos where id = dp.documento_id;
  v_codigo := coalesce(nullif(btrim(pr.codigo_formato), ''), 'PASST');
  if exists (select 1 from public.documentos x where x.empresa_id = pr.empresa_id and upper(btrim(x.codigo)) = upper(v_codigo) and x.id <> dp.documento_id) then
    v_codigo := left(v_codigo, 30) || ' (programa)';
    if exists (select 1 from public.documentos x where x.empresa_id = pr.empresa_id and upper(btrim(x.codigo)) = upper(v_codigo) and x.id <> dp.documento_id) then
      raise exception 'Ya hay un documento con el código «%»: cámbiale el código para publicar el programa', coalesce(nullif(btrim(pr.codigo_formato), ''), 'PASST') using errcode = '22023';
    end if;
  end if;
  v_nombre := 'Programa anual de SST ' || pr.anio
    || coalesce(' · ' || (select s.nombre from public.sedes s where s.id = pr.sede_id), '');
  v_aprobado := least(coalesce(pr.fecha_aprobacion, (pr.aprobado_en at time zone 'America/Lima')::date, (now() at time zone 'America/Lima')::date),
                      (now() at time zone 'America/Lima')::date);

  if d.id is null then
    insert into public.documentos (id, empresa_id, clase_id, codigo, nombre, version, aprobado_el, vence_el, publico, archivo_ruta, archivo_bytes, actualizado_por)
    values (dp.documento_id, pr.empresa_id, v_clase, v_codigo, v_nombre, coalesce(nullif(btrim(pr.version_formato), ''), '1'), v_aprobado, null, true,
            p_ruta, v_bytes, (select auth.uid()));
  else
    v_anterior := case when d.archivo_ruta <> p_ruta then d.archivo_ruta end;
    update public.documentos set clase_id = v_clase, codigo = v_codigo, nombre = v_nombre,
      version = coalesce(nullif(btrim(pr.version_formato), ''), '1'), aprobado_el = v_aprobado,
      archivo_ruta = p_ruta, archivo_bytes = v_bytes, actualizado_por = (select auth.uid()), actualizado_en = now()
    where id = d.id;
  end if;
  update public.doc_programas set programa_id = pr.id, publicado_por = (select auth.uid()), publicado_en = now()
  where empresa_id = dp.empresa_id and alcance = dp.alcance;
  return jsonb_build_object('anterior', v_anterior, 'documento_id', dp.documento_id);
end $$;

revoke all on function public.doc_preparar_programa(uuid), public.doc_publicar_programa(uuid, text) from public, anon;
grant execute on function public.doc_preparar_programa(uuid), public.doc_publicar_programa(uuid, text) to authenticated;
