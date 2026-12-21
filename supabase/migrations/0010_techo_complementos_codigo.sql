-- Código Normativo Interno v5.0: techo de 1.000 Pz al mes por persona en complementos.
update sil_config set limite_mensual_pz = 1000 where limite_mensual_pz is null or limite_mensual_pz > 1000;
alter table sil_config drop constraint if exists sil_config_limite_mensual_pz_check;
alter table sil_config add constraint sil_config_limite_mensual_pz_check check (limite_mensual_pz between 1 and 1000);
alter table sil_config alter column limite_mensual_pz set default 1000;
alter table sil_config alter column limite_mensual_pz set not null;
