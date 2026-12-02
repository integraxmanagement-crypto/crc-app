-- PostgREST tomaba empresas_ciiu como tabla puente entre empresas y catalogo_ciiu y dejaba de poder leer
-- «empresas?select=*,catalogo_ciiu(...)» ("more than one relationship"). Con llave propia deja de ser puente.
alter table public.empresas_ciiu drop constraint empresas_ciiu_pkey;
alter table public.empresas_ciiu add column id uuid not null default gen_random_uuid() primary key;
alter table public.empresas_ciiu add constraint empresas_ciiu_unico unique (empresa_id, ciiu_codigo);
