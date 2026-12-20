import { sesion, responder, Prohibido, soloHumano } from "@/lib/sesion";
import { db, auditar } from "@/lib/db";

export const GET = responder(async (req) => {
  const y = await sesion(req);
  if (!y.presidencia) throw new Prohibido("Solo presidencia");
  const { data } = await db().from("sil_personas").select("*, sil_membresias(departamento_id,rol)").order("nombre");
  return { personas: data };
});

// Alta de persona y asignación de departamentos/roles. Presidencia (es_presidencia no se concede desde aquí).
export const POST = responder(async (req) => {
  const y = await sesion(req);
  soloHumano(y);
  if (!y.presidencia) throw new Prohibido("Solo presidencia");
  const b = await req.json();
  const dip = String(b.dip ?? "").trim().toUpperCase();
  if (!/^[0-9A-Z]{8,10}$/.test(dip)) throw new Error("DIP no válido");
  const nombre = String(b.nombre ?? "").trim();
  if (nombre.length < 2) throw new Error("Falta el nombre");
  await db().from("sil_personas").upsert({ dip, nombre, activa: b.activa !== false }, { onConflict: "dip", ignoreDuplicates: false });
  await db().from("sil_membresias").delete().eq("dip", dip);
  const m = (Array.isArray(b.membresias) ? b.membresias : []).map((x: any) => ({
    dip, departamento_id: String(x.departamento_id), rol: x.rol === "responsable" ? "responsable" : "colaborador",
  }));
  if (m.length) { const { error } = await db().from("sil_membresias").insert(m); if (error) throw error; }
  await auditar(y.dip, "asignar", "persona", dip, { membresias: m.length });
  return { ok: true };
});
