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
