-- Cierres de nómina: un complemento aprobado entra en la nómina del mes si aún no se ha cerrado; si no, en la siguiente.
create table sil_cierres (
  periodo text primary key check (periodo ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  cerrado_por text not null references sil_personas(dip),
  cerrado_en timestamptz not null default now(),
  remitidas int not null default 0
);
alter table sil_cierres enable row level security;
grant all on sil_cierres to service_role;
