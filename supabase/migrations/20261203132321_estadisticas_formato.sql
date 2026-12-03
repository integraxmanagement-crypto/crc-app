-- Estadísticas: datos del formato del registro (pedido del dueño, 03/12/2026). Como todo registro, cada hoja del PDF lleva código,
-- versión y fecha de aprobación: la «1era parte» (registro mensual) y la «2da parte» (análisis trimestral). Los llena el administrador
-- general en el engranaje; si faltan, la app avisa al descargar el PDF. Solo cambia la tabla est_config (columnas nuevas).

alter table public.est_config
  add column mensual_codigo text not null default '' check (length(mensual_codigo) <= 40),
  add column mensual_version text not null default '' check (length(mensual_version) <= 20),
  add column mensual_aprobado date,
  add column trimestral_codigo text not null default '' check (length(trimestral_codigo) <= 40),
  add column trimestral_version text not null default '' check (length(trimestral_version) <= 20),
  add column trimestral_aprobado date;

-- p_datos: { mensual_codigo, mensual_version, mensual_aprobado, trimestral_codigo, trimestral_version, trimestral_aprobado }
create function public.est_guardar_formato(p_datos jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare e uuid := app.mi_empresa(); f1 date; f2 date;
begin
  if e is null or not app.soy_general() or not app.est_veo() then
    raise exception 'Solo el administrador general configura las estadísticas' using errcode = '42501'; end if;
  begin
    f1 := nullif(p_datos ->> 'mensual_aprobado', '')::date;
    f2 := nullif(p_datos ->> 'trimestral_aprobado', '')::date;
  exception when others then raise exception 'La fecha de aprobación no es válida' using errcode = '22023';
  end;
  if length(trim(coalesce(p_datos ->> 'mensual_codigo', ''))) > 40 or length(trim(coalesce(p_datos ->> 'trimestral_codigo', ''))) > 40
     or length(trim(coalesce(p_datos ->> 'mensual_version', ''))) > 20 or length(trim(coalesce(p_datos ->> 'trimestral_version', ''))) > 20 then
    raise exception 'El código admite hasta 40 caracteres y la versión hasta 20' using errcode = '22023';
  end if;
  insert into public.est_config as c (empresa_id, mensual_codigo, mensual_version, mensual_aprobado, trimestral_codigo, trimestral_version, trimestral_aprobado, actualizado_por)
  values (e, trim(coalesce(p_datos ->> 'mensual_codigo', '')), trim(coalesce(p_datos ->> 'mensual_version', '')), f1,
          trim(coalesce(p_datos ->> 'trimestral_codigo', '')), trim(coalesce(p_datos ->> 'trimestral_version', '')), f2, (select auth.uid()))
  on conflict (empresa_id) do update set
    mensual_codigo = excluded.mensual_codigo, mensual_version = excluded.mensual_version, mensual_aprobado = excluded.mensual_aprobado,
    trimestral_codigo = excluded.trimestral_codigo, trimestral_version = excluded.trimestral_version, trimestral_aprobado = excluded.trimestral_aprobado,
    actualizado_por = excluded.actualizado_por, actualizado_en = now();
end $$;
revoke all on function public.est_guardar_formato(jsonb) from public, anon;
grant execute on function public.est_guardar_formato(jsonb) to authenticated;
