import { createHash } from "node:crypto";
import { responder, Prohibido } from "@/lib/sesion";
import { db, auditar } from "@/lib/db";
import { validar, evaluar } from "@/lib/correo";

// Entrada de las plataformas: POST con «Authorization: Bearer scm_…». No usa sesión de persona.
export const POST = responder(async (req) => {
  const h = req.headers.get("authorization") ?? "";
  if (!h.startsWith("Bearer scm_")) throw new Prohibido("Falta el token de la plataforma", 401);
  const hash = createHash("sha256").update(h.slice(7)).digest("hex");
  const { data: p, error: pe } = await db().from("sil_correo_plataformas").select("slug,tope").eq("token_hash", hash).maybeSingle();
  if (pe) throw new Error("No se pudo comprobar el token");
  if (!p) throw new Prohibido("Token no válido", 401);
  const { slug, tope } = p as { slug: string; tope: number };
  const { dia, cifras } = validar(await req.json());
  const fila = { ...cifras, ...evaluar(cifras, tope), recibido_en: new Date().toISOString() };

  // Un registro firmado ya no se puede cambiar. La condición va en la propia escritura para que no haya carrera.
  const { data: up, error: ue } = await db().from("sil_correo_registros").update(fila).eq("plataforma", slug).eq("dia", dia).is("firmado_en", null).select("dia");
  if (ue) throw new Error("No se pudo guardar el registro");
  if (!up?.length) {
    const { error: ie } = await db().from("sil_correo_registros").insert({ plataforma: slug, dia, ...fila });
    if (ie) throw new Error(ie.code === "23505" ? "Ese día ya está firmado por auditoría" : "No se pudo guardar el registro");
  }
  await auditar(`plataforma:${slug}`, up?.length ? "reenviar" : "registrar", "correo", `${slug}:${dia}`, { estado: fila.estado });
  return { ok: true, estado: fila.estado, motivos: fila.motivos };
});
