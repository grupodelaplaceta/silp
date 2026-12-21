import { comprobarLimite, config } from "@/lib/limite";
import { sesion, responder, Prohibido, esResponsable } from "@/lib/sesion";
import { db, auditar, hist } from "@/lib/db";
import { repartoIgual } from "@/lib/dominio";
import { pzValido } from "@/lib/dominio";
const COL = ["por_hacer", "en_curso", "hecha"];

async function participa(id: string, dip: string) {
  const { data } = await db().from("sil_participantes").select("dip").eq("tarea_id", id).eq("dip", dip).maybeSingle();
  return !!data;
}

async function mia(id: string, dip: string) {
  const { data: t } = await db().from("sil_tareas").select("*").eq("id", id).maybeSingle();
  if (!t) throw new Error("No existe");
  if ((t as any).asignado_dip !== dip && !(await participa(id, dip))) throw new Prohibido("Solo quien participa en la tarea puede hacerlo");
  return t as any;
}

// Mover en el tablero o reclamar una tarea sin asignar de mi departamento.
export const PATCH = responder(async (req, { params }) => {
  const y = await sesion(req);
  const { id } = await params;
  const b = await req.json();
  if (y.agente) await db().from("sil_tareas").update({ via_agente: true }).eq("id", id);
  if (b.reclamar) {
    const { data: t } = await db().from("sil_tareas").select("*").eq("id", id).maybeSingle();
    const x = t as any;
    if (!x || x.asignado_dip) throw new Error("No está libre");
    if (!y.presidencia && !y.membresias.some((m) => m.departamento_id === x.departamento_id)) throw new Prohibido();
    await comprobarLimite(y.dip, Number(x.pz_fijo ?? x.pz_propuesto ?? 0), y.agente ? (await config()).descuento_agente_pct : 0);
    const { error } = await db().from("sil_tareas").update({ asignado_dip: y.dip, asignada_en: new Date().toISOString() }).eq("id", id).is("asignado_dip", null);
    if (error) throw error;
    await auditar(y.dip, "reclamar", "tarea", id);
    await hist(id, y, "Se asignó la tarea");
    return { ok: true };
  }
  if (b.subtarea_id) { // marcar subtarea: quien la tiene asignada o la persona de la tarea
    const { data: st } = await db().from("sil_subtareas").select("*").eq("id", String(b.subtarea_id)).eq("tarea_id", id).maybeSingle();
    const { data: tt } = await db().from("sil_tareas").select("asignado_dip").eq("id", id).maybeSingle();
    if (!st || ((st as any).asignado_dip !== y.dip && (tt as any)?.asignado_dip !== y.dip && !(await participa(id, y.dip)))) throw new Prohibido();
    await db().from("sil_subtareas").update({ hecha: b.hecha === true }).eq("id", String(b.subtarea_id));
    await hist(id, y, b.hecha === true ? "Completó una subtarea" : "Reabrió una subtarea", (st as any).titulo);
    return { ok: true };
  }
  const t0 = await mia(id, y.dip);
  if (typeof b.descripcion === "string") {
    await db().from("sil_tareas").update({ descripcion: b.descripcion.slice(0, 20000) }).eq("id", id);
    await auditar(y.dip, "editar", "tarea", id);
    await hist(id, y, "Editó la descripción");
    return { ok: true };
  }
  if ("fecha_limite" in b) {
    const f = b.fecha_limite ? String(b.fecha_limite) : null;
    if (f && (!/^\d{4}-\d{2}-\d{2}$/.test(f) || isNaN(Date.parse(f)))) throw new Error("Fecha no válida");
    await db().from("sil_tareas").update({ fecha_limite: f }).eq("id", id);
    await hist(id, y, "Cambió la fecha límite", `${t0.fecha_limite ?? "sin fecha"} → ${f ?? "sin fecha"}`);
    return { ok: true };
  }
  if (b.fase_id && typeof b.documentacion === "string") {
    const { data: ab } = await db().from("sil_solicitudes").select("id").eq("fase_id", String(b.fase_id)).in("estado", ["pendiente", "en_plazo", "en_disputa", "aprobada", "remitida"]).limit(1);
    if ((ab as any[])?.length) throw new Error("La fase ya está enviada: no se puede cambiar su documentación");
    await db().from("sil_fases").update({ documentacion: b.documentacion.slice(0, 20000) }).eq("id", String(b.fase_id)).eq("tarea_id", id);
    await hist(id, y, "Editó la documentación de una fase");
    return { ok: true };
  }
  void t0;
  if (!COL.includes(b.columna)) throw new Error("Columna no válida");
  const { error } = await db().from("sil_tareas").update({ columna: b.columna }).eq("id", id);
  if (error) throw error;
  if (t0.columna !== b.columna) await hist(id, y, "Movió la tarea", `${t0.columna} → ${b.columna}`);
  return { ok: true };
});

// Añadir una fase documentada a una tarea grande.
export const POST = responder(async (req, { params }) => {
  const y = await sesion(req);
  const { id } = await params;
  const b = await req.json();
  if (y.agente) await db().from("sil_tareas").update({ via_agente: true }).eq("id", id);
  if (b.kind === "participante" || b.kind === "quitar_participante") {
    const { data: tt } = await db().from("sil_tareas").select("asignado_dip,departamento_id").eq("id", id).maybeSingle();
    const x = tt as any;
    if (!x) throw new Error("No existe");
    if (x.asignado_dip !== y.dip && !esResponsable(y, x.departamento_id)) throw new Prohibido("Solo quien lleva la tarea o un responsable puede cambiar los participantes");
    if (!x.asignado_dip) throw new Error("Asigna primero la tarea a alguien");
    const { data: ps0 } = await db().from("sil_participantes").select("dip,porcentaje").eq("tarea_id", id);
    let ps = ((ps0 as any[]) ?? []).map((p) => ({ dip: p.dip as string, porcentaje: p.porcentaje as number }));
    if (!ps.length) ps = [{ dip: x.asignado_dip, porcentaje: 100 }];
    const dip = String(b.dip ?? "");
    let acc: string;
    if (b.kind === "participante") {
      const { data: pe } = await db().from("sil_personas").select("nombre,activa,baja_en").eq("dip", dip).maybeSingle();
      if (!pe || !(pe as any).activa) throw new Error("Esa persona no está activa");
      const pct = b.porcentaje == null || b.porcentaje === "" ? null : Number(b.porcentaje);
      if (pct !== null && (!Number.isInteger(pct) || pct < 1 || pct > 99)) throw new Error("El porcentaje debe estar entre 1 y 99");
      const ya = ps.find((p) => p.dip === dip);
      if (!ya) ps.push({ dip, porcentaje: 1 });
      if (pct === null) ps = repartoIgual(ps.map((p) => p.dip), x.asignado_dip);
      else {
        ps = ps.map((p) => (p.dip === dip ? { ...p, porcentaje: pct } : p));
        if (ps.reduce((t, p) => t + p.porcentaje, 0) > 100) throw new Error("Los porcentajes no pueden sumar más de 100");
      }
      acc = ya ? "Cambió el porcentaje de" : "Añadió a la tarea a";
      await hist(id, y, acc, `${(pe as any).nombre} · ${ps.find((p) => p.dip === dip)!.porcentaje} %`);
    } else {
      if (dip === x.asignado_dip) throw new Error("Quien lleva la tarea no puede quitarse; reasígnala antes");
      if (!ps.some((p) => p.dip === dip)) throw new Error("No participa");
      const { data: ab } = await db().from("sil_solicitudes").select("id").eq("dip", dip).in("estado", ["pendiente", "en_plazo", "en_disputa"]).or(`tarea_id.eq.${id}`).limit(1);
      if ((ab as any[])?.length) throw new Error("Tiene una solicitud abierta en esta tarea");
      ps = ps.filter((p) => p.dip !== dip);
      ps = ps.length <= 1 ? [] : repartoIgual(ps.map((p) => p.dip), x.asignado_dip);
      await hist(id, y, "Quitó de la tarea a", dip);
    }
    await db().from("sil_participantes").delete().eq("tarea_id", id);
    if (ps.length) await db().from("sil_participantes").insert(ps.map((p) => ({ tarea_id: id, ...p })));
    await auditar(y.dip, b.kind, "tarea", id, { dip });
    return { ok: true, participantes: ps };
  }
  if (b.kind === "subtarea" || b.kind === "adjunto") {
    const { data: tt } = await db().from("sil_tareas").select("asignado_dip,departamento_id").eq("id", id).maybeSingle();
    const x = tt as any;
    if (!x) throw new Error("No existe");
    const miembro = y.presidencia || y.membresias.some((m) => m.departamento_id === x.departamento_id) || await participa(id, y.dip);
    if (!miembro) throw new Prohibido();
    const titulo = String(b.titulo ?? "").trim();
    if (titulo.length < 2) throw new Error("Pon un título");
    if (b.kind === "subtarea") {
      const { data, error } = await db().from("sil_subtareas").insert({ tarea_id: id, titulo, asignado_dip: b.asignado_dip || null, creada_por: y.dip }).select().single();
      if (error) throw error; await hist(id, y, "Añadió una subtarea", titulo); return { subtarea: data };
    }
    const url = String(b.url ?? "").trim();
    if (!/^https:\/\//i.test(url)) throw new Error("El enlace debe empezar por https://");
    const { data, error } = await db().from("sil_adjuntos").insert({ tarea_id: id, titulo, url, añadido_por: y.dip }).select().single();
    if (error) throw error; await hist(id, y, "Añadió un documento", titulo); return { adjunto: data };
  }
  const t = await mia(id, y.dip);
  if (t.tipo !== "grande") throw new Error("Solo las tareas grandes tienen fases");
  const titulo = String(b.titulo ?? "").trim();
  if (titulo.length < 3) throw new Error("Pon un título a la fase");
  if (!pzValido(b.pz)) throw new Error("Importe no válido");
  const { count } = await db().from("sil_fases").select("id", { count: "exact", head: true }).eq("tarea_id", id);
  const { data, error } = await db().from("sil_fases")
    .insert({ tarea_id: id, orden: count ?? 0, titulo, documentacion: String(b.documentacion ?? "").slice(0, 8000), pz_propuesto: b.pz })
    .select().single();
  if (error) throw error;
  await auditar(y.dip, "crear", "fase", (data as any).id, { tarea: id });
  await hist(id, y, "Añadió una fase", `${titulo} · ${b.pz} Pz`);
  return { fase: data };
});
