-- Personeros: también se pueden desactivar en un proceso presencial (cronograma.con_personeros = false).
create function pg_temp.parchar(p_funcion regprocedure, p_viejo text, p_nuevo text) returns void language plpgsql as $$
declare d text;
begin
  d := pg_get_functiondef(p_funcion);
  if position(p_viejo in d) = 0 then raise exception 'No se encontró el texto a cambiar en %: %', p_funcion, p_viejo; end if;
  execute replace(d, p_viejo, p_nuevo);
end $$;
select pg_temp.parchar('public.csst_personero(uuid,uuid,uuid,boolean)'::regprocedure,
  $x$if r.modalidad <> 'presencial' and not p_quitar then raise exception 'Los personeros solo se designan en la votación presencial' using errcode = '22023'; end if;$x$,
  $x$if (r.modalidad <> 'presencial' or r.cronograma->>'con_personeros' = 'false') and not p_quitar then raise exception 'En este proceso no hay designación de personeros (solo en votación presencial y si se marcó que habrá personeros)' using errcode = '22023'; end if;$x$);
