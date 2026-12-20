-- El enlace de votación se crea al llegar al paso 6 (se puede compartir antes), y mientras la votación no esté abierta
-- la página del enlace dice cuándo se abrirá (día, hora de inicio y de cierre).
create function pg_temp.parchar(p_funcion regprocedure, p_viejo text, p_nuevo text) returns void language plpgsql as $$
declare d text;
begin
  d := pg_get_functiondef(p_funcion);
  if position(p_viejo in d) = 0 then raise exception 'No se encontró el texto a cambiar en %: %', p_funcion, p_viejo; end if;
  execute replace(d, p_viejo, p_nuevo);
end $$;

select pg_temp.parchar('public.csst_avanzar(uuid,int)'::regprocedure,
  $x$  update public.csst_procesos set paso = p_paso, hechos = hechos || jsonb_build_object(r.paso::text, hoy), actualizado_en = now() where id = p_id;$x$,
  $x$  update public.csst_procesos set paso = p_paso, hechos = hechos || jsonb_build_object(r.paso::text, hoy), actualizado_en = now(),
    enlace_token = case when p_paso = 6 and r.modalidad = 'en_linea' and r.voto_enlace then coalesce(r.enlace_token, encode(extensions.gen_random_bytes(32), 'hex')) else r.enlace_token end
  where id = p_id;$x$);

select pg_temp.parchar('public.csst_votacion(uuid,text)'::regprocedure,
  $x$v_token := case when r.voto_enlace then encode(extensions.gen_random_bytes(32), 'hex') end;$x$,
  $x$v_token := case when r.voto_enlace then coalesce(r.enlace_token, encode(extensions.gen_random_bytes(32), 'hex')) end;$x$);

select pg_temp.parchar('public.csst_enlace(text,text,uuid[],boolean)'::regprocedure,
  $x$  if r.id is null or r.votacion <> 'abierta' or not r.voto_enlace then return jsonb_build_object('estado', 'cerrado'); end if;$x$,
  $x$  if r.id is not null and r.voto_enlace and r.votacion = 'cerrada' then
    return jsonb_build_object('estado', 'no_abierta',
      'empresa', (select coalesce(nullif(btrim(e.nombre_comercial), ''), e.razon_social) from public.empresas e where e.id = r.empresa_id and e.estado = 'activa'),
      'organo', r.organo, 'fecha', r.cronograma->>'eleccion', 'hora_inicio', r.cronograma->>'hora_inicio', 'hora_fin', r.cronograma->>'hora_fin');
  end if;
  if r.id is null or r.votacion <> 'abierta' or not r.voto_enlace then return jsonb_build_object('estado', 'cerrado'); end if;$x$);
