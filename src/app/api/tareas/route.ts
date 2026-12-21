import { comprobarLimite, config } from "@/lib/limite";
import { sesion, responder, esMiembro, esResponsable, Prohibido } from "@/lib/sesion";
import { db, auditar, hist } from "@/lib/db";
import { pzValido } from "@/lib/dominio";

// Tablero: lo mío + lo de mis departamentos (presidencia ve todo). ?dep=slug filtra.
export const GET = responder(async (req) => {
  const y = await sesion(req);
  const dep = new URL(req.url).searchParams.get("dep");
  let q = db().from("sil_tareas")
    .select("*, sil_departamentos(slug,nombre), sil_fases(*), sil_subtareas(*), sil_adjuntos(*), sil_historial(*), sil_participantes(dip,porcentaje), sil_solicitudes(id,dip,fase_id,estado,creada_en,decidida_en,pz_propuesto,pz_decidido,disputa_hasta,motivo_decision)")
    .eq("archivada", false).order("creada_en", { ascending: false });
  if (!y.presidencia) {
    const ids = y.membresias.map((m) => m.departamento_id);
    const { data: mias } = await db().from("sil_participantes").select("tarea_id").eq("dip", y.dip);
    const conjuntas = ((mias as any[]) ?? []).map((x) => x.tarea_id);
    q = q.or(`asignado_dip.eq.${y.dip}${ids.length ? `,departamento_id.in.(${ids.join(",")})` : ""}${conjuntas.length ? `,id.in.(${conjuntas.join(",")})` : ""}`);
  }
  const { data, error } = await q;
  if (error) throw error;
  const t = (data as any[]).filter((x) => !dep || x.sil_departamentos.slug === dep);
  return { tareas: t };
});

function fechaOk(v: unknown): string {
  const f = String(v);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f) || isNaN(Date.parse(f))) throw new Error("Fecha límite no válida");
  return f;
}
export const POST = responder(async (req) => {
  const y = await sesion(req);
  const b = await req.json();
  const titulo = String(b.titulo ?? "").trim();
  if (titulo.length < 3 || titulo.length > 140) throw new Error("El título debe tener entre 3 y 140 caracteres");
  const tipo = b.tipo === "grande" ? "grande" : "pequena";
  const dep = String(b.departamento_id ?? "");
  if (!esMiembro(y, dep)) throw new Prohibido("No perteneces a ese departamento");
  let tipoPz: number | null = null, tipoId: string | null = null;
  if (b.tipo_id) { // tipo de tarea definido por presidencia: trae su complemento fijo
    const { data: tp } = await db().from("sil_tipos").select("*").eq("id", String(b.tipo_id)).eq("activo", true).maybeSingle();
    const x = tp as any;
    if (!x || (x.departamento_id && x.departamento_id !== dep)) throw new Error("Ese tipo no está disponible aquí");
    tipoPz = x.pz; tipoId = x.id;
  }
  const fija = tipoId ? true : b.origen === "fija"; // una tarea con importe fijado la crea un responsable y se asigna a otra persona
  if (fija && !tipoId && !esResponsable(y, dep)) throw new Prohibido("Solo un responsable puede fijar importes");
  if (tipoId) { b.pz = tipoPz; }
  if (fija && tipo === "pequena" && !pzValido(b.pz)) throw new Error("Indica un importe en Pz válido");
  if (!fija && tipo === "pequena" && !pzValido(b.pz)) throw new Error("Propón un importe en Pz");
  const row = {
    departamento_id: dep, titulo, descripcion: String(b.descripcion ?? "").slice(0, 4000), tipo,
    origen: fija ? "fija" : "autoasignada",
    asignado_dip: fija && !tipoId ? (b.asignado_dip ? String(b.asignado_dip) : null) : (tipoId && b.libre && esResponsable(y, dep) ? null : y.dip),
    tipo_id: tipoId,
    pz_fijo: fija && tipo === "pequena" ? b.pz : null,
    pz_propuesto: !fija && tipo === "pequena" ? b.pz : null,
    creada_por: y.dip,
    via_agente: !!y.agente,
    fecha_limite: b.fecha_limite ? fechaOk(b.fecha_limite) : null,
  } as Record<string, unknown>;
  row.asignada_en = row.asignado_dip ? new Date().toISOString() : null;
  if (row.asignado_dip === y.dip) await comprobarLimite(y.dip, Number(row.pz_fijo ?? row.pz_propuesto ?? 0), y.agente ? (await config()).descuento_agente_pct : 0);
  const { data, error } = await db().from("sil_tareas").insert(row).select().single();
  if (error) throw error;
  await auditar(y.dip, "crear", "tarea", (data as any).id, { titulo, tipo });
  await hist((data as any).id, y, "Creó la tarea", row.asignado_dip ? `Asignada a ${row.asignado_dip}` : "Libre");
  return { tarea: data };
});
