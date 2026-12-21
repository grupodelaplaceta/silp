export function remisionLista(): string | null {
  if (process.env.SIL_VISTO_JURIDICO !== "si") return "Falta el visto bueno jurídico (art. 29 del convenio)";
  if (!process.env.PLACETAONE_API_KEY || !process.env.PLACETAONE_EMPRESA_ID) return "Falta configurar Placeta One (PLACETAONE_API_KEY y PLACETAONE_EMPRESA_ID)";
  if (!actor()) return "Falta PLACETAONE_ACTOR_DIP: el DIP de quien asigna los complementos en Placeta One (no puede ser quien emite la nómina)";
  return null;
}

const base0 = () => (process.env.PLACETAONE_URL || "https://one.laplaceta.org").replace(/\/$/, "");
const actor = () => process.env.PLACETAONE_ACTOR_DIP || process.env.SIL_PRESIDENTE || "";
const CODIGO = "SILP-ACT";

async function empresaApi(path: string, init?: { method: string; body: unknown }): Promise<any> {
  const r = await fetch(`${base0()}/api/v1/bk/empresas/${process.env.PLACETAONE_EMPRESA_ID}/${path}`, {
    method: init?.method ?? "GET", cache: "no-store",
    headers: { "content-type": "application/json", "x-api-key": process.env.PLACETAONE_API_KEY! },
    body: init ? JSON.stringify(init.body) : undefined,
  });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Placeta One: ${j?.error ?? r.status}`);
  return j;
}

/** Complemento «Actividad SILP» del catálogo de la entidad; se crea la primera vez. */
export async function asegurarComplemento(): Promise<string> {
  const j = await empresaApi("complementos");
  const c = (j.complementos ?? []).find((x: any) => String(x.codigo).toUpperCase() === CODIGO);
  if (c) { if (c.activo === false) throw new Error("El complemento SILP-ACT está inactivo en Placeta One"); return c.id; }
  const n = await empresaApi("complementos", { method: "POST", body: { codigo: CODIGO, nombre: "Actividad SILP", tipo: "variable", dip_actor: actor() } });
  return n.complemento;
}

/** Asigna el complemento a un contrato de nómina durante un mes. Placeta One lo suma al emitir esa nómina. */
export async function asignarComplemento(a: { retribucion: string; complemento: string; importe: number; mes: string; motivo: string }): Promise<string> {
  const [y, m] = a.mes.split("-").map(Number);
  const hasta = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  const j = await empresaApi("complementos/asignaciones", { method: "POST", body: {
    retribucion: a.retribucion, complemento: a.complemento, importe: a.importe, desde: `${a.mes}-01`, hasta,
    motivo: a.motivo.slice(0, 300), dip_actor: actor(),
  } });
  return String(j.asignacion);
}

// ---- Lectura de nóminas (requiere el permiso nominas:read en la clave de Placeta One) ----
const base = () => (process.env.PLACETAONE_URL || "https://one.laplaceta.org").replace(/\/$/, "");
// Identificador de la entidad en Placeta One (el mismo que usa Nexe).
const empresa = () => process.env.PLACETAONE_EMPRESA_ID || "";
export const lecturaLista = () => !!process.env.PLACETAONE_API_KEY && !!empresa();

async function get(path: string): Promise<Response> {
  return fetch(`${base()}/api/v1/bk/empresas/${empresa()}/nomina/${path}`, { headers: { "x-api-key": process.env.PLACETAONE_API_KEY! }, cache: "no-store" });
}
export interface Concepto { persona: string; tipo: string; concepto: string; importe: number; retribucion?: string }
export interface Recibo { persona: string; tipo: string; concepto: string; importe: number; tx: string }

export async function conceptosPeriodo(periodo: string): Promise<Concepto[]> {
  const r = await get(`conceptos?periodo=${encodeURIComponent(periodo)}`);
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Placeta One: ${j?.error ?? r.status}`);
  return j.conceptos ?? [];
}
export async function recibosPeriodo(periodo: string): Promise<Recibo[]> {
  const r = await get(`recibos?periodo=${encodeURIComponent(periodo)}`);
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Placeta One: ${j?.error ?? r.status}`);
  return j.recibos ?? [];
}
export async function reciboPdf(periodo: string, dip: string): Promise<Response> {
  return get(`recibos?periodo=${encodeURIComponent(periodo)}&dip=${encodeURIComponent(dip)}&formato=pdf`);
}
