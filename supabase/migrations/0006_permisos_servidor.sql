-- Permisos para la clave de servidor (service_role). Algunos proyectos de Supabase ya no dan acceso
-- automático a las tablas nuevas. Solo service_role: anon y authenticated siguen sin acceso (RLS sin políticas).
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
