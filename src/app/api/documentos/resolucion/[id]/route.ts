import { sesion, Prohibido } from "@/lib/sesion";
import { db } from "@/lib/db";

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const fechaLarga = (d: Date) => { const p = new Intl.DateTimeFormat("es-ES", { timeZone: "Europe/Madrid", day: "numeric", month: "numeric", year: "numeric" }).formatToParts(d); const g = (t: string) => Number(p.find((x) => x.type === t)!.value); return `${g("day")} de ${MESES[g("month") - 1]} de ${g("year")}`; };
const RES: Record<string, string> = { aprobada: "Aprobada", remitida: "Aprobada y remitida a nómina", rechazada: "Denegada", en_plazo: "Decisión en plazo de disputa", en_disputa: "En disputa" };

// Comunicado de presidencia con la plantilla oficial: se abre en una pestaña y se guarda como PDF (Imprimir).
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const y = await sesion(req);
    const { id } = await params;
    const { data } = await db().from("sil_solicitudes")
      .select("*, sil_personas!sil_solicitudes_dip_fkey(nombre), sil_tareas(titulo,sil_departamentos(nombre)), sil_fases(titulo)").eq("id", id).maybeSingle();
    const s = data as any;
    if (!s || !s.decidida_en) return new Response("No hay decisión que comunicar", { status: 404 });
    if (!y.presidencia && s.dip !== y.dip) throw new Prohibido();
    const firma = process.env.SIL_PRESIDENTE || "Mikel Alegre Marcos";
    const concepto = s.sil_fases ? `${s.sil_tareas.titulo} — ${s.sil_fases.titulo}` : s.sil_tareas.titulo;
    const cambia = s.pz_decidido !== s.pz_propuesto;
    const html = `<!doctype html><html lang="es"><meta charset="utf-8"><title>Comunicado · ${esc(concepto)}</title><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
@font-face{font-family:Sora;font-weight:100 800;src:url(/fonts/sora-latin-wght-normal.woff2) format("woff2")}
@page{size:A4;margin:18mm 20mm}
body{font:11pt/1.55 Sora,system-ui,sans-serif;color:#250e62;max-width:760px;margin:24px auto;padding:0 20px}
.cab img{height:64px}.cab p{margin:2px 0 8px;font-size:9pt;color:#6b5d99}.cab{border-bottom:2px solid #250e62;margin-bottom:14px}
h2{font-size:17pt;margin:18px 0 8px}h3{font-size:12pt;margin:16px 0 4px}
.k{font-weight:700}p{margin:0 0 8px}ul{margin:4px 0 8px;padding-left:22px}
.pie{margin-top:40px;border-top:1px solid #250e62;padding-top:8px;font-size:8pt;text-align:center;color:#6b5d99}
.nr{margin:14px 0}.nr button{font:inherit;padding:6px 16px;border-radius:99px;border:2px solid #250e62;background:#fff;cursor:pointer}
@media print{.nr{display:none}body{margin:0;padding:0}}
</style>
<div class="nr"><button onclick="print()">Imprimir / guardar como PDF</button></div>
<div class="cab"><img src="/img/logo-oscuro.png" alt="Grupo de La Placeta"><p>Un universo donde sentirte parte de algo.</p></div>
<p class="k">JUNTA DEL GRUPO DE LA PLACETA / PRESIDENCIA</p>
<p><span class="k">Tarragona,</span> ${fechaLarga(new Date(s.decidida_en))}<br><span class="k">Para:</span> ${esc(s.sil_personas.nombre)}<br><span class="k">Asunto:</span> Resolución sobre tu solicitud de retribución</p>
<h2>${esc(concepto)}</h2>
<p>Desde Presidencia te comunicamos la resolución de la solicitud que enviaste en el departamento de ${esc(s.sil_tareas.sil_departamentos.nombre)}.</p>
<h3>1. Resolución</h3>
<ul><li><span class="k">Estado:</span> ${esc(RES[s.estado] ?? s.estado)}</li>
<li><span class="k">Importe propuesto:</span> ${s.pz_propuesto} Pz</li>
<li><span class="k">Importe resuelto:</span> ${s.pz_decidido ?? 0} Pz${cambia ? "" : " (sin cambios)"}</li>${s.descuento_pct > 0 ? `<li><span class="k">Retribución final:</span> ${Math.round(((s.pz_decidido ?? 0) * (100 - s.descuento_pct)) / 100)} Pz (descuento del ${s.descuento_pct} % por tarea realizada mediante agente de IA)</li>` : ""}</ul>
${s.motivo_decision ? `<h3>2. Motivo</h3><p>${esc(s.motivo_decision)}</p>` : ""}
<h3>${s.motivo_decision ? 3 : 2}. Qué puedes hacer</h3>
<p>${s.estado === "en_plazo" ? `Puedes aceptar la decisión o disputarla desde el SILP hasta el ${fechaLarga(new Date(s.disputa_hasta))}. Si no respondes, se dará por aceptada.` : s.estado === "en_disputa" ? "Presidencia resolverá tu disputa; su decisión será definitiva." : s.estado === "rechazada" ? "La decisión es firme." : `El importe se añadirá como complemento de actividad en tu nómina de la administración en Placeta One${s.periodo ? " de " + s.periodo : ""}. Si esa nómina ya se hubiera emitido, entrará en la siguiente.`}</p>
<h3>Reflexión final</h3><p>Gracias por tu implicación en la administración de La Placeta.</p>
<p>Un gran abrazo,<br><span class="k">${esc(firma)}</span><br>Presidente de Grupo de La Placeta</p>
<div class="pie">Grupo de La Placeta · Asociación sin ánimo de lucro · Tarragona · NIF G27566900<br>junta@laplaceta.org · laplaceta.org</div></html>`;
    return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
  } catch (e: any) {
    return new Response(e?.message ?? "Error", { status: e instanceof Prohibido ? e.status : 400 });
  }
}
