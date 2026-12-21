import { sesion, responder, Prohibido, soloHumano } from "@/lib/sesion";
import { db, auditar, hist, reabrir } from "@/lib/db";
import { transicion, periodoNomina, type Accion, type Solicitud } from "@/lib/dominio";
import { cerrados, mesNomina, remitirPendientes } from "@/lib/limite";
import { remisionLista } from "@/lib/placetaone";

const DIAS = Number(process.env.SIL_DIAS_DISPUTA || 7);
const PRESIDENCIA = new Set(["aprobar", "modificar", "denegar", "resolver"]);
const PERSONA = new Set(["aceptar", "disputar"]);

export const POST = responder(async (req, { params }) => {
  const y = await sesion(req);
  soloHumano(y);
  const { id } = await params;
  const b = await req.json();
  const { data } = await db().from("sil_solicitudes").select("*").eq("id", id).maybeSingle();
  const s = data as any;
  if (!s) throw new Error("No existe");
  const t = String(b.t);
  if (PRESIDENCIA.has(t) && !y.presidencia) throw new Prohibido("Solo presidencia decide");
  if (PERSONA.has(t) && s.dip !== y.dip) throw new Prohibido("Solo quien la envió puede hacerlo");
  if (!PRESIDENCIA.has(t) && !PERSONA.has(t)) throw new Error("Acción no válida");
  const motivo = String(b.motivo ?? "").trim().slice(0, 2000);
  if ((t === "modificar" || t === "denegar") && motivo.length < 5) throw new Error("Explica el motivo: la persona lo verá");
  if (t === "disputar" && motivo.length < 5) throw new Error("Explica por qué disputas");

  const ahora = new Date();
  const ant: Solicitud = { estado: s.estado, pz_propuesto: s.pz_propuesto, pz_decidido: s.pz_decidido, disputa_hasta: s.disputa_hasta };
  const nuevo = transicion(ant, { t, pz: b.pz } as Accion, ahora, DIAS);
  const cambios: Record<string, unknown> = {
    estado: nuevo.estado, pz_decidido: nuevo.pz_decidido, disputa_hasta: nuevo.disputa_hasta,
    periodo: nuevo.estado === "aprobada" ? periodoNomina(ahora, await cerrados()) : null,
  };
  if (PRESIDENCIA.has(t)) { cambios.decidida_por = y.dip; cambios.decidida_en = ahora.toISOString(); cambios.motivo_decision = motivo || s.motivo_decision; }
  if (t === "disputar") cambios.motivo_disputa = motivo;
  // Condición de carrera: solo se aplica si el estado no cambió entretanto.
  const { data: up, error } = await db().from("sil_solicitudes").update(cambios).eq("id", id).eq("estado", s.estado).select().maybeSingle();
  if (error) throw error;
  if (!up) throw new Error("Cambió mientras tanto; recarga");
  const ET: Record<string, string> = { aprobar: "Presidencia aprobó", modificar: "Presidencia modificó el importe", denegar: "Presidencia denegó", aceptar: "Aceptó la decisión", disputar: "Disputó la decisión", resolver: "Presidencia resolvió la disputa" };
  await hist(s.tarea_id, y, ET[t] ?? t, nuevo.pz_decidido != null ? `${nuevo.pz_decidido} Pz` : "");
  await auditar(y.dip, t, "solicitud", id, { de: s.estado, a: nuevo.estado, pz: nuevo.pz_decidido });
  if (nuevo.estado === "rechazada") await reabrir(s, y);
  // Última nómina: si la persona ya tiene el contrato cerrado, lo que se aprueba ahora se envía de inmediato, sin límite.
  if (nuevo.estado === "aprobada") {
    const { data: pe } = await db().from("sil_personas").select("baja_en").eq("dip", s.dip).maybeSingle();
    if ((pe as any)?.baja_en && !remisionLista()) await remitirPendientes({ actor: y.dip, mes: await mesNomina(), hasta: "9999-12", solo: s.dip });
  }
  return { solicitud: up };
});
