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
