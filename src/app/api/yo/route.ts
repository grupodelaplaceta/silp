import { sesion, responder } from "@/lib/sesion";
import { db } from "@/lib/db";
export const GET = responder(async (req) => {
  const y = await sesion(req);
  const { data: deps } = await db().from("sil_departamentos").select("id,slug,nombre,orden").order("orden");
  // Si la migración 0010 no está aplicada, la consulta falla y nadie es auditor: el resto del panel sigue igual.
  const { data: aud } = await db().from("sil_auditores").select("dip").eq("dip", y.dip).maybeSingle();
  return { yo: { ...y, auditor: !!aud }, departamentos: deps };
});
