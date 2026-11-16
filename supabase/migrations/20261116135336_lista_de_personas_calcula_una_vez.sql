-- Lista de personas de mi empresa (16/11/2026): mismo resultado, calculado una vez por consulta.
-- En la prueba de carga con 100 personas a la vez fue lo único lento (el 5 % más lento tardó 3,2 s): por cada fila volvía a
-- averiguar la empresa, los permisos y las sedes de quien consulta. Ahora lo averigua una sola vez, igual que las reglas
-- de la migración «reglas_que_calculan_una_vez» (usa la misma lista app.mis_vinculos_por_sede()).
-- Se comprobó con la huella de 38 personas ficticias: reciben exactamente la misma lista antes y después.
create or replace function public.personas_de_mi_empresa()
returns table (persona_id uuid, apellidos_nombres text, puesto text, area text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.apellidos_nombres, v.puesto, v.area
  from public.vinculos v
  join public.personas p on p.id = v.persona_id
  where v.empresa_id = (select app.mi_empresa())
    and v.estado = 'activo'
    and (select app.tengo_permiso('personas.ver_nombres'))
    and (v.rol = 'admin_empresa' or (select app.soy_general())
         or v.id in (select app.mis_vinculos_por_sede()))
  order by p.apellidos_nombres;
$$;
