import { sesion, responder } from "@/lib/sesion";
import { db } from "@/lib/db";
export const GET = responder(async (req) => {
  const y = await sesion(req);
  const { data: deps } = await db().from("sil_departamentos").select("id,slug,nombre,orden").order("orden");
  return { yo: y, departamentos: deps };
});
