import { sesion, responder } from "@/lib/sesion";
import { db } from "@/lib/db";
// Personas con las que compartes departamento (presidencia: todas). Para nombres y atribuciones.
export const GET = responder(async (req) => {
  const y = await sesion(req);
  const { data } = await db().from("sil_personas").select("dip,nombre,es_presidencia,sil_membresias(departamento_id,rol)").eq("activa", true).order("nombre");
  const ids = new Set(y.membresias.map((m) => m.departamento_id));
  const personas = ((data as any[]) ?? []).filter((p) => y.presidencia || p.dip === y.dip || p.sil_membresias.some((m: any) => ids.has(m.departamento_id)));
  return { personas };
});
