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
