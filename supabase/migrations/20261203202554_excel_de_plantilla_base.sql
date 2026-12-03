-- Excel de registro en las plantillas base de CRC (pedido del dueño, 03/12/2026). Al copiar un formato base, la empresa recibe también
-- su Excel de registro, para poder generar el registro en Excel y PDF sin subirlo a mano.
--  · plantillas_excel acepta filas de plantillas base (empresa_id vacío). Solo el dueño de la plataforma las sube o las quita.
--  · Al copiar un formato (copiar_plantilla), la copia recibe el Excel del origen si lo tiene.
--  · Al poner el Excel de una base, las copias que no tienen Excel propio lo reciben; si la empresa subió el suyo, se respeta.
--  · Una empresa puede leer un Excel compartido si una de sus plantillas lo usa (el archivo es el mismo, no se duplica).
--  · Datos: cada base toma el Excel con marcas más reciente que el dueño subió en las empresas de prueba (decisión del dueño).
-- No cambia tablas de empresas, sedes, vínculos, roles ni permisos.

create function pg_temp.parchar(p_funcion regprocedure, p_viejo text, p_nuevo text) returns void language plpgsql as $$
declare d text;
begin
  d := pg_get_functiondef(p_funcion);
  if position(p_viejo in d) = 0 then raise exception 'No se encontró el texto a cambiar en %: %', p_funcion, p_viejo; end if;
  execute replace(d, p_viejo, p_nuevo);
end $$;

alter table public.plantillas_excel alter column empresa_id drop not null;

-- Leer un Excel: el de mi empresa (por carpeta), uno que use alguna plantilla de mi empresa, o el dueño. Subir: igual que antes.
create or replace function app.puedo_excel(p_nombre text, p_editar boolean) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_nombre ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}-[0-9]+\.xlsx$' and (
    app.es_dueno_plataforma()
    or (split_part(p_nombre, '/', 1) = app.mi_empresa()::text
        and (not p_editar or app.tengo_permiso('plantillas.editar')))
    or (not p_editar and exists (select 1 from public.plantillas_excel x where x.ruta = p_nombre and x.empresa_id = app.mi_empresa())));
$$;

-- Pone el Excel de una base en sus copias que no tienen Excel propio.
create function app.excel_base_a_copias(p_base uuid) returns void
language sql security definer set search_path = '' as $$
  insert into public.plantillas_excel (plantilla_id, empresa_id, ruta, nombre_archivo, bytes, marcas, subido_por, subido_en)
  select c.id, c.empresa_id, b.ruta, b.nombre_archivo, b.bytes, b.marcas, b.subido_por, now()
  from public.plantillas c join public.plantillas_excel b on b.plantilla_id = p_base
  where c.base_id = p_base and c.empresa_id is not null
    and not exists (select 1 from public.plantillas_excel x where x.plantilla_id = c.id);
$$;
revoke all on function app.excel_base_a_copias(uuid) from public, anon, authenticated;

-- Registrar el Excel: en una plantilla base solo el dueño de la plataforma (carpeta 00000000-…); luego pasa a las copias sin Excel.
select pg_temp.parchar('public.registrar_excel(uuid,text,text,integer,jsonb)'::regprocedure,
  E'  if pl.id is null or pl.empresa_id is null or not app.puedo_en_empresa(pl.empresa_id, ''plantillas.editar'') then\n    raise exception ''No autorizado'' using errcode = ''42501'';\n  end if;\n  if p_ruta !~ (''^'' || pl.empresa_id::text',
  E'  if pl.id is null or (pl.empresa_id is null and not app.es_dueno_plataforma())\n     or (pl.empresa_id is not null and not app.puedo_en_empresa(pl.empresa_id, ''plantillas.editar'')) then\n    raise exception ''No autorizado'' using errcode = ''42501'';\n  end if;\n  if p_ruta !~ (''^'' || coalesce(pl.empresa_id::text, ''00000000-0000-0000-0000-000000000000'')');
select pg_temp.parchar('public.registrar_excel(uuid,text,text,integer,jsonb)'::regprocedure,
  E'    marcas = excluded.marcas, subido_por = excluded.subido_por, subido_en = now();\nend',
  E'    marcas = excluded.marcas, subido_por = excluded.subido_por, subido_en = now();\n  if pl.empresa_id is null then perform app.excel_base_a_copias(pl.id); end if;\nend');

-- Quitar el Excel: en una base, solo el dueño (las copias se quedan con el que ya recibieron).
select pg_temp.parchar('public.quitar_excel(uuid)'::regprocedure,
  E'  if pl.id is null or pl.empresa_id is null or not app.puedo_en_empresa(pl.empresa_id, ''plantillas.editar'') then',
  E'  if pl.id is null or (pl.empresa_id is null and not app.es_dueno_plataforma())\n     or (pl.empresa_id is not null and not app.puedo_en_empresa(pl.empresa_id, ''plantillas.editar'')) then');

-- Copiar un formato: la copia recibe el Excel del origen (base o de la empresa).
select pg_temp.parchar('public.copiar_plantilla(uuid,uuid)'::regprocedure,
  E'  return v_id;\nend',
  E'  insert into public.plantillas_excel (plantilla_id, empresa_id, ruta, nombre_archivo, bytes, marcas, subido_por, subido_en)\n  select v_id, p_empresa, x.ruta, x.nombre_archivo, x.bytes, x.marcas, x.subido_por, now()\n  from public.plantillas_excel x where x.plantilla_id = o.id;\n  return v_id;\nend');

-- Datos: cada base toma el Excel con marcas más reciente de sus copias (las subió el dueño en las empresas de prueba).
insert into public.plantillas_excel (plantilla_id, empresa_id, ruta, nombre_archivo, bytes, marcas, subido_por, subido_en)
select distinct on (b.id) b.id, null, x.ruta, x.nombre_archivo, x.bytes, x.marcas, x.subido_por, x.subido_en
from public.plantillas b
join public.plantillas c on c.base_id = b.id
join public.plantillas_excel x on x.plantilla_id = c.id
where b.empresa_id is null
order by b.id, x.subido_en desc
on conflict (plantilla_id) do nothing;

select app.excel_base_a_copias(b.id) from public.plantillas b where b.empresa_id is null;
