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
