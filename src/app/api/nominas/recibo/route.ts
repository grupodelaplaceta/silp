import { sesion, Prohibido } from "@/lib/sesion";
import { reciboPdf, lecturaLista } from "@/lib/placetaone";

// Recibo de nómina en PDF (lo genera Placeta One). Cada persona el suyo; presidencia, el de cualquiera.
export async function GET(req: Request) {
  try {
    const y = await sesion(req);
    if (y.agente) throw new Prohibido("Esta acción solo la puede hacer una persona desde el panel");
    const u = new URL(req.url);
    const mes = u.searchParams.get("periodo") ?? "";
    const dip = u.searchParams.get("dip") ?? y.dip;
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) return new Response("Periodo no válido", { status: 400 });
    if (dip !== y.dip && !y.presidencia) throw new Prohibido();
    if (!lecturaLista()) return new Response("Placeta One no está conectado", { status: 503 });
    const r = await reciboPdf(mes, dip);
    if (!r.ok) return new Response(r.status === 404 ? "No hay pagos de esa persona en el periodo" : "No se pudo obtener el recibo", { status: r.status === 404 ? 404 : 502 });
    return new Response(await r.arrayBuffer(), { headers: { "content-type": "application/pdf", "content-disposition": `inline; filename="recibo-${mes}-${dip}.pdf"`, "cache-control": "no-store" } });
  } catch (e: any) {
    return new Response(e?.message ?? "Error", { status: e instanceof Prohibido ? e.status : 400 });
  }
}
