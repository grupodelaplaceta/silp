-- SILP · instalación completa (migraciones 0001 a 0005 + presidencia). Pégalo entero en Supabase → SQL Editor → Run.

-- ===== supabase/migrations/0001_sil.sql =====
-- SILP · panel de gestión no bancario de Grupo de La Placeta (Plan 2027)
-- Todo el acceso pasa por el servidor con service role; RLS activado sin políticas = denegado al resto.

create table sil_departamentos (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  nombre text not null,
  orden int not null default 0
);
insert into sil_departamentos (slug, nombre, orden) values
  ('presidencia','Presidencia',0),('junta','Junta en general',1),
  ('juventud','Juventud',2),('infancia','Infancia',3),('educacion','Educación',4);

create table sil_personas (
  dip text primary key,
  nombre text not null,
  es_presidencia boolean not null default false,
  activa boolean not null default true,
  creada_en timestamptz not null default now()
);

-- Rol por departamento: lo que permite asignar a cada persona "lo que le corresponde".
create table sil_membresias (
  dip text not null references sil_personas(dip) on delete cascade,
  departamento_id uuid not null references sil_departamentos(id),
  rol text not null check (rol in ('colaborador','responsable')),
  primary key (dip, departamento_id)
);

create table sil_tareas (
  id uuid primary key default gen_random_uuid(),
  departamento_id uuid not null references sil_departamentos(id),
  titulo text not null check (char_length(titulo) between 3 and 140),
  descripcion text not null default '',
  tipo text not null check (tipo in ('pequena','grande')),
  origen text not null check (origen in ('fija','autoasignada')),
  asignado_dip text references sil_personas(dip),
  pz_fijo int check (pz_fijo between 0 and 100000),       -- solo tareas pequeñas con importe fijado
  pz_propuesto int check (pz_propuesto between 0 and 100000), -- tareas pequeñas autoasignadas
  columna text not null default 'por_hacer' check (columna in ('por_hacer','en_curso','hecha')),
  archivada boolean not null default false,
  creada_por text not null references sil_personas(dip),
  creada_en timestamptz not null default now()
);
create index on sil_tareas (asignado_dip) where not archivada;
create index on sil_tareas (departamento_id) where not archivada;

-- Las tareas grandes no se cierran: se dividen en fases documentadas, cada una con su importe.
create table sil_fases (
  id uuid primary key default gen_random_uuid(),
  tarea_id uuid not null references sil_tareas(id) on delete cascade,
  orden int not null default 0,
  titulo text not null check (char_length(titulo) between 3 and 140),
  documentacion text not null default '',
  pz_propuesto int not null check (pz_propuesto between 0 and 100000),
  columna text not null default 'por_hacer' check (columna in ('por_hacer','en_curso','hecha'))
);

-- Cada cosa que se cobra pasa por aquí: una tarea pequeña o una fase.
create table sil_solicitudes (
  id uuid primary key default gen_random_uuid(),
  tarea_id uuid not null references sil_tareas(id),
  fase_id uuid references sil_fases(id),
  dip text not null references sil_personas(dip),
  pz_propuesto int not null check (pz_propuesto between 0 and 100000),
  pz_decidido int check (pz_decidido between 0 and 100000),
  evidencia text not null default '',
  estado text not null default 'pendiente'
    check (estado in ('pendiente','en_plazo','en_disputa','aprobada','rechazada','remitida')),
  motivo_decision text,
  motivo_disputa text,
  decidida_por text references sil_personas(dip),
  decidida_en timestamptz,
  disputa_hasta timestamptz,
  periodo text,                 -- AAAA-MM de la nómina en la que cuenta (se fija al quedar firme)
  placetaone_ref text,          -- referencia_externa enviada a Placeta One
  remitida_en timestamptz,
  creada_en timestamptz not null default now()
);
create unique index sil_solicitud_abierta_unica on sil_solicitudes (coalesce(fase_id, tarea_id))
  where estado in ('pendiente','en_plazo','en_disputa');
create index on sil_solicitudes (estado);
create index on sil_solicitudes (dip, periodo);

-- Registro de auditoría: quién hizo qué y cuándo.
create table sil_auditoria (
  id bigint generated always as identity primary key,
  en timestamptz not null default now(),
  actor_dip text not null,
  accion text not null,
  objeto text not null,
  objeto_id text not null,
  detalle jsonb not null default '{}'
);

alter table sil_departamentos enable row level security;
alter table sil_personas enable row level security;
alter table sil_membresias enable row level security;
alter table sil_tareas enable row level security;
alter table sil_fases enable row level security;
alter table sil_solicitudes enable row level security;
alter table sil_auditoria enable row level security;

-- ===== supabase/migrations/0002_detalle.sql =====
-- Vista de detalle de tarea: subtareas atribuidas y documentos adjuntos.
create table sil_subtareas (
  id uuid primary key default gen_random_uuid(),
  tarea_id uuid not null references sil_tareas(id) on delete cascade,
  titulo text not null check (char_length(titulo) between 2 and 140),
  asignado_dip text references sil_personas(dip),
  hecha boolean not null default false,
  creada_por text not null references sil_personas(dip),
  creada_en timestamptz not null default now()
);
create table sil_adjuntos (
  id uuid primary key default gen_random_uuid(),
  tarea_id uuid not null references sil_tareas(id) on delete cascade,
  titulo text not null check (char_length(titulo) between 2 and 140),
  url text not null check (url ~* '^https://'),
  añadido_por text not null references sil_personas(dip),
  creado_en timestamptz not null default now()
);
create index on sil_subtareas (tarea_id);
create index on sil_adjuntos (tarea_id);
alter table sil_subtareas enable row level security;
alter table sil_adjuntos enable row level security;

-- ===== supabase/migrations/0003_fechas_historial.sql =====
-- Fechas límite, fecha de asignación e historial de cambios de cada tarea.
alter table sil_tareas add column fecha_limite date;
alter table sil_tareas add column asignada_en timestamptz;
update sil_tareas set asignada_en = creada_en where asignado_dip is not null;

create table sil_historial (
  id bigint generated always as identity primary key,
  tarea_id uuid not null references sil_tareas(id) on delete cascade,
  en timestamptz not null default now(),
  actor_dip text not null references sil_personas(dip),
  accion text not null,
  detalle text not null default ''
);
create index on sil_historial (tarea_id, en desc);
alter table sil_historial enable row level security;

-- ===== supabase/migrations/0004_tipos_agentes.sql =====
-- Tipos de tarea con complemento fijo (los define presidencia) y accesos de agentes de IA.
create table sil_tipos (
  id uuid primary key default gen_random_uuid(),
  nombre text not null check (char_length(nombre) between 3 and 80),
  descripcion text not null default '',
  pz int not null check (pz between 0 and 100000),
  departamento_id uuid references sil_departamentos(id),   -- null = disponible en todos
  activo boolean not null default true,
  creado_por text not null references sil_personas(dip),
  creado_en timestamptz not null default now()
);
alter table sil_tareas add column tipo_id uuid references sil_tipos(id);

-- Un agente actúa con la identidad y los permisos de la persona que lo conectó, nunca con más.
create table sil_agentes (
  id uuid primary key default gen_random_uuid(),
  dip text not null references sil_personas(dip) on delete cascade,
  nombre text not null check (char_length(nombre) between 2 and 60),
  token_hash text not null unique,        -- sha-256; el token solo se muestra al crearlo
  alcance text not null check (alcance in ('lectura','escritura')),
  creado_en timestamptz not null default now(),
  caduca_en timestamptz not null default (now() + interval '90 days'),
  ultimo_uso timestamptz,
  revocado_en timestamptz
);
create index on sil_agentes (dip);
alter table sil_tipos enable row level security;
alter table sil_agentes enable row level security;

-- ===== supabase/migrations/0005_auth_email.sql =====
-- Inicio de sesión con Supabase Auth: cada persona de la junta se enlaza por su correo.
alter table sil_personas add column email text;
create unique index sil_personas_email_unica on sil_personas (lower(email));

-- ===== supabase/migrations/0006_permisos_servidor.sql =====
-- Permisos para la clave de servidor (service_role). Algunos proyectos de Supabase ya no dan acceso
-- automático a las tablas nuevas. Solo service_role: anon y authenticated siguen sin acceso (RLS sin políticas).
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;

-- ===== supabase/migrations/0007_cierres.sql =====
-- Cierres de nómina: un complemento aprobado entra en la nómina del mes si aún no se ha cerrado; si no, en la siguiente.
create table sil_cierres (
  periodo text primary key check (periodo ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  cerrado_por text not null references sil_personas(dip),
  cerrado_en timestamptz not null default now(),
  remitidas int not null default 0
);
alter table sil_cierres enable row level security;
grant all on sil_cierres to service_role;

-- ===== Primera persona de presidencia =====
insert into sil_personas (dip, nombre, email, es_presidencia)
values ('23749931M', 'Mikel Alegre Marcos', 'malegre@laplaceta.org', true);
insert into sil_membresias (dip, departamento_id, rol)
select '23749931M', id, 'responsable' from sil_departamentos;

-- ===== supabase/migrations/0008_limite_y_agentes.sql =====
-- Límite mensual de complementos por persona, descuento por trabajo hecho vía agente de IA y baja de contrato.
create table sil_config (
  id int primary key default 1 check (id = 1),
  limite_mensual_pz int check (limite_mensual_pz is null or limite_mensual_pz between 1 and 1000000), -- null = sin límite
  modo_limite text not null default 'diferir' check (modo_limite in ('diferir','bloquear','no_remunerar')),
  descuento_agente_pct int not null default 75 check (descuento_agente_pct between 0 and 100),
  actualizado_por text references sil_personas(dip),
  actualizado_en timestamptz not null default now()
);
insert into sil_config (id) values (1) on conflict do nothing;
alter table sil_config enable row level security;
grant all on sil_config to service_role;

alter table sil_personas add column baja_en timestamptz;                        -- contrato cerrado
alter table sil_tareas add column via_agente boolean not null default false;    -- abierta o trabajada mediante un agente de IA
alter table sil_solicitudes add column via_agente boolean not null default false;
alter table sil_solicitudes add column descuento_pct int not null default 0 check (descuento_pct between 0 and 100);
alter table sil_solicitudes add column pz_pagado int not null default 0 check (pz_pagado >= 0);

alter table sil_solicitudes drop constraint sil_solicitudes_estado_check;
alter table sil_solicitudes add constraint sil_solicitudes_estado_check
  check (estado in ('pendiente','en_plazo','en_disputa','aprobada','rechazada','remitida','sin_retribuir'));

-- Cada envío a Placeta One (un complemento puede enviarse en varias nóminas si el límite lo reparte).
create table sil_pagos (
  id uuid primary key default gen_random_uuid(),
  solicitud_id uuid not null references sil_solicitudes(id),
  dip text not null references sil_personas(dip),
  periodo text not null check (periodo ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  pz int not null check (pz > 0),
  ref text not null unique,
  creado_en timestamptz not null default now()
);
create index on sil_pagos (dip, periodo);
alter table sil_pagos enable row level security;
grant all on sil_pagos to service_role;

-- Lo ya remitido antes de esta migración cuenta como pagado.
update sil_solicitudes set pz_pagado = coalesce(pz_decidido, 0) where estado = 'remitida';
insert into sil_pagos (solicitud_id, dip, periodo, pz, ref)
select id, dip, coalesce(periodo, to_char(coalesce(remitida_en, now()), 'YYYY-MM')), pz_decidido, coalesce(placetaone_ref, 'sil:' || id)
from sil_solicitudes where estado = 'remitida' and coalesce(pz_decidido, 0) > 0
on conflict do nothing;

-- ===== supabase/migrations/0009_nominas_conjuntas.sql =====
-- Nómina de destino por persona, historial «vía agente» y tareas conjuntas.
create table sil_destinos_nomina (
  dip text primary key references sil_personas(dip) on delete cascade,
  retribucion text not null,                 -- identificador del contrato de nómina en Placeta One
  etiqueta text not null default '',
  elegido_por text references sil_personas(dip),
  elegido_en timestamptz not null default now()
);
alter table sil_destinos_nomina enable row level security;
grant all on sil_destinos_nomina to service_role;

alter table sil_historial add column via_agente boolean not null default false;
alter table sil_pagos add column asignacion text;   -- asignación de complemento creada en Placeta One

-- Tareas y proyectos de más de una persona: cada participante tiene su porcentaje del importe.
create table sil_participantes (
  tarea_id uuid not null references sil_tareas(id) on delete cascade,
  dip text not null references sil_personas(dip),
  porcentaje int not null check (porcentaje between 1 and 100),
  creado_en timestamptz not null default now(),
  primary key (tarea_id, dip)
);
create index on sil_participantes (dip);
alter table sil_participantes enable row level security;
grant all on sil_participantes to service_role;

-- Cada participante envía y cobra lo suyo: la solicitud abierta es única por persona.
drop index sil_solicitud_abierta_unica;
create unique index sil_solicitud_abierta_unica on sil_solicitudes (coalesce(fase_id, tarea_id), dip)
  where estado in ('pendiente','en_plazo','en_disputa');

-- ===== supabase/migrations/0010_auditoria_correo.sql =====
-- Auditoría > Correo electrónico: resumen diario de envíos por plataforma. Solo cifras: nunca direcciones ni contenido.
-- La auditoría es competencia de Innovación: sus miembros revisan y firman.
insert into sil_departamentos (slug, nombre, orden) values ('innovacion','Innovación',5) on conflict (slug) do nothing;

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

alter table sil_correo_plataformas enable row level security;
alter table sil_correo_registros enable row level security;
grant all on sil_correo_plataformas, sil_correo_registros to service_role;
-- Innovación > Control de aplicaciones: versión publicada y versión mínima permitida de cada app móvil.
-- Los números son el versionCode de Android: 0 no avisa ni bloquea nada.
create table if not exists sil_apps (
  slug text primary key,
  nombre text not null,
  version_minima int not null default 0 check (version_minima >= 0),
  version_ultima int not null default 0 check (version_ultima >= 0),
  url text not null default '' check (url = '' or url like 'https://%'),
  mensaje text not null default '' check (length(mensaje) <= 500),
  actualizado_por text references sil_personas(dip),
  actualizado_en timestamptz,
  check (version_minima <= version_ultima)
);
insert into sil_apps (slug, nombre) values ('placetaid','PlacetaID') on conflict (slug) do nothing;
alter table sil_apps enable row level security;
grant all on sil_apps to service_role;
