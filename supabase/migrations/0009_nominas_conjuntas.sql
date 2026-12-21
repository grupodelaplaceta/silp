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
