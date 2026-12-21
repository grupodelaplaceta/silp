import { sesion, responder, Prohibido, soloHumano } from "@/lib/sesion";
import { db, auditar } from "@/lib/db";
import { conceptosPeriodo, lecturaLista } from "@/lib/placetaone";
import { periodo as mesActual } from "@/lib/dominio";

// Presidencia: nóminas detectadas en Placeta One por persona y a cuál se aplican sus complementos de SILP.
export const GET = responder(async (req) => {
  const y = await sesion(req);
  if (!y.presidencia) throw new Prohibido("Solo presidencia");
  const mes = new URL(req.url).searchParams.get("periodo") ?? mesActual(new Date());
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) throw new Error("Periodo no válido");
  const [{ data: ps }, { data: ds }] = await Promise.all([
    db().from("sil_personas").select("dip,nombre").eq("activa", true).order("nombre"),
    db().from("sil_destinos_nomina").select("dip,retribucion,etiqueta"),
  ]);
  let aviso: string | null = null, conceptos: any[] = [];
  if (!lecturaLista()) aviso = "Placeta One no está conectado (faltan PLACETAONE_API_KEY y PLACETAONE_EMPRESA_ID).";
  else { try { conceptos = await conceptosPeriodo(mes); } catch (e: any) { aviso = e.message; } }
  const dest = new Map(((ds as any[]) ?? []).map((d) => [d.dip, d]));
  const retr = conceptos.filter((c) => c.tipo === "retribucion");
  const sinId = retr.length > 0 && retr.every((c) => !c.retribucion);
  return {
    periodo: mes, aviso, sin_id: sinId,
    personas: ((ps as any[]) ?? []).map((p) => ({
      dip: p.dip, nombre: p.nombre, destino: dest.get(p.dip)?.retribucion ?? null,
      nominas: retr.filter((c) => c.persona === p.dip).map((c) => ({ retribucion: c.retribucion ?? null, concepto: c.concepto, importe: c.importe })),
    })),
  };
});

export const PUT = responder(async (req) => {
  const y = await sesion(req);
  soloHumano(y);
  if (!y.presidencia) throw new Prohibido("Solo presidencia");
  const b = await req.json();
  const dip = String(b.dip ?? "");
  if (!b.retribucion) { // volver a automático
    await db().from("sil_destinos_nomina").delete().eq("dip", dip);
    await auditar(y.dip, "destino", "nomina", dip, { retribucion: null });
    return { ok: true };
  }
  const retribucion = String(b.retribucion);
  const mes = mesActual(new Date());
  if (!/^[0-9a-fA-F-]{36}$/.test(retribucion)) throw new Error("Identificador de nómina no válido");
  if (lecturaLista()) {
    const filas = (await conceptosPeriodo(mes)).filter((c) => c.persona === dip && c.tipo === "retribucion" && c.retribucion);
    if (filas.length && !filas.some((c) => c.retribucion === retribucion)) throw new Error("Esa nómina no pertenece a esa persona en Placeta One");
  }
  const { error } = await db().from("sil_destinos_nomina").upsert({ dip, retribucion, etiqueta: String(b.etiqueta ?? "").slice(0, 200), elegido_por: y.dip, elegido_en: new Date().toISOString() }, { onConflict: "dip" });
  if (error) throw error;
  await auditar(y.dip, "destino", "nomina", dip, { retribucion });
  return { ok: true };
});
