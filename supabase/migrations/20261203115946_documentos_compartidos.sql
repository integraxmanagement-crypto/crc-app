-- Documentos compartidos con grupos (pedido del dueño, 03/12/2026). Además de privado y público, un documento se puede compartir
-- con grupos: roles adicionales (Miembro de comité de SST, Brigadista, Monitor de seguridad y los propios de la empresa) y tipos de
-- cuenta (gestores, usuarios gestores, usuarios). Las personas de esos grupos lo ven en «Documentos» (solo verlo, sin descargar),
-- junto con los públicos; no ven los privados. Solo cambia la tabla documentos (una columna nueva) y sus reglas de lectura.

create function pg_temp.parchar(p_funcion regprocedure, p_viejo text, p_nuevo text) returns void language plpgsql as $$
declare d text;
begin
  d := pg_get_functiondef(p_funcion);
  if position(p_viejo in d) = 0 then raise exception 'No se encontró el texto a cambiar en %: %', p_funcion, p_viejo; end if;
  execute replace(d, p_viejo, p_nuevo);
end $$;

-- Códigos: 'miembro_comite' | 'brigadista' | 'monitor_seguridad' | 'r-<id de un rol propio>' | 'cuenta:gestor' | 'cuenta:usuario_gestor' | 'cuenta:usuario'
alter table public.documentos add column compartido_con text[] not null default '{}';
alter table public.documentos add constraint documentos_compartido_check check (
  cardinality(compartido_con) <= 30 and not (publico and cardinality(compartido_con) > 0));

-- ¿Está compartido conmigo? (por mi tipo de cuenta o por un rol adicional que tengo en esa empresa)
create function app.doc_compartido_conmigo(p_empresa uuid, p_codigos text[]) returns boolean language sql stable security definer set search_path = '' as $$
  select cardinality(p_codigos) > 0 and exists (
    select 1 from public.vinculos v
    where v.persona_id = (select auth.uid()) and v.estado = 'activo' and v.empresa_id = p_empresa
      and (('cuenta:' || v.rol) = any (p_codigos)
           or exists (select 1 from public.etiquetas_persona e where e.vinculo_id = v.id and e.etiqueta = any (p_codigos))));
$$;
revoke all on function app.doc_compartido_conmigo(uuid, text[]) from public, anon;
grant execute on function app.doc_compartido_conmigo(uuid, text[]) to authenticated;

-- Revisa los grupos elegidos (que existan en la empresa) y los devuelve ordenados y sin repetir.
create function app.doc_revisar_compartido(p_empresa uuid, p_codigos jsonb) returns text[] language plpgsql stable security definer set search_path = '' as $$
declare v text[] := '{}'; c text;
begin
  if p_codigos is null or jsonb_typeof(p_codigos) <> 'array' then return v; end if;
  for c in select distinct x from jsonb_array_elements_text(p_codigos) x loop
    if not (c in ('miembro_comite', 'brigadista', 'monitor_seguridad', 'cuenta:gestor', 'cuenta:usuario_gestor', 'cuenta:usuario')
            or (c ~ '^r-[0-9a-f-]{36}$' and exists (select 1 from public.roles_adicionales r where 'r-' || r.id::text = c and r.empresa_id = p_empresa))) then
      raise exception 'Uno de los grupos no existe en la empresa' using errcode = '22023';
    end if;
    v := v || c;
  end loop;
  if cardinality(v) > 30 then raise exception 'Demasiados grupos (máximo 30)' using errcode = '22023'; end if;
  return v;
end $$;
revoke all on function app.doc_revisar_compartido(uuid, jsonb) from public, anon, authenticated;

-- Lectura: además de administradores y gestores (todo), cualquiera de la empresa ve lo público y lo compartido con sus grupos.
create policy "Documentos: públicos o compartidos conmigo" on public.documentos for select to authenticated
  using (empresa_id = (select app.mi_empresa()) and (publico or app.doc_compartido_conmigo(empresa_id, compartido_con)));
create policy "Documentos: clases para la empresa" on public.doc_clases for select to authenticated
  using (empresa_id = (select app.mi_empresa()));
create or replace function app.doc_puedo_ver_archivo(p_nombre text) returns boolean language sql stable security definer set search_path = '' as $$
  select (split_part(p_nombre, '/', 1) = (select app.mi_empresa())::text and (select app.doc_veo()))
      or exists (select 1 from public.documentos d
                 where d.archivo_ruta = p_nombre and d.empresa_id = (select app.mi_empresa())
                   and (d.publico or app.doc_compartido_conmigo(d.empresa_id, d.compartido_con)));
$$;

-- doc_guardar: guarda también los grupos. Si es público, no se comparte con grupos (ya lo ven todos).
select pg_temp.parchar('public.doc_guardar(jsonb)'::regprocedure,
  '  v_anterior text;', '  v_anterior text;
  v_compartido text[];');
select pg_temp.parchar('public.doc_guardar(jsonb)'::regprocedure,
  '  select * into v_doc from public.documentos where id = v_id;',
  $x$  v_compartido := case when coalesce((p_datos->>'publico')::boolean, false) then '{}'
                       else app.doc_revisar_compartido(v_empresa, p_datos -> 'compartido_con') end;
  select * into v_doc from public.documentos where id = v_id;$x$);
select pg_temp.parchar('public.doc_guardar(jsonb)'::regprocedure,
  'aprobado_el, vence_el, publico, archivo_ruta, archivo_bytes, actualizado_por)',
  'aprobado_el, vence_el, publico, archivo_ruta, archivo_bytes, actualizado_por, compartido_con)');
select pg_temp.parchar('public.doc_guardar(jsonb)'::regprocedure,
  '            v_ruta, v_bytes, (select auth.uid()));',
  '            v_ruta, v_bytes, (select auth.uid()), v_compartido);');
select pg_temp.parchar('public.doc_guardar(jsonb)'::regprocedure,
  $x$publico = coalesce((p_datos->>'publico')::boolean, publico),$x$,
  $x$publico = coalesce((p_datos->>'publico')::boolean, publico),
      compartido_con = case when p_datos ? 'compartido_con' or coalesce((p_datos->>'publico')::boolean, false) then v_compartido else compartido_con end,$x$);
