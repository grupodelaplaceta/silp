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
