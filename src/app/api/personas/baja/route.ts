import { sesion, responder, Prohibido, soloHumano } from "@/lib/sesion";
import { db, auditar } from "@/lib/db";
import { mesNomina, remitirPendientes } from "@/lib/limite";
import { remisionLista } from "@/lib/placetaone";

// Cierre de contrato: la persona deja de acceder y todo lo aprobado pendiente se envía ya a Placeta One
// para su última nómina, sea cual sea el límite mensual. Lo que presidencia apruebe después se envía al aprobarse.
export const POST = responder(async (req) => {
  const y = await sesion(req);
  soloHumano(y);
  if (!y.presidencia) throw new Prohibido("Solo presidencia");
  const b = await req.json();
  const dip = String(b.dip ?? "");
  const { data } = await db().from("sil_personas").select("dip,nombre,es_presidencia,baja_en").eq("dip", dip).maybeSingle();
  const p = data as any;
  if (!p) throw new Error("No existe esa persona");
  if (b.reincorporar) {
    await db().from("sil_personas").update({ baja_en: null, activa: true }).eq("dip", dip);
    await auditar(y.dip, "reincorporar", "persona", dip);
    return { ok: true };
  }
  if (p.es_presidencia) throw new Error("No se puede cerrar el contrato de presidencia desde aquí");
  if (p.baja_en) throw new Error("El contrato ya estaba cerrado");
  await db().from("sil_personas").update({ baja_en: new Date().toISOString(), activa: false }).eq("dip", dip);
  await db().from("sil_agentes").update({ revocado_en: new Date().toISOString() }).eq("dip", dip).is("revocado_en", null);
  await auditar(y.dip, "baja", "persona", dip, { motivo: String(b.motivo ?? "").slice(0, 500) });
  const falta = remisionLista();
  if (falta) return { ok: true, enviado: false, aviso: `Contrato cerrado. No se pudo enviar la última nómina todavía: ${falta}. Se enviará en el próximo cierre sin límite.` };
  const r = await remitirPendientes({ actor: y.dip, mes: await mesNomina(), hasta: "9999-12", solo: dip });
  return { ok: true, enviado: true, ...r };
});
