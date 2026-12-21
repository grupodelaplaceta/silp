import { sesion, responder, Prohibido } from "@/lib/sesion";
import { db, auditar, hist } from "@/lib/db";
import { config, comprobarLimite } from "@/lib/limite";

// Presidencia: cola completa. Resto: las suyas.
export const GET = responder(async (req) => {
  const y = await sesion(req);
  const estado = new URL(req.url).searchParams.get("estado");
  let q = db().from("sil_solicitudes")
    .select("*, sil_personas!sil_solicitudes_dip_fkey(nombre), sil_tareas(titulo,tipo,sil_departamentos(nombre)), sil_fases(titulo,documentacion)")
    .order("creada_en", { ascending: false }).limit(300);
  if (!y.presidencia) q = q.eq("dip", y.dip);
  if (estado) q = q.eq("estado", estado);
  const { data, error } = await q;
  if (error) throw error;
  return { solicitudes: data };
});

// Enviar a revisión una tarea pequeña terminada o una fase.
export const POST = responder(async (req) => {
  const y = await sesion(req);
  const b = await req.json();
  const { data: t } = await db().from("sil_tareas").select("*").eq("id", String(b.tarea_id)).maybeSingle();
  const tarea = t as any;
  if (!tarea || tarea.asignado_dip !== y.dip) throw new Prohibido("Solo la persona asignada puede enviarla");
  let pz: number, fase_id: string | null = null;
  if (tarea.tipo === "grande") {
    const { data: f } = await db().from("sil_fases").select("*").eq("id", String(b.fase_id)).eq("tarea_id", tarea.id).maybeSingle();
    if (!f) throw new Error("Indica la fase");
    fase_id = (f as any).id; pz = (f as any).pz_propuesto;
  } else {
    pz = tarea.pz_fijo ?? tarea.pz_propuesto;
  }
  const viaAgente = !!y.agente || !!tarea.via_agente; // abierta o trabajada por un agente de IA: se descuenta
  const descuento = viaAgente ? (await config()).descuento_agente_pct : 0;
  await comprobarLimite(y.dip, pz, descuento);
  const { data, error } = await db().from("sil_solicitudes")
    .insert({ tarea_id: tarea.id, fase_id, dip: y.dip, pz_propuesto: pz, via_agente: viaAgente, descuento_pct: descuento, evidencia: String(b.evidencia ?? "").slice(0, 4000) })
    .select().single();
  if (error) throw new Error(error.code === "23505" ? "Ya hay una solicitud abierta" : error.message);
  if (fase_id) await db().from("sil_fases").update({ columna: "hecha" }).eq("id", fase_id);
  else await db().from("sil_tareas").update({ columna: "hecha" }).eq("id", tarea.id);
  await hist(tarea.id, y.dip, "Envió a revisión", `${pz} Pz${descuento ? ` (se retribuirá con −${descuento} % por agente de IA)` : ""}`);
  await auditar(y.dip, "enviar", "solicitud", (data as any).id, { pz });
  return { solicitud: data };
});
