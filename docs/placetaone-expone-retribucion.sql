-- PARA PLACETAONE (no para SILP): hace que «nómina/conceptos» devuelva el identificador del contrato de nómina
-- (campo `retribucion`). SILP lo necesita para asignar el complemento a la nómina que elija presidencia.
-- Es solo añadir una columna a la lectura; no cambia permisos ni datos. Revisar y aplicar en el Supabase de Placeta One.
create or replace function plone27_bk_conceptos_periodo(p_bank uuid,p_cip text,p_periodo text) returns jsonb
language plpgsql stable security definer set search_path=public as $$
#variable_conflict use_column
declare ent uuid; ini date; fin date; begin
  ent:=plone27_entidad_de(p_bank,p_cip);
  if ent is null then raise exception 'Entidad no encontrada'; end if;
  if p_periodo is null or p_periodo !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then raise exception 'Periodo no válido (AAAA-MM)'; end if;
  ini:=to_date(p_periodo||'-01','YYYY-MM-DD');
  fin:=(ini + interval '1 month' - interval '1 day')::date;
  return (select coalesce(jsonb_agg(to_jsonb(x) order by x.persona, x.tipo, x.concepto),'[]'::jsonb) from (
    select p.dip as persona, 'retribucion'::text as tipo, null::text as codigo, r.concepto as concepto, r.importe as importe, p_periodo::text as periodo, r.id::text as retribucion
      from plone27_retribuciones r join plone27_personas p on p.id=r.persona
      where r.entidad=ent and r.desde<=fin and (r.hasta is null or r.hasta>=ini)
    union all
    select p.dip, 'complemento'::text, c.codigo, c.nombre, cc.importe, p_periodo::text, r.id::text
      from plone27_complementos_contrato cc
      join plone27_retribuciones r on r.id=cc.retribucion
      join plone27_complementos c on c.id=cc.complemento
      join plone27_personas p on p.id=r.persona
      where r.entidad=ent and cc.desde<=fin and (cc.hasta is null or cc.hasta>=ini)
  ) x);
end $$;
