import { sesion, responder, Prohibido, soloHumano, type Yo } from "@/lib/sesion";
import { db, auditar } from "@/lib/db";
import { validarControl } from "@/lib/apps";

// El control de aplicaciones es competencia de Innovación (y presidencia).
async function acceso(req: Request): Promise<Yo> {
  const y = await sesion(req);
  if (!y.presidencia && !y.membresias.some((m) => m.slug === "innovacion")) throw new Prohibido("Solo Innovación o presidencia");
  return y;
}
const fallo = (e: { message: string } | null) => { if (e) throw new Error("Base de datos: " + e.message + " (¿aplicaste la migración 0011?)"); };

export const GET = responder(async (req) => {
  await acceso(req);
  const { data, error } = await db().from("sil_apps").select("*").order("nombre");
  fallo(error);
  return { apps: data ?? [] };
});

export const PUT = responder(async (req) => {
  const y = await acceso(req);
  soloHumano(y); // bloquear una app nunca desde un agente
  const b = await req.json();
  const c = validarControl(b);
  const { data, error } = await db().from("sil_apps").update({ ...c, actualizado_por: y.dip, actualizado_en: new Date().toISOString() }).eq("slug", String(b.slug)).select("slug");
  fallo(error);
  if (!data?.length) throw new Error("Aplicación desconocida");
  await auditar(y.dip, "configurar", "app", String(b.slug), c);
  return { ok: true };
});
