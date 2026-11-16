-- Rendimiento de las reglas de seguridad por fila (14/11/2026). NO cambia quién ve qué: solo cómo se calcula.
-- Antes, varias reglas llamaban a una función por CADA fila (app.puedo_sede(sede_id), app.puedo_ver_vinculo(id)…),
-- y cada llamada volvía a averiguar quién es la persona, su empresa, su rol y sus sedes. Con pocos cientos de filas
-- una consulta tardaba ~180 ms (0,3 ms sin reglas). Ahora esos datos se averiguan UNA vez por consulta:
--   · lo que no depende de la fila va envuelto en (select …), y Postgres lo calcula una sola vez;
--   · «¿puedo ver esta sede?» pasa a ser «¿la sede está en mi lista de sedes?» (la lista se arma una vez);
--   · las tablas hijas (firmas, historiales…) preguntan si existe su fila madre, que ya tiene su propia regla.
-- Las funciones app.puedo_* siguen existiendo y sin cambios: las usan las acciones de escritura.
-- ⚠️ Si se cambia una regla aquí, revisar la función app.puedo_* equivalente (y al revés): deben decir lo mismo.
-- Se comprobó con una «huella» de 43 personas ficticias (todas las combinaciones de empresa, rol, sedes y estado):
-- ven exactamente las mismas filas de todas las tablas antes y después.

-- ───────────────────────── Listas que se arman una vez por consulta ─────────────────────────

-- Sedes que puede ver quien consulta. Equivale a app.puedo_sede(sede) para cada sede.
create function app.mis_sedes_visibles() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select s.id from public.sedes s
  where (select app.es_dueno_plataforma())
     or (s.empresa_id = (select app.mi_empresa())
         and ((select (app.mi_vinculo_activo()).rol) = 'admin_empresa'
              or exists (select 1 from public.vinculos_sedes vs
                         where vs.vinculo_id = (select (app.mi_vinculo_activo()).id) and vs.sede_id = s.id)));
$$;

-- Cuentas (vínculos) que tienen al menos una sede que puedo ver.
create function app.mis_vinculos_por_sede() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select vs.vinculo_id from public.vinculos_sedes vs where vs.sede_id in (select app.mis_sedes_visibles());
$$;

-- Inspecciones donde soy firmante. Equivale a app.soy_firmante(inspeccion).
create function app.mis_inspecciones_como_firmante() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select f.inspeccion_id from public.firmas f where f.persona_id = (select auth.uid());
$$;

revoke all on function app.mis_sedes_visibles(), app.mis_vinculos_por_sede(), app.mis_inspecciones_como_firmante() from public, anon;
grant execute on function app.mis_sedes_visibles(), app.mis_vinculos_por_sede(), app.mis_inspecciones_como_firmante() to authenticated;

-- Para la lista de «soy firmante» (el índice que había solo cubría las firmas pendientes).
create index firmas_persona_todas_idx on public.firmas (persona_id);

-- ───────────────────────── Reglas, con el mismo significado que antes ─────────────────────────

-- Activos y ubicaciones: mi empresa y una sede que puedo ver.
alter policy "Ver activos de mi empresa" on public.activos using (
  (select app.es_dueno_plataforma())
  or (empresa_id = (select app.mi_empresa()) and sede_id in (select app.mis_sedes_visibles())));

alter policy "Ver ubicaciones de mi empresa" on public.ubicaciones using (
  (select app.es_dueno_plataforma())
  or (empresa_id = (select app.mi_empresa()) and sede_id in (select app.mis_sedes_visibles())));

-- Hallazgos: quien los gestiona en su sede, o el responsable que cierra los suyos.
alter policy "Ver hallazgos permitidos" on public.hallazgos using (
  (select app.es_dueno_plataforma())
  or (empresa_id = (select app.mi_empresa())
      and (((select app.tengo_permiso('hallazgos.gestionar')) and sede_id in (select app.mis_sedes_visibles()))
           or ((select app.tengo_permiso('hallazgos.cerrar_propios')) and responsable_id = (select auth.uid())))));

alter policy "Ver historial de hallazgos permitidos" on public.hallazgos_historial using (
  exists (select 1 from public.hallazgos h where h.id = hallazgos_historial.hallazgo_id));

-- Inspecciones: quien puede verlas en su sede, o quien firma esa inspección.
alter policy "Ver inspecciones permitidas" on public.inspecciones using (
  (select app.es_dueno_plataforma())
  or (empresa_id = (select app.mi_empresa())
      and (((select app.tengo_permiso('inspecciones.ver')) and sede_id in (select app.mis_sedes_visibles()))
           or id in (select app.mis_inspecciones_como_firmante()))));

-- Firmas, fotos y ediciones: se ven si se ve su inspección (la regla de inspecciones decide).
alter policy "Ver firmas permitidas" on public.firmas using (
  exists (select 1 from public.inspecciones i where i.id = firmas.inspeccion_id));

alter policy "Ver fotos permitidas" on public.archivos using (
  exists (select 1 from public.inspecciones i where i.id = archivos.inspeccion_id));

alter policy "Ver ediciones permitidas" on public.inspecciones_ediciones using (
  (select app.es_dueno_plataforma())
  or ((select app.tengo_permiso('inspecciones.ver'))
      and exists (select 1 from public.inspecciones i where i.id = inspecciones_ediciones.inspeccion_id)));

-- PASST: el programa (sus nodos, metas, semanas e historial ya preguntan por su programa).
alter policy "Ver PASST de mi empresa" on public.passt_programas using (
  (select app.es_dueno_plataforma())
  or (empresa_id = (select app.mi_empresa())
      and (select app.tengo_permiso('passt.ver'))
      and (sede_id is null or (select app.soy_general()) or sede_id in (select app.mis_sedes_visibles()))));

-- Cuentas (vínculos): la propia; el dueño, todas; quien ve a la gente de su empresa: el administrador general todas,
-- los demás las que comparten alguna de sus sedes (nunca las de administradores generales).
alter policy "Ver vínculos permitidos" on public.vinculos using (
  persona_id = (select auth.uid())
  or (select app.es_dueno_plataforma())
  or (empresa_id = (select app.mi_empresa())
      and (select app.tengo_permiso('personas.ver_empresa'))
      and ((select app.soy_general())
           or (rol <> 'admin_empresa' and id in (select app.mis_vinculos_por_sede())))));

alter policy "Ver historial permitido" on public.vinculos_historial using (
  exists (select 1 from public.vinculos v where v.id = vinculos_historial.vinculo_id));

-- Personas: uno mismo, el dueño, o quien puede ver alguna de sus cuentas.
alter policy "Ver personas permitidas" on public.personas using (
  id = (select auth.uid())
  or (select app.es_dueno_plataforma())
  or exists (select 1 from public.vinculos v where v.persona_id = personas.id));

alter policy "Ver sedes de cuentas permitidas" on public.vinculos_sedes using (
  (select app.es_dueno_plataforma())
  or vinculo_id = (select (app.mi_vinculo_activo()).id)
  or (empresa_id = (select app.mi_empresa())
      and (select app.tengo_permiso('personas.ver_empresa'))
      and ((select app.soy_general()) or sede_id in (select app.mis_sedes_visibles()))));

-- Solicitudes de cambio: quien la pidió, el dueño, o quien las resuelve en su sede.
alter policy "Solicitudes: ver" on public.solicitudes_cambio using (
  solicitado_por = (select auth.uid())
  or (select app.es_dueno_plataforma())
  or (empresa_id = (select app.mi_empresa())
      and (select app.tengo_permiso('solicitudes.resolver'))
      and ((select app.soy_general()) or sede_id in (select app.mis_sedes_visibles()))));

-- Gestión de condiciones (las tres tablas): tener rol en condiciones y poder ver la sede.
alter policy "Condiciones: ver" on public.condiciones using (
  (select app.rol_condiciones()) is not null and sede_id in (select app.mis_sedes_visibles()));
alter policy "Columnas de condiciones: ver" on public.condiciones_columnas using (
  (select app.rol_condiciones()) is not null and sede_id in (select app.mis_sedes_visibles()));
alter policy "Tarjetas de condiciones: ver" on public.condiciones_tarjetas using (
  (select app.rol_condiciones()) is not null and sede_id in (select app.mis_sedes_visibles()));

-- Otras reglas que repetían cálculos por fila.
alter policy "Ver contraseñas dadas en mi empresa" on public.contrasenas_dadas using (
  (select app.es_dueno_plataforma())
  or ((select app.tengo_permiso('cuentas.contrasena'))
      and empresa_id = (select app.mi_empresa())
      and ((select app.soy_general())
           or exists (select 1 from public.vinculos v where v.id = contrasenas_dadas.vinculo_id))));

alter policy "Ver las cargas de mi empresa" on public.cargas_personal using (
  (select app.es_dueno_plataforma())
  or ((select app.tengo_permiso('cuentas.crear'))
      and empresa_id = (select app.mi_empresa())
      and ((select app.soy_general()) or hecha_por = (select auth.uid()))));

alter policy "Equipo SST config: dueño o de la empresa" on public.equipo_sst_config using (
  (select app.es_dueno_plataforma()) or empresa_id = (select app.mi_empresa()));

alter policy "Politica de contraseñas: solo el dueño" on public.contrasenas_politica using (
  (select app.es_dueno_plataforma()));

alter policy "EPP catálogo: ver" on public.epp_catalogo using (
  empresa_id = (select app.mi_empresa()) and (select app.rol_epp()) is not null);
alter policy "EPP formato: ver" on public.epp_config using (
  empresa_id = (select app.mi_empresa()) and (select app.rol_epp()) is not null);
