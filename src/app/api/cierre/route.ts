import { sesion, responder, Prohibido, soloHumano } from "@/lib/sesion";
import { db, auditar, reabrir } from "@/lib/db";
import { transicion, periodo } from "@/lib/dominio";
import { remisionLista } from "@/lib/placetaone";
import { planificar, remitirPendientes } from "@/lib/limite";

async function sinDestino(dips: string[]) {
  const u = [...new Set(dips)];
  if (!u.length) return [];
  const [{ data: d }, { data: p }] = await Promise.all([db().from("sil_destinos_nomina").select("dip").in("dip", u), db().from("sil_personas").select("dip,nombre").in("dip", u)]);
  const ok = new Set(((d as any[]) ?? []).map((x) => x.dip));
  return ((p as any[]) ?? []).filter((x) => !ok.has(x.dip)).map((x) => x.nombre as string);
}

// Al emitir la nómina de un mes entra todo lo aprobado hasta ese mes (también lo arrastrado de meses anteriores). Lo que se apruebe después va a la siguiente.
// Presidencia: 1) pasa a firme lo que venció sin disputa; 2) remite a Placeta One lo aprobado del mes.
export const POST = responder(async (req) => {
  const y = await sesion(req);
  soloHumano(y);
  if (!y.presidencia) throw new Prohibido("Solo presidencia");
  const b = await req.json().catch(() => ({}));
  const mes = String(b.periodo ?? periodo(new Date()));
  if (!/^\d{4}-\d{2}$/.test(mes)) throw new Error("Periodo no válido");
  const ahora = new Date();

  const { data: venc } = await db().from("sil_solicitudes").select("*").eq("estado", "en_plazo").lt("disputa_hasta", ahora.toISOString());
  for (const s of (venc as any[]) ?? []) {
    const n = transicion(s, { t: "vencer" }, ahora);
    await db().from("sil_solicitudes").update({ estado: n.estado, disputa_hasta: null, periodo: n.estado === "aprobada" ? mes : null }).eq("id", s.id).eq("estado", "en_plazo");
    await auditar(y.dip, "vencer", "solicitud", s.id, { a: n.estado });
    if (n.estado === "rechazada") await reabrir(s, y);
  }

  if (b.simular) {
    const { cfg, items } = await planificar({ mes });
    return {
      simulacion: true, periodo: mes, limite: cfg.limite_mensual_pz, modo: cfg.modo_limite,
      total: items.filter((i) => i.pagar > 0).length, pz: items.reduce((t, i) => t + i.pagar, 0),
      diferidos: cfg.modo_limite === "no_remunerar" ? 0 : items.reduce((t, i) => t + i.resto, 0),
      sin_destino: await sinDestino(items.filter((i) => i.pagar > 0).map((i) => i.s.dip)),
      perdidos: cfg.modo_limite === "no_remunerar" ? items.reduce((t, i) => t + i.resto, 0) : 0,
    };
  }
  const falta = remisionLista();
  if (falta) throw new Error(falta);
  const r = await remitirPendientes({ actor: y.dip, mes });
  await db().from("sil_cierres").upsert({ periodo: mes, cerrado_por: y.dip, cerrado_en: ahora.toISOString(), remitidas: r.remitidas }, { onConflict: "periodo" });
  await auditar(y.dip, "cerrar", "nomina", mes, { remitidas: r.remitidas, fallos: r.fallos.length });
  return { periodo: mes, ...r };
});
