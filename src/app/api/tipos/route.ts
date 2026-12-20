import { sesion, responder, Prohibido, soloHumano } from "@/lib/sesion";
import { db, auditar } from "@/lib/db";
import { pzValido } from "@/lib/dominio";

export const GET = responder(async (req) => {
  const y = await sesion(req);
  let q = db().from("sil_tipos").select("*, sil_departamentos(nombre)").order("nombre");
  if (!y.presidencia) q = q.eq("activo", true);
  const { data, error } = await q;
  if (error) throw error;
  const ids = new Set(y.membresias.map((m) => m.departamento_id));
  return { tipos: (data as any[]).filter((t) => y.presidencia || !t.departamento_id || ids.has(t.departamento_id)) };
});

// Presidencia define tipos de tarea con su complemento fijo en Pz.
export const POST = responder(async (req) => {
  const y = await sesion(req);
  soloHumano(y);
  if (!y.presidencia) throw new Prohibido("Solo presidencia");
  const b = await req.json();
  const nombre = String(b.nombre ?? "").trim();
  if (nombre.length < 3) throw new Error("Pon un nombre al tipo");
  if (!pzValido(b.pz)) throw new Error("Importe no válido");
  const row = { nombre, descripcion: String(b.descripcion ?? "").slice(0, 500), pz: b.pz, departamento_id: b.departamento_id || null, activo: b.activo !== false };
  const q = b.id ? db().from("sil_tipos").update(row).eq("id", String(b.id)) : db().from("sil_tipos").insert({ ...row, creado_por: y.dip });
  const { data, error } = await q.select().single();
  if (error) throw error;
  await auditar(y.dip, b.id ? "editar" : "crear", "tipo", (data as any).id, row);
  return { tipo: data };
});
