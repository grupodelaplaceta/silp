import { createHash, randomBytes } from "node:crypto";
import { sesion, responder, Prohibido, soloHumano, type Yo } from "@/lib/sesion";
import { db, auditar } from "@/lib/db";
import { diaMadrid, sumarDias, diasSinRegistro, DIAS_VENTANA } from "@/lib/correo";

async function acceso(req: Request): Promise<Yo> {
  const y = await sesion(req);
  if (y.presidencia) return y;
  const { data } = await db().from("sil_auditores").select("dip").eq("dip", y.dip).maybeSingle();
  if (!data) throw new Prohibido("Solo presidencia o auditoría");
  return y;
}
const fallo = (e: { message: string } | null) => { if (e) throw new Error("Base de datos: " + e.message + " (¿aplicaste la migración 0010?)"); };

export const GET = responder(async (req) => {
  const y = await acceso(req);
  const hoy = diaMadrid();
  const [p, r, a] = await Promise.all([
    db().from("sil_correo_plataformas").select("slug,nombre,buzon,tope,revision,desde,token_hash").order("nombre"),
    db().from("sil_correo_registros").select("*").gte("dia", sumarDias(hoy, -DIAS_VENTANA)).order("dia", { ascending: false }),
    db().from("sil_auditores").select("dip"),
  ]);
  fallo(p.error); fallo(r.error); fallo(a.error);
  const registros = (r.data ?? []) as any[];
  const plataformas = ((p.data ?? []) as any[]).map(({ token_hash, ...x }) => ({
    ...x, conectada: !!token_hash,
    sin_registro: diasSinRegistro(x.desde, registros.filter((g) => g.plataforma === x.slug).map((g) => g.dia), hoy),
  }));
  return { plataformas, registros, auditores: ((a.data ?? []) as any[]).map((x) => x.dip), presidencia: y.presidencia };
});

export const POST = responder(async (req) => {
  const y = await acceso(req);
  soloHumano(y); // firmar y configurar nunca desde un agente
  const b = await req.json();
  const ahora = new Date().toISOString();

  if (b.accion === "firmar") {
    const slug = String(b.plataforma), dia = String(b.dia), nota = String(b.nota ?? "").trim().slice(0, 500);
    const { data: reg, error } = await db().from("sil_correo_registros").select("estado,firmado_en").eq("plataforma", slug).eq("dia", dia).maybeSingle();
    fallo(error);
    const g = reg as { estado: string; firmado_en: string | null } | null;
    if (g?.firmado_en) throw new Error("Ya está firmado");
    if ((!g || g.estado === "incidencia") && nota.length < 5) throw new Error("Una incidencia se firma con una nota");
    if (g) fallo((await db().from("sil_correo_registros").update({ firmado_por: y.dip, firmado_en: ahora, nota }).eq("plataforma", slug).eq("dia", dia).is("firmado_en", null)).error);
    else {
      const { data: pl } = await db().from("sil_correo_plataformas").select("desde").eq("slug", slug).maybeSingle();
      if (!diasSinRegistro((pl as any)?.desde ?? null, []).includes(dia)) throw new Error("Ese día no está pendiente de registro");
      fallo((await db().from("sil_correo_registros").insert({ plataforma: slug, dia, estado: "incidencia", motivos: ["Sin registro"], firmado_por: y.dip, firmado_en: ahora, nota })).error);
    }
    await auditar(y.dip, "firmar", "correo", `${slug}:${dia}`, { nota });
    return { ok: true };
  }
  if (b.accion === "cerrar_correctos") {
    const { data, error } = await db().from("sil_correo_registros").update({ firmado_por: y.dip, firmado_en: ahora }).eq("estado", "correcto").is("firmado_en", null).select("plataforma,dia");
    fallo(error);
    await auditar(y.dip, "cerrar", "correo", "correctos", { dias: (data ?? []).map((x: any) => `${x.plataforma}:${x.dia}`) });
    return { cerrados: data?.length ?? 0 };
  }

  if (!y.presidencia) throw new Prohibido("Solo presidencia");
  if (b.accion === "token") {
    const slug = String(b.plataforma);
    const token = "scm_" + randomBytes(32).toString("hex");
    const { data: pl, error: le } = await db().from("sil_correo_plataformas").select("desde").eq("slug", slug).maybeSingle();
    fallo(le);
    if (!pl) throw new Error("Plataforma desconocida");
    fallo((await db().from("sil_correo_plataformas").update({ token_hash: createHash("sha256").update(token).digest("hex"), desde: (pl as any).desde ?? diaMadrid() }).eq("slug", slug)).error);
    await auditar(y.dip, "token", "correo", slug);
    return { token };
  }
  if (b.accion === "plataforma") {
    const tope = Number(b.tope);
    if (!Number.isInteger(tope) || tope < 1 || tope > 1000) throw new Error("El tope va de 1 a 1000");
    if (!["pendiente", "en_revision", "adherida", "rechazada"].includes(b.revision)) throw new Error("Estado de revisión no válido");
    fallo((await db().from("sil_correo_plataformas").update({ tope, revision: b.revision }).eq("slug", String(b.plataforma))).error);
    await auditar(y.dip, "configurar", "correo", String(b.plataforma), { tope, revision: b.revision });
    return { ok: true };
  }
  if (b.accion === "auditor") {
    const dip = String(b.dip);
    fallo((b.quitar ? await db().from("sil_auditores").delete().eq("dip", dip) : await db().from("sil_auditores").upsert({ dip, nombrado_por: y.dip })).error);
    await auditar(y.dip, b.quitar ? "quitar" : "nombrar", "auditor", dip);
    return { ok: true };
  }
  throw new Error("Acción no válida");
});
