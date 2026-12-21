import { db } from "./db";
import { NextResponse } from "next/server";
import { createHash } from "node:crypto";

export interface Yo {
  dip: string; nombre: string; presidencia: boolean;
  membresias: { departamento_id: string; slug: string; rol: "colaborador" | "responsable" }[];
  agente?: "lectura" | "escritura"; // presente si la petición viene de un agente de IA
}
export class Prohibido extends Error { constructor(m = "No permitido", public status = 403) { super(m); } }

async function dipDeAgente(req: Request): Promise<{ dip: string; alcance: "lectura" | "escritura" } | null> {
  const h = req.headers.get("authorization") ?? "";
  if (!h.startsWith("Bearer sil_")) return null;
  const hash = createHash("sha256").update(h.slice(7)).digest("hex");
  const { data } = await db().from("sil_agentes").select("id,dip,alcance,caduca_en,revocado_en").eq("token_hash", hash).maybeSingle();
  const a = data as any;
  if (!a || a.revocado_en || new Date(a.caduca_en) < new Date()) throw new Prohibido("Token de agente no válido o caducado", 401);
  await db().from("sil_agentes").update({ ultimo_uso: new Date().toISOString() }).eq("id", a.id);
  return { dip: a.dip, alcance: a.alcance };
}

/** Sesión de la junta: JWT de Supabase Auth, verificado en el servidor; el correo enlaza con sil_personas. */
async function personaDeSesion(req: Request): Promise<string | null> {
  const h = req.headers.get("authorization") ?? "";
  if (h.startsWith("Bearer ") && !h.startsWith("Bearer sil_")) {
    const { data, error } = await db().auth.getUser(h.slice(7));
    const email = data?.user?.email?.toLowerCase();
    if (error || !email) { console.error("[silp] getUser:", error?.message); return null; }
    if (!data.user?.email_confirmed_at) throw new Prohibido("Tu correo no está confirmado en Supabase Auth (marca «Auto confirm» al crear el usuario).");
    const { data: p, error: pe } = await db().from("sil_personas").select("dip").ilike("email", email).maybeSingle();
    if (pe) throw new Error("Base de datos: " + pe.message + " (¿aplicaste las migraciones 0001 a 0005?)");
    if (!p) throw new Prohibido(`Has iniciado sesión como ${email}, pero ese correo aún no está dado de alta en SILP. Pide a presidencia que te añada (o, si eres presidencia, inserta tu fila en sil_personas con ese correo).`);
    return (p as any).dip;
  }
  if (process.env.NODE_ENV !== "production" && process.env.SIL_DEV_DIP) return process.env.SIL_DEV_DIP;
  return null;
}

export async function sesion(req: Request): Promise<Yo> {
  const ag = await dipDeAgente(req);
  if (ag && req.method !== "GET" && ag.alcance === "lectura") throw new Prohibido("Este agente es de solo lectura");
  const dip = ag?.dip ?? (await personaDeSesion(req));
  if (!dip) throw new Prohibido("Inicia sesión", 401);
  const { data: p } = await db().from("sil_personas").select("dip,nombre,es_presidencia,activa").eq("dip", dip).maybeSingle();
  if (!p || !(p as any).activa) throw new Prohibido("No formas parte de la administración");
  const { data: m } = await db().from("sil_membresias").select("departamento_id,rol,sil_departamentos(slug)").eq("dip", dip);
  return {
    dip, nombre: (p as any).nombre, presidencia: (p as any).es_presidencia, agente: ag?.alcance,
    membresias: ((m as any[]) ?? []).map((x) => ({ departamento_id: x.departamento_id, slug: x.sil_departamentos.slug, rol: x.rol })),
  };
}

/** Decisiones, dinero y gestión de personas: nunca desde un agente. */
export function soloHumano(y: Yo) { if (y.agente) throw new Prohibido("Esta acción solo la puede hacer una persona desde el panel"); }
export const esResponsable = (y: Yo, depId: string) =>
  y.presidencia || y.membresias.some((m) => m.departamento_id === depId && m.rol === "responsable");
export const esMiembro = (y: Yo, depId: string) =>
  y.presidencia || y.membresias.some((m) => m.departamento_id === depId);

export function responder(fn: (req: Request, ctx: any) => Promise<unknown>) {
  return async (req: Request, ctx: any) => {
    try { return NextResponse.json(await fn(req, ctx)); }
    catch (e: any) {
      const esProhibido = e instanceof Prohibido;
      const config = /Falta configurar/.test(e?.message ?? "");
      if (!esProhibido) console.error("[silp]", e?.message ?? e);
      return NextResponse.json({ error: config ? "El servidor no está configurado: faltan SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en Vercel" : (e?.message ?? "Error") }, { status: esProhibido ? e.status : config ? 503 : 400 });
    }
  };
}
