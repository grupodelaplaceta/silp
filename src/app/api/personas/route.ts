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
  const { data: ex } = await db().from("sil_personas").select("baja_en").eq("dip", dip).maybeSingle();
  if ((ex as any)?.baja_en) throw new Error("Esta persona tiene el contrato cerrado: reincorpórala antes de editarla");
  const { error: ue } = await db().from("sil_personas").upsert({ dip, nombre, email, activa: b.activa !== false }, { onConflict: "dip" });
  if (ue) throw new Error(ue.code === "23505" ? "Ese correo ya pertenece a otra persona" : ue.message);
  // Acceso en Supabase Auth (correo + contraseña). Si se indica contraseña, se crea o se restablece.
  const password = b.password ? String(b.password) : "";
  if (password && password.length < 10) throw new Error("La contraseña debe tener al menos 10 caracteres");
  const { error: ae } = await db().auth.admin.createUser({ email, email_confirm: true, ...(password ? { password } : {}) });
  if (ae) {
    if (!/already|registered|exists/i.test(ae.message)) throw new Error("No se pudo crear el acceso: " + ae.message);
    if (password) { // ya existía: restablecer contraseña
      const { data: lst } = await db().auth.admin.listUsers({ page: 1, perPage: 1000 });
      const u = lst?.users.find((x) => x.email?.toLowerCase() === email);
      if (!u) throw new Error("No se encontró el usuario para restablecer la contraseña");
      const { error: pe } = await db().auth.admin.updateUserById(u.id, { password });
      if (pe) throw new Error("No se pudo cambiar la contraseña: " + pe.message);
    }
  }
  await db().from("sil_membresias").delete().eq("dip", dip);
  const m = (Array.isArray(b.membresias) ? b.membresias : []).map((x: any) => ({
    dip, departamento_id: String(x.departamento_id), rol: x.rol === "responsable" ? "responsable" : "colaborador",
  }));
  if (m.length) { const { error } = await db().from("sil_membresias").insert(m); if (error) throw error; }
  await auditar(y.dip, "asignar", "persona", dip, { membresias: m.length });
  return { ok: true };
});
