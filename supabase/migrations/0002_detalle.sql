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
