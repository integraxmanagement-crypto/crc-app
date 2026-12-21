-- «Ver como» (20/12/2026): la app pregunta si la sesión actual es de solo lectura para mostrar el aviso y quitar lo que no se puede hacer.
create function public.ver_como_activo() returns boolean language sql stable security definer set search_path = '' as $$
  select app.sesion_solo_lectura();
$$;
revoke all on function public.ver_como_activo() from public, anon;
grant execute on function public.ver_como_activo() to authenticated;
