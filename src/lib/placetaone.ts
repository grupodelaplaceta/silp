import { referenciaExterna } from "./dominio";

export function remisionLista(): string | null {
  if (process.env.SIL_VISTO_JURIDICO !== "si") return "Falta el visto bueno jurídico (art. 29 del convenio)";
  if (!process.env.PLACETAONE_API_KEY || !process.env.PLACETAONE_CIP) return "Falta configurar Placeta One";
  return null;
}

/** Registra el complemento de actividad. Idempotente: referencia_externa es única en Placeta One. */
export async function registrarComplemento(s: { id: string; dip: string; concepto: string; importe: number; ref?: string }) {
  const url = (process.env.PLACETAONE_URL || "https://one.laplaceta.org").replace(/\/$/, "");
  const ref = s.ref ?? referenciaExterna(s.id);
  const r = await fetch(`${url}/api/v1/bk/tareas`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": process.env.PLACETAONE_API_KEY! },
    body: JSON.stringify({ cip: process.env.PLACETAONE_CIP, dip: s.dip, concepto: s.concepto.slice(0, 200), importe: s.importe, referencia_externa: ref }),
  });
  const j: any = await r.json().catch(() => ({}));
  // 409/422 por referencia repetida = ya estaba registrada: se da por buena si el mensaje lo dice.
  const duplicada = !r.ok && /referencia|duplic|exist/i.test(String(j?.error ?? ""));
  if (!r.ok && !duplicada) throw new Error(`Placeta One: ${j?.error ?? r.status}`);
  return ref;
}

// ---- Lectura de nóminas (requiere el permiso nominas:read en la clave de Placeta One) ----
const base = () => (process.env.PLACETAONE_URL || "https://one.laplaceta.org").replace(/\/$/, "");
// Identificador de la entidad en Placeta One (el mismo que usa Nexe).
const empresa = () => process.env.PLACETAONE_EMPRESA_ID || "";
export const lecturaLista = () => !!process.env.PLACETAONE_API_KEY && !!empresa();

async function get(path: string): Promise<Response> {
  return fetch(`${base()}/api/v1/bk/empresas/${empresa()}/nomina/${path}`, { headers: { "x-api-key": process.env.PLACETAONE_API_KEY! }, cache: "no-store" });
}
export interface Concepto { persona: string; tipo: string; concepto: string; importe: number }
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
