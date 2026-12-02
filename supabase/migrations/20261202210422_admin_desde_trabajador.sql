-- Administrador a partir de un trabajador que ya existe (pedido del dueño, 02/12/2026).
-- Al crear un administrador, el dueño de la plataforma puede elegir a un trabajador ACTIVO de esa misma empresa
-- (subido por Excel o creado a mano) en vez de crear otra persona. La persona pasa a administrador general o de sede
-- y conserva su cuenta, su contraseña y su historial. No cambia la estructura de ninguna tabla: solo el rol y las sedes
-- de su vínculo (el cambio queda en vinculos_historial por el disparador de siempre).

-- Trabajadores activos de la empresa que todavía no son administradores. Solo el dueño de la plataforma.
create function public.trabajadores_para_administrador(p_empresa uuid)
returns table (vinculo_id uuid, apellidos_nombres text, tipo_documento text, numero_documento text, rol text, puesto text, sedes uuid[])
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.es_dueno_plataforma() then raise exception 'No autorizado' using errcode = '42501'; end if;
  return query
    select v.id, p.apellidos_nombres, p.tipo_documento, p.numero_documento, v.rol,
           coalesce(pu.nombre, v.puesto),
           coalesce(array(select vs.sede_id from public.vinculos_sedes vs where vs.vinculo_id = v.id), '{}')
    from public.vinculos v
    join public.personas p on p.id = v.persona_id
    left join public.puestos pu on pu.id = v.puesto_id
    where v.empresa_id = p_empresa and v.estado = 'activo' and v.rol not in ('admin_empresa', 'admin_sede')
    order by p.apellidos_nombres;
end $$;

-- Pasa a ese trabajador a administrador general (todas las sedes) o de sede (las sedes elegidas). Solo el dueño de la plataforma.
create function public.hacer_administrador(p_vinculo uuid, p_rol text, p_sedes uuid[] default '{}')
returns void language plpgsql security definer set search_path = '' as $$
declare v public.vinculos;
begin
  if not app.es_dueno_plataforma() then raise exception 'No autorizado' using errcode = '42501'; end if;
  if p_rol is null or p_rol not in ('admin_empresa', 'admin_sede') then
    raise exception 'Elige administrador general o de sede' using errcode = '22023';
  end if;
  select * into v from public.vinculos where id = p_vinculo for update;
  if v.id is null or v.estado <> 'activo' then
    raise exception 'Esa persona no tiene una cuenta activa en la empresa' using errcode = '22023';
  end if;
  if v.rol in ('admin_empresa', 'admin_sede') then
    raise exception 'Esa persona ya es administrador de la empresa' using errcode = '22023';
  end if;
  if p_rol = 'admin_sede' then
    if coalesce(cardinality(p_sedes), 0) = 0 then
      raise exception 'Elige al menos una sede que administrará' using errcode = '22023';
    end if;
    if exists (select 1 from unnest(p_sedes) s
               where not exists (select 1 from public.sedes where id = s and empresa_id = v.empresa_id and activa)) then
      raise exception 'Una de las sedes no es de la empresa o no está activa' using errcode = '22023';
    end if;
  end if;

  update public.vinculos set rol = p_rol where id = v.id;
  delete from public.vinculos_sedes where vinculo_id = v.id;
  if p_rol = 'admin_sede' then
    insert into public.vinculos_sedes (vinculo_id, sede_id, empresa_id)
    select v.id, s, v.empresa_id from (select distinct unnest(p_sedes) s) x;
  end if;
end $$;

revoke all on function public.trabajadores_para_administrador(uuid), public.hacer_administrador(uuid, text, uuid[]) from public, anon;
grant execute on function public.trabajadores_para_administrador(uuid), public.hacer_administrador(uuid, text, uuid[]) to authenticated;
