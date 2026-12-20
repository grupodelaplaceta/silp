-- Inicio de sesión con Supabase Auth: cada persona de la junta se enlaza por su correo.
alter table sil_personas add column email text;
create unique index sil_personas_email_unica on sil_personas (lower(email));
