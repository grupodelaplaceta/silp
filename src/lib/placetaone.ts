import { referenciaExterna } from "./dominio";

export function remisionLista(): string | null {
  if (process.env.SIL_VISTO_JURIDICO !== "si") return "Falta el visto bueno jurídico (art. 29 del convenio)";
  if (!process.env.PLACETAONE_API_KEY || !process.env.PLACETAONE_CIP) return "Falta configurar Placeta One";
  return null;
}

/** Registra el complemento de actividad. Idempotente: referencia_externa es única en Placeta One. */
export async function registrarComplemento(s: { id: string; dip: string; concepto: string; importe: number }) {
  const url = (process.env.PLACETAONE_URL || "https://one.laplaceta.org").replace(/\/$/, "");
  const ref = referenciaExterna(s.id);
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
