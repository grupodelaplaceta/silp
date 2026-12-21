import { sesion, responder } from "@/lib/sesion";
import { db } from "@/lib/db";
import { conceptosPeriodo, recibosPeriodo, lecturaLista } from "@/lib/placetaone";
import { periodo as mesActual, importeNeto } from "@/lib/dominio";

// Nómina de la administración, leída de Placeta One (fuente de verdad del dinero).
// Presidencia ve a todas las personas; el resto, solo la suya.
export const GET = responder(async (req) => {
  const y = await sesion(req);
  const u = new URL(req.url);
  const mes = u.searchParams.get("periodo") ?? mesActual(new Date());
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) throw new Error("Periodo no válido");
  const todos = y.presidencia && u.searchParams.get("todos") === "1";
  const mio = (d: string) => todos || d === y.dip;

  // Complementos de SILP ya firmes y aún no remitidos a Placeta One.
  let q = db().from("sil_solicitudes").select("id,dip,pz_decidido,pz_pagado,descuento_pct,estado,periodo,sil_tareas(titulo),sil_fases(titulo)").lte("periodo", mes).eq("estado", "aprobada");
  if (!todos) q = q.eq("dip", y.dip);
  const { data: pend } = await q;

  let previsto: any[] = [], pagado: any[] = [], aviso: string | null = null;
  if (!lecturaLista()) aviso = "Placeta One no está conectado todavía (faltan PLACETAONE_API_KEY y PLACETAONE_EMPRESA_ID).";
  else {
    try {
      const [c, r] = await Promise.all([conceptosPeriodo(mes), recibosPeriodo(mes)]);
      previsto = c.filter((x) => mio(x.persona)); pagado = r.filter((x) => mio(x.persona));
    } catch (e: any) { aviso = e.message; }
  }
  const dips = [...new Set([...previsto, ...pagado, ...((pend as any[]) ?? [])].map((x: any) => x.persona ?? x.dip))];
  const { data: ps } = dips.length ? await db().from("sil_personas").select("dip,nombre").in("dip", dips) : { data: [] };
  const nombre = new Map(((ps as any[]) ?? []).map((p) => [p.dip, p.nombre]));
  return {
    periodo: mes, aviso, todos,
    previsto: previsto.map((x) => ({ ...x, nombre: nombre.get(x.persona) ?? x.persona })),
    pagado: pagado.map((x) => ({ ...x, nombre: nombre.get(x.persona) ?? x.persona })),
    silp_pendiente: ((pend as any[]) ?? []).map((s) => ({ id: s.id, persona: s.dip, nombre: nombre.get(s.dip) ?? s.dip, concepto: `SILP · ${s.sil_tareas.titulo}${s.sil_fases ? " — " + s.sil_fases.titulo : ""}`, importe: s.pz_decidido, entra_en: s.periodo })),
  };
});
