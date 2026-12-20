import { sesion, responder, Prohibido, soloHumano } from "@/lib/sesion";
import { db, auditar } from "@/lib/db";
import { createHash, randomBytes } from "node:crypto";

export const GET = responder(async (req) => {
  const y = await sesion(req);
  soloHumano(y);
  const { data } = await db().from("sil_agentes").select("id,nombre,alcance,creado_en,caduca_en,ultimo_uso,revocado_en").eq("dip", y.dip).order("creado_en", { ascending: false });
  return { agentes: data, mcp_url: new URL("/api/mcp", req.url).toString() };
});

// Crea un acceso para un agente de IA. El token se devuelve UNA vez; en base de datos solo queda su hash.
export const POST = responder(async (req) => {
  const y = await sesion(req);
  soloHumano(y);
  const b = await req.json();
  const nombre = String(b.nombre ?? "").trim();
  if (nombre.length < 2) throw new Error("Pon un nombre al agente");
  const alcance = b.alcance === "escritura" ? "escritura" : "lectura";
  const token = "sil_" + randomBytes(32).toString("base64url");
  const { data, error } = await db().from("sil_agentes").insert({ dip: y.dip, nombre, alcance, token_hash: createHash("sha256").update(token).digest("hex") }).select("id").single();
  if (error) throw error;
  await auditar(y.dip, "crear", "agente", (data as any).id, { nombre, alcance });
  return { token, id: (data as any).id };
});

export const DELETE = responder(async (req) => {
  const y = await sesion(req);
  soloHumano(y);
  const id = new URL(req.url).searchParams.get("id") ?? "";
  const { data } = await db().from("sil_agentes").update({ revocado_en: new Date().toISOString() }).eq("id", id).eq("dip", y.dip).select("id").maybeSingle();
  if (!data) throw new Prohibido("No existe");
  await auditar(y.dip, "revocar", "agente", id);
  return { ok: true };
});
