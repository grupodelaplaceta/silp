import { db, auditar, hist } from "./db";
import { Prohibido } from "./sesion";
import { periodoNomina, repartirLimite, destinoResto, importeNeto, cabe, mesSiguiente, referenciaExterna, type ModoLimite, type Reparto } from "./dominio";
import { createHash } from "node:crypto";
import { asignarComplementoContrato } from "./placetaone";

/** Techo del Código Normativo Interno (v5.0): los complementos no pasan de 1.000 Pz al mes por persona. */
export const TECHO_PZ = 1000;
export interface Config { limite_mensual_pz: number | null; modo_limite: ModoLimite; descuento_agente_pct: number }

export async function config(): Promise<Config> {
  const { data } = await db().from("sil_config").select("limite_mensual_pz,modo_limite,descuento_agente_pct").eq("id", 1).maybeSingle();
  const c = (data as Config) ?? { limite_mensual_pz: null, modo_limite: "diferir", descuento_agente_pct: 75 };
  // Sin límite o por encima del techo: rige el techo del Código.
  return { ...c, limite_mensual_pz: c.limite_mensual_pz == null || c.limite_mensual_pz > TECHO_PZ ? TECHO_PZ : c.limite_mensual_pz };
}
export async function cerrados() {
  const { data } = await db().from("sil_cierres").select("periodo");
  return new Set(((data as any[]) ?? []).map((x) => x.periodo as string));
}
export const mesNomina = async (d = new Date()) => periodoNomina(d, await cerrados());

/** Pz de una persona ya enviados o comprometidos para la nómina `mes`. */
export async function comprometido(dip: string, mes: string): Promise<number> {
  const [{ data: pg }, { data: ab }, { data: ap }] = await Promise.all([
    db().from("sil_pagos").select("pz").eq("dip", dip).eq("periodo", mes),
    db().from("sil_solicitudes").select("pz_propuesto,pz_decidido,descuento_pct").eq("dip", dip).in("estado", ["pendiente", "en_plazo", "en_disputa"]),
    db().from("sil_solicitudes").select("pz_decidido,pz_pagado,descuento_pct").eq("dip", dip).eq("estado", "aprobada").lte("periodo", mes),
  ]);
  const sum = (a: any[], f: (x: any) => number) => (a ?? []).reduce((t, x) => t + f(x), 0);
  return sum(pg as any[], (x) => x.pz)
    + sum(ab as any[], (x) => importeNeto(x.pz_decidido ?? x.pz_propuesto, x.descuento_pct))
    + sum(ap as any[], (x) => Math.max(0, importeNeto(x.pz_decidido, x.descuento_pct) - x.pz_pagado));
}

/** Modo «bloquear»: no deja asumir ni enviar más si se alcanzó el límite del mes. */
export async function comprobarLimite(dip: string, pz: number, descuentoPct = 0) {
  const c = await config();
  if (c.modo_limite !== "bloquear" || c.limite_mensual_pz == null) return;
  const baja = await db().from("sil_personas").select("baja_en").eq("dip", dip).maybeSingle();
  if ((baja.data as any)?.baja_en) return;
  const mes = await mesNomina();
  if (!cabe(c.limite_mensual_pz, await comprometido(dip, mes), importeNeto(pz, descuentoPct)))
    throw new Prohibido(`Has alcanzado el límite mensual de complementos (${c.limite_mensual_pz} Pz). No se pueden asumir ni enviar más tareas con complemento este mes.`);
}

/** Calcula qué se envía, qué pasa a la siguiente nómina y qué se pierde. No escribe nada. */
export async function planificar(o: { mes: string; hasta?: string; solo?: string }) {
  const cfg = await config();
  let q = db().from("sil_solicitudes").select("*, sil_tareas(titulo), sil_fases(titulo)").eq("estado", "aprobada").lte("periodo", o.hasta ?? o.mes)
    .order("decidida_en", { ascending: true, nullsFirst: false }).order("creada_en", { ascending: true });
  if (o.solo) q = q.eq("dip", o.solo);
  const { data } = await q;
  const sols = (data as any[]) ?? [];
  const dips = [...new Set(sols.map((s) => s.dip))];
  const [{ data: pg }, { data: ps }] = await Promise.all([
    db().from("sil_pagos").select("solicitud_id,dip,pz").eq("periodo", o.mes),
    dips.length ? db().from("sil_personas").select("dip,baja_en").in("dip", dips) : Promise.resolve({ data: [] as any[] }),
  ]);
  const usado: Record<string, number> = {}, yaEsteMes = new Set<string>();
  for (const p of (pg as any[]) ?? []) { usado[p.dip] = (usado[p.dip] ?? 0) + p.pz; yaEsteMes.add(p.solicitud_id); }
  const sinLimite = new Set(((ps as any[]) ?? []).filter((p) => p.baja_en).map((p) => p.dip as string));
  if (o.solo && cfg.limite_mensual_pz != null && o.hasta) sinLimite.add(o.solo);
  const cand = sols.filter((s) => !yaEsteMes.has(s.id)).map((s) => ({ s, restante: Math.max(0, importeNeto(s.pz_decidido, s.descuento_pct) - s.pz_pagado) }));
  const rep = repartirLimite(cand.map((c) => ({ id: c.s.id, dip: c.s.dip, restante: c.restante })), cfg.limite_mensual_pz, usado, sinLimite);
  const por = new Map(rep.map((r) => [r.id, r]));
  return { cfg, items: cand.map((c) => ({ s: c.s, ...(por.get(c.s.id) as Reparto) })) };
}

/** Nómina (contrato) de Placeta One a la que van los complementos de una persona: la fija presidencia, siempre de forma explícita. */
async function destinoNomina(dip: string): Promise<string> {
  const { data } = await db().from("sil_destinos_nomina").select("retribucion").eq("dip", dip).maybeSingle();
  if (!data) throw new Error("Presidencia aún no ha fijado a qué contrato de nómina se aplican sus complementos (Cierre de mes → Nómina de destino)");
  return (data as any).retribucion;
}

/** Envía a Placeta One lo planificado: un complemento por persona y mes, asignado a la nómina elegida. */
export async function remitirPendientes(o: { actor: string; mes: string; hasta?: string; solo?: string }) {
  const { cfg, items } = await planificar(o);
  const ahora = new Date().toISOString(), fallos: { id: string; error: string }[] = [];
  const r = { remitidas: 0, pz: 0, diferidas: 0, perdidos: 0, fallos };
  const destino = destinoResto(cfg.modo_limite);

  const aplicar = async (it: (typeof items)[number]) => {
    const s = it.s;
    const cambios: Record<string, unknown> = { pz_pagado: s.pz_pagado + it.pagar };
    if (it.resto === 0) Object.assign(cambios, { estado: "remitida", remitida_en: ahora, placetaone_ref: referenciaExterna(s.id) });
    else if (destino === "diferir") { cambios.periodo = mesSiguiente(o.mes); r.diferidas += it.resto; }
    else { Object.assign(cambios, { estado: it.pagar > 0 ? "remitida" : "sin_retribuir", remitida_en: ahora }); r.perdidos += it.resto; }
    await db().from("sil_solicitudes").update(cambios).eq("id", s.id).eq("estado", "aprobada");
    await auditar(o.actor, "remitir", "solicitud", s.id, { pagar: it.pagar, resto: it.resto, modo: cfg.modo_limite });
    if (it.resto > 0) await hist(s.tarea_id, o.actor, "Límite mensual", `${it.pagar} Pz este mes; ${it.resto} Pz ${destino === "diferir" ? "pasan a la siguiente nómina" : "sin retribuir"}`);
  };

  const porDip = new Map<string, typeof items>();
  for (const it of items) {
    if (it.pagar > 0) porDip.set(it.s.dip, [...(porDip.get(it.s.dip) ?? []), it]);
    else { try { await aplicar(it); } catch (e: any) { fallos.push({ id: it.s.id, error: e.message }); } }
  }
  for (const [dip, its] of porDip) {
    let asig: string;
    try {
      const contrato = await destinoNomina(dip);
      const total = its.reduce((t, i) => t + i.pagar, 0);
      // Referencia estable: mismo conjunto de solicitudes e importes => misma referencia, así un reintento no duplica.
      const huella = createHash("sha1").update(its.map((i) => `${i.s.id}:${i.pagar}`).sort().join("|")).digest("hex").slice(0, 12);
      asig = await asignarComplementoContrato({ contrato, periodo: o.mes, concepto: `Actividad SILP ${o.mes}`, importe: total, ref: `silp:${dip}:${o.mes}:${huella}`,
        motivo: `SILP ${o.mes}: ${its.length} complemento(s) de actividad${its.some((i) => i.s.descuento_pct) ? " (con descuento por agente de IA)" : ""}` });
    } catch (e: any) { for (const it of its) fallos.push({ id: it.s.id, error: e.message }); continue; }
    for (const it of its) {
      try {
        await db().from("sil_pagos").insert({ solicitud_id: it.s.id, dip, periodo: o.mes, pz: it.pagar, ref: `${asig}:${it.s.id}`, asignacion: asig });
        await aplicar(it); r.remitidas++; r.pz += it.pagar;
      } catch (e: any) { console.error("[silp] asignación hecha pero no registrada", asig, it.s.id, e.message); fallos.push({ id: it.s.id, error: `Enviado a Placeta One (asignación ${asig}) pero no se pudo registrar: ${e.message}` }); }
    }
  }
  return r;
}
