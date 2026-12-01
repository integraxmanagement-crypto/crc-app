-- Capacitaciones: quién califica el examen del administrador general (decisión del dueño, 01/12/2026).
-- Antes, el examen con respuestas libres de un administrador general solo lo podía calificar otro administrador general;
-- si la empresa tenía uno solo, quedaba «en revisión» para siempre. Ahora también lo califican los administradores de sede
-- y los gestores de la empresa. Solo ven sus exámenes mientras están en revisión (para calificarlos), y nunca el propio.
-- No cambia tablas.

-- Cuentas activas de administrador general de mi empresa.
create function app.cap_admins_generales() returns setof uuid language sql stable security definer set search_path = '' as $$
  select v.id from public.vinculos v
  where v.empresa_id = (select app.mi_empresa()) and v.estado = 'activo' and v.rol = 'admin_empresa';
$$;
revoke all on function app.cap_admins_generales() from public, anon;
grant execute on function app.cap_admins_generales() to authenticated;

alter policy "Capacitaciones: mis intentos o los que gestiono" on public.cap_intentos using (
  persona_id = (select auth.uid())
  or ((select app.rol_capacitaciones()) = 'gestiona' and empresa_id = (select app.mi_empresa())
      and tema_id in (select app.cap_temas_visibles())
      and (vinculo_id in (select app.cap_vinculos_visibles())
           or (estado = 'en_revision' and vinculo_id in (select app.cap_admins_generales())))));

create or replace function public.cap_calificar(p_intento uuid, p_puntajes jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare i public.cap_intentos; d jsonb; nuevo jsonb := '[]'; val numeric; c record;
begin
  select * into i from public.cap_intentos where id = p_intento;
  if i.id is null or app.rol_capacitaciones() is distinct from 'gestiona' or i.empresa_id is distinct from app.mi_empresa()
     or not (i.vinculo_id in (select app.cap_vinculos_visibles()) or i.vinculo_id in (select app.cap_admins_generales()))
     or i.tema_id not in (select app.cap_temas_visibles()) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  if i.persona_id = (select auth.uid()) then raise exception 'No puedes calificar tu propio examen.' using errcode = '42501'; end if;
  if i.estado <> 'en_revision' then raise exception 'Este examen ya tiene nota.' using errcode = '22023'; end if;
  for d in select * from jsonb_array_elements(i.detalle) loop
    if (d ->> 'pendiente')::boolean then
      val := nullif(p_puntajes ->> (d ->> 'id'), '')::numeric;
      if val is null or val < 0 or val > (d ->> 'puntaje')::numeric then
        raise exception 'Pon un puntaje de 0 a % en cada respuesta libre.', (d ->> 'puntaje') using errcode = '22023';
      end if;
      d := d || jsonb_build_object('obtenido', val, 'pendiente', false, 'correcta', val >= (d ->> 'puntaje')::numeric, 'parcial', val > 0 and val < (d ->> 'puntaje')::numeric);
    end if;
    nuevo := nuevo || jsonb_build_array(d);
  end loop;
  select * into c from app.cap_cerrar_nota(nuevo, i.puntaje_maximo, i.nota_minima);
  update public.cap_intentos set detalle = nuevo, puntaje_obtenido = c.obtenido, nota = c.nota, estado = c.estado,
    revisado_por = (select auth.uid()), revisado_en = now()
  where id = p_intento;
  return jsonb_build_object('estado', c.estado, 'nota', c.nota);
end $$;
