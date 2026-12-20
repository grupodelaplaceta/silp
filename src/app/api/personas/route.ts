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
  const email = String(b.email ?? "").trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error("Correo no válido");
  const { error: ue } = await db().from("sil_personas").upsert({ dip, nombre, email, activa: b.activa !== false }, { onConflict: "dip" });
  if (ue) throw new Error(ue.code === "23505" ? "Ese correo ya pertenece a otra persona" : ue.message);
  // Crea su acceso en Supabase Auth (si ya existe, no pasa nada). Entra con un código por correo.
  const { error: ae } = await db().auth.admin.createUser({ email, email_confirm: true });
  if (ae && !/already|registered|exists/i.test(ae.message)) throw new Error("No se pudo crear el acceso: " + ae.message);
  await db().from("sil_membresias").delete().eq("dip", dip);
  const m = (Array.isArray(b.membresias) ? b.membresias : []).map((x: any) => ({
    dip, departamento_id: String(x.departamento_id), rol: x.rol === "responsable" ? "responsable" : "colaborador",
  }));
  if (m.length) { const { error } = await db().from("sil_membresias").insert(m); if (error) throw error; }
  await auditar(y.dip, "asignar", "persona", dip, { membresias: m.length });
  return { ok: true };
});
