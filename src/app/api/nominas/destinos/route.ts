import { sesion, responder, Prohibido, soloHumano } from "@/lib/sesion";
import { db, auditar } from "@/lib/db";
import { contratosNomina, lecturaLista } from "@/lib/placetaone";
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
  let aviso: string | null = null, contratos: Awaited<ReturnType<typeof contratosNomina>> = [];
  if (!lecturaLista()) aviso = "Placeta One no está conectado (faltan PLACETAONE_API_KEY y PLACETAONE_EMPRESA_ID).";
  else { try { contratos = (await contratosNomina()).filter((c) => c.estado === "active"); } catch (e: any) { aviso = e.message; } }
  const dest = new Map(((ds as any[]) ?? []).map((d) => [d.dip, d]));
  return {
    periodo: mes, aviso, sin_id: false,
    personas: ((ps as any[]) ?? []).map((p) => ({
      dip: p.dip, nombre: p.nombre, destino: dest.get(p.dip)?.retribucion ?? null,
      nominas: contratos.filter((c) => c.persona === p.dip).map((c) => ({ retribucion: c.contrato, concepto: `Contrato de nómina (paga ${c.periodo_proximo} el ${c.proximo_pago})`, importe: c.bruto })),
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
  if (!/^[0-9a-fA-F-]{36}$/.test(retribucion)) throw new Error("Identificador de contrato no válido");
  // Comprobación de cortesía: si Placeta One responde y el contrato es de otra persona, se avisa. Si no responde, se guarda igualmente.
  if (lecturaLista()) {
    try {
      const mios = (await contratosNomina()).filter((c) => c.persona === dip);
      if (mios.length && !mios.some((c) => c.contrato === retribucion)) throw new Error("Ese contrato no pertenece a esa persona en Placeta One");
    } catch (e: any) { if (/no pertenece/.test(e.message)) throw e; }
  }
  const { error } = await db().from("sil_destinos_nomina").upsert({ dip, retribucion, etiqueta: String(b.etiqueta ?? "").slice(0, 200), elegido_por: y.dip, elegido_en: new Date().toISOString() }, { onConflict: "dip" });
  if (error) throw error;
  await auditar(y.dip, "destino", "nomina", dip, { retribucion });
  return { ok: true };
});
