-- «Ver como» (20/12/2026): las funciones del servidor que crean cuentas y dan contraseñas preguntan primero a la base de datos, como la persona
-- que llama, si puede. Desde una sesión «ver como» la respuesta es siempre no (además de quienLlama, que rechaza la sesión en cada función).
create or replace function public.puedo_crear_cuenta(p_empresa uuid, p_rol text, p_sedes uuid[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select not app.sesion_solo_lectura()
    and app.puedo_gestionar(p_empresa, p_rol, 'cuentas.crear')
    and (app.es_dueno_plataforma() or app.soy_general() or (p_sedes is not null and cardinality(p_sedes) > 0
         and not exists (select 1 from unnest(p_sedes) s where not app.puedo_sede(s))));
$$;
create or replace function public.puedo_dar_contrasena(p_persona uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select v.id from public.vinculos v
  where v.persona_id = p_persona and v.estado = 'activo' and p_persona <> (select auth.uid())
    and not app.sesion_solo_lectura()
    and app.puedo_gestionar_vinculo(v.id, 'cuentas.contrasena');
$$;
