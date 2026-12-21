import { createClient, type SupabaseClient } from "@supabase/supabase-js";
let c: SupabaseClient<any> | null = null;
export function db() {
  if (!c) {
    const u = process.env.SUPABASE_URL, k = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!u || !k) throw new Error("Falta configurar Supabase");
    c = createClient<any>(u, k, { auth: { persistSession: false } });
  }
  return c;
}
export async function auditar(actor: string, accion: string, objeto: string, id: string, detalle: object = {}) {
  await db().from("sil_auditoria").insert({ actor_dip: actor, accion, objeto, objeto_id: id, detalle });
}
/** Historial visible de una tarea (quién cambió qué y cuándo). */
export async function hist(tareaId: string, actor: string | { dip: string; agente?: unknown }, accion: string, detalle = "") {
  const dip = typeof actor === "string" ? actor : actor.dip;
  await db().from("sil_historial").insert({ tarea_id: tareaId, actor_dip: dip, accion, detalle: detalle.slice(0, 300), via_agente: typeof actor !== "string" && !!actor.agente });
}
