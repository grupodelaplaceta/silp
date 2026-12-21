import { sesion, responder } from "@/lib/sesion";
import { db } from "@/lib/db";
import { conceptosPeriodo, recibosPeriodo, lecturaLista } from "@/lib/placetaone";
import { periodo as mesActual, importeNeto } from "@/lib/dominio";
import { planificar } from "@/lib/limite";

// Nómina de la administración, leída de Placeta One (fuente de verdad del dinero).
// Presidencia ve a todas las personas; el resto, solo la suya.
export const GET = responder(async (req) => {
  const y = await sesion(req);
  const u = new URL(req.url);
  const mes = u.searchParams.get("periodo") ?? mesActual(new Date());
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) throw new Error("Periodo no válido");
  const todos = y.presidencia && u.searchParams.get("todos") === "1";
  const mio = (d: string) => todos || d === y.dip;

  // Complementos de SILP aprobados y aún no enviados: lo que entrará en esta nómina, con descuento y límite ya aplicados.
  const { cfg, items } = await planificar({ mes, solo: todos ? undefined : y.dip });
  const pend = items.map((i) => ({ ...i.s, entra: i.pagar, resto: i.resto }));

  let qr = db().from("sil_solicitudes").select("id,dip,pz_propuesto,pz_decidido,descuento_pct,sil_tareas(titulo),sil_fases(titulo)").in("estado", ["pendiente", "en_plazo", "en_disputa"]);
  if (!todos) qr = qr.eq("dip", y.dip);
  const { data: rev } = await qr;

  let previsto: any[] = [], pagado: any[] = [], aviso: string | null = null;
  if (!lecturaLista()) aviso = "Placeta One no está conectado todavía (faltan PLACETAONE_API_KEY y PLACETAONE_EMPRESA_ID).";
  else {
    try {
      const [c, r] = await Promise.all([conceptosPeriodo(mes), recibosPeriodo(mes)]);
      previsto = c.filter((x) => mio(x.persona)); pagado = r.filter((x) => mio(x.persona));
    } catch (e: any) { aviso = e.message; }
  }
  const dips = [...new Set([...previsto, ...pagado, ...((pend as any[]) ?? []), ...((rev as any[]) ?? [])].map((x: any) => x.persona ?? x.dip))];
  const { data: ps } = dips.length ? await db().from("sil_personas").select("dip,nombre").in("dip", dips) : { data: [] };
  const nombre = new Map(((ps as any[]) ?? []).map((p) => [p.dip, p.nombre]));
  return {
    periodo: mes, aviso, todos,
    previsto: previsto.map((x) => ({ ...x, nombre: nombre.get(x.persona) ?? x.persona })),
    pagado: pagado.map((x) => ({ ...x, nombre: nombre.get(x.persona) ?? x.persona })),
    en_revision: ((rev as any[]) ?? []).map((s) => ({
      id: s.id, persona: s.dip, nombre: nombre.get(s.dip) ?? s.dip,
      concepto: `SILP · ${s.sil_tareas.titulo}${s.sil_fases ? " — " + s.sil_fases.titulo : ""}`,
      bruto: s.pz_decidido ?? s.pz_propuesto, descuento_pct: s.descuento_pct, neto: importeNeto(s.pz_decidido ?? s.pz_propuesto, s.descuento_pct),
    })),
    limite: cfg.limite_mensual_pz, modo_limite: cfg.modo_limite,
    silp_pendiente: ((pend as any[]) ?? []).map((s) => ({
      id: s.id, persona: s.dip, nombre: nombre.get(s.dip) ?? s.dip,
      concepto: `SILP · ${s.sil_tareas.titulo}${s.sil_fases ? " — " + s.sil_fases.titulo : ""}`,
      bruto: s.pz_decidido, descuento_pct: s.descuento_pct, neto: Math.max(0, importeNeto(s.pz_decidido, s.descuento_pct) - s.pz_pagado),
      importe: s.entra, resto: s.resto, entra_en: mes,
    })),
  };
});
