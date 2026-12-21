import { sesion, responder, Prohibido, soloHumano } from "@/lib/sesion";
import { db, auditar } from "@/lib/db";
import { config, comprometido, mesNomina, TECHO_PZ } from "@/lib/limite";
import { MODOS_LIMITE } from "@/lib/dominio";

// Cualquiera ve el límite y lo que lleva este mes; solo presidencia (persona) lo cambia.
export const GET = responder(async (req) => {
  const y = await sesion(req);
  const mes = await mesNomina();
  return { ...(await config()), mes, usado: await comprometido(y.dip, mes) };
});

export const PUT = responder(async (req) => {
  const y = await sesion(req);
  soloHumano(y);
  if (!y.presidencia) throw new Prohibido("Solo presidencia");
  const b = await req.json();
  const lim = b.limite_mensual_pz === null || b.limite_mensual_pz === "" ? null : Number(b.limite_mensual_pz);
  if (lim === null || !Number.isInteger(lim) || lim < 1 || lim > TECHO_PZ) throw new Error(`El límite debe ser un número entero de Pz entre 1 y ${TECHO_PZ} (techo del Código Normativo Interno)`);
  if (!MODOS_LIMITE.includes(b.modo_limite)) throw new Error("Modo no válido");
  const d = Number(b.descuento_agente_pct);
  if (!Number.isInteger(d) || d < 0 || d > 100) throw new Error("El descuento por agente debe estar entre 0 y 100");
  const { error } = await db().from("sil_config").update({ limite_mensual_pz: lim, modo_limite: b.modo_limite, descuento_agente_pct: d, actualizado_por: y.dip, actualizado_en: new Date().toISOString() }).eq("id", 1);
  if (error) throw error;
  await auditar(y.dip, "configurar", "limite", "1", { lim, modo: b.modo_limite, d });
  return { ok: true };
});
