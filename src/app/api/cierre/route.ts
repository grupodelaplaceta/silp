import { sesion, responder, Prohibido, soloHumano } from "@/lib/sesion";
import { db, auditar } from "@/lib/db";
import { transicion, periodo, referenciaExterna } from "@/lib/dominio";
import { registrarComplemento, remisionLista } from "@/lib/placetaone";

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
  }

  if (b.simular) {
    const { data } = await db().from("sil_solicitudes").select("id,dip,pz_decidido").eq("estado", "aprobada").lte("periodo", mes);
    return { simulacion: true, periodo: mes, total: (data as any[]).length, pz: (data as any[]).reduce((a, x) => a + x.pz_decidido, 0) };
  }
  const falta = remisionLista();
  if (falta) throw new Error(falta);

  const { data } = await db().from("sil_solicitudes")
    .select("*, sil_tareas(titulo), sil_fases(titulo)").eq("estado", "aprobada").lte("periodo", mes);
  const fallos: { id: string; error: string }[] = [];
  let remitidas = 0;
  for (const s of (data as any[]) ?? []) {
    try {
      const concepto = `SILP · ${s.sil_tareas.titulo}${s.sil_fases ? " — " + s.sil_fases.titulo : ""}`;
      const ref = await registrarComplemento({ id: s.id, dip: s.dip, concepto, importe: s.pz_decidido });
      await db().from("sil_solicitudes").update({ estado: "remitida", placetaone_ref: ref, remitida_en: ahora.toISOString() }).eq("id", s.id).eq("estado", "aprobada");
      await auditar(y.dip, "remitir", "solicitud", s.id, { ref: referenciaExterna(s.id), pz: s.pz_decidido });
      remitidas++;
    } catch (e: any) { fallos.push({ id: s.id, error: e.message }); }
  }
  await db().from("sil_cierres").upsert({ periodo: mes, cerrado_por: y.dip, cerrado_en: ahora.toISOString(), remitidas }, { onConflict: "periodo" });
  await auditar(y.dip, "cerrar", "nomina", mes, { remitidas, fallos: fallos.length });
  return { periodo: mes, remitidas, fallos };
});
