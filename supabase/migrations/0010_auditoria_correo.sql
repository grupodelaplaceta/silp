-- Auditoría > Correo electrónico: resumen diario de envíos por plataforma. Solo cifras: nunca direcciones ni contenido.
create table sil_correo_plataformas (
  slug text primary key,
  nombre text not null,
  buzon text not null,
  tope int not null default 1000 check (tope between 1 and 1000),
  revision text not null default 'pendiente' check (revision in ('pendiente','en_revision','adherida','rechazada')),
  token_hash text unique,          -- solo el hash; el token se muestra una vez
  desde date                       -- primer día del que se espera registro
);
insert into sil_correo_plataformas (slug, nombre, buzon, revision) values
  ('web','Web del Grupo','web@laplaceta.org','pendiente'),
  ('placetaid','PlacetaID','id@laplaceta.org','pendiente'),
  ('banco','Banco de La Placeta','banco@laplaceta.org','pendiente'),
  ('one','Placeta One','one@laplaceta.org','pendiente'),
  ('silp','SILP','silp@laplaceta.org','pendiente'),
  ('joven','Placeta Joven','joven@laplaceta.org','pendiente'),
  ('junior','Placeta Junior','junior@laplaceta.org','pendiente'),
  ('edu','PlacetaEDU','edu@laplaceta.org','en_revision'),
  ('voley','Voley Club','voley@laplaceta.org','pendiente');

create table sil_correo_registros (
  plataforma text not null references sil_correo_plataformas(slug),
  dia date not null,
  p0 int not null default 0, p1 int not null default 0, p2 int not null default 0, p3 int not null default 0,
  codigos_alta int not null default 0,
  pico_24h int not null default 0,
  tope_aplicado int,
  en_cola int not null default 0,
  fallidos int not null default 0,
  bloqueos int not null default 0,
  fuera_de_tramo int not null default 0,
  estado text not null check (estado in ('correcto','aviso','incidencia')),
  motivos text[] not null default '{}',
  recibido_en timestamptz,         -- nulo: día sin registro, anotado por auditoría
  firmado_por text references sil_personas(dip),
  firmado_en timestamptz,
  nota text not null default '',
  primary key (plataforma, dia)
);

create table sil_auditores (
  dip text primary key references sil_personas(dip) on delete cascade,
  nombrado_por text not null references sil_personas(dip),
  nombrado_en timestamptz not null default now()
);

alter table sil_correo_plataformas enable row level security;
alter table sil_correo_registros enable row level security;
alter table sil_auditores enable row level security;
grant all on sil_correo_plataformas, sil_correo_registros, sil_auditores to service_role;
