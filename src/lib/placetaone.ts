export function remisionLista(): string | null {
  if (process.env.SIL_VISTO_JURIDICO !== "si") return "Falta el visto bueno jurídico (art. 29 del convenio)";
  if (!process.env.PLACETAONE_API_KEY || !process.env.PLACETAONE_EMPRESA_ID) return "Falta configurar Placeta One (PLACETAONE_API_KEY y PLACETAONE_EMPRESA_ID)";
  if (!actor()) return "Falta PLACETAONE_ACTOR_DIP: el DIP de quien asigna los complementos en Placeta One (no puede ser quien emite la nómina)";
  return null;
}

const base0 = () => (process.env.PLACETAONE_URL || "https://one.laplaceta.org").replace(/\/$/, "");
const actor = () => process.env.PLACETAONE_ACTOR_DIP || process.env.SIL_PRESIDENTE || "";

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

/** Contratos de nómina de la empresa («Trabajadores y nóminas») con el DIP del trabajador, sus complementos y sus nóminas pagadas. */
export interface Contrato {
  contrato: string; persona: string | null; bruto: number; estado: string; proximo_pago: string; periodo_proximo: string;
  complementos: { periodo: string; concepto: string; importe: number; pagado: boolean }[];
  nominas: { fecha: string; periodo: string; bruto: number; complementos: number; neto: number }[];
}
export async function contratosNomina(): Promise<Contrato[]> {
  return (await empresaApi("nomina/contratos")).contratos ?? [];
}

/** Asigna a un contrato un complemento de actividad del mes `periodo`; lo paga la nómina siguiente. Idempotente por `ref`. */
export async function asignarComplementoContrato(a: { contrato: string; periodo: string; concepto: string; importe: number; ref: string; motivo: string }): Promise<string> {
  const j = await empresaApi(`nomina/contratos/${a.contrato}/complementos`, { method: "POST", body: {
    periodo: a.periodo, concepto: a.concepto.slice(0, 120), importe: a.importe, referencia_externa: a.ref, motivo: a.motivo.slice(0, 300), dip_actor: actor(),
  } });
  return String(j.complemento);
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
