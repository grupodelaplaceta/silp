import { sesion, responder } from "@/lib/sesion";
import { db } from "@/lib/db";
import { contratosNomina, lecturaLista } from "@/lib/placetaone";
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
      // Nómina del mes `mes`: la que se paga el mes siguiente (día de pago). Salario base + complementos ya asignados; lo pagado, de las nóminas emitidas.
      // El contrato que Presidencia fijó manda sobre el DIP que devuelva Placeta One.
      const { data: dest } = await db().from("sil_destinos_nomina").select("dip,retribucion");
      const porContrato = new Map(((dest as any[]) ?? []).map((d) => [d.retribucion, d.dip]));
      const lista = await contratosNomina();
      if (!lista.length) aviso = "Placeta One no devuelve ningún contrato de la empresa: revisa PLACETAONE_EMPRESA_ID, el permiso nominas:read y que la migración 0124 esté aplicada.";
      for (const k0 of lista) {
        const k = { ...k0, nominas: k0.nominas ?? [], complementos: k0.complementos ?? [], periodo_proximo: k0.periodo_proximo ?? mes, persona: porContrato.get(k0.contrato) ?? k0.persona };
        if (!k.persona || !mio(k.persona)) continue;
        const pagada = k.nominas.find((n) => n.periodo === mes);
        if (pagada) {
          pagado.push({ persona: k.persona, tipo: "salario", concepto: `Nómina pagada el ${pagada.fecha} (neto)`, importe: pagada.neto });
          previsto.push({ persona: k.persona, tipo: "retribucion", concepto: "Salario base", importe: pagada.bruto - pagada.complementos });
          if (pagada.complementos > 0) previsto.push({ persona: k.persona, tipo: "complemento", concepto: "Complementos de actividad (ya pagados)", importe: pagada.complementos });
        } else if (k.estado === "active" && k.periodo_proximo <= mes) {
          previsto.push({ persona: k.persona, tipo: "retribucion", concepto: "Salario base", importe: k.bruto });
          for (const c of k.complementos.filter((x) => x.periodo === mes && !x.pagado)) previsto.push({ persona: k.persona, tipo: "complemento", concepto: c.concepto, importe: c.importe });
        }
      }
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
