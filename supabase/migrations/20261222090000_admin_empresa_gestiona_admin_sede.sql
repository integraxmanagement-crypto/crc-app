-- El administrador de empresa también puede dar contraseña nueva y gestionar a los administradores de sede de su empresa (pedido del dueño, 21/12/2026).
insert into public.roles_asignables (rol, rol_asignable) values ('admin_empresa', 'admin_sede') on conflict do nothing;
