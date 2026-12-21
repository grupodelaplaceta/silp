// Reglas del SILP, sin dependencias: se prueban solas.
export const DEPARTAMENTOS = [
  { slug: "presidencia", nombre: "Presidencia" },
  { slug: "junta", nombre: "Junta en general" },
  { slug: "juventud", nombre: "Juventud" },
  { slug: "infancia", nombre: "Infancia" },
  { slug: "educacion", nombre: "Educación" },
] as const;

export type Estado =
  | "sin_retribuir" // firme, pero fuera del límite mensual (modo «no remunerar»)
  | "pendiente" // esperando a presidencia
  | "en_plazo" // presidencia modificó o denegó: la persona puede aceptar o disputar
  | "en_disputa" // la persona disputó: presidencia decide por última vez
  | "aprobada" // firme, lista para nómina
  | "rechazada" // firme, sin retribución
  | "remitida"; // enviada a Placeta One

export type Accion =
  | { t: "aprobar" }
  | { t: "modificar"; pz: number }
  | { t: "denegar" }
  | { t: "aceptar" }
  | { t: "disputar" }
  | { t: "vencer" }
  | { t: "resolver"; pz: number } // pz 0 = mantener denegación
  | { t: "remitir" };

export interface Solicitud {
  estado: Estado;
  pz_propuesto: number;
  pz_decidido: number | null;
  disputa_hasta: string | null;
}

export const PZ_MAX = 100000;

export function pzValido(n: unknown): n is number {
  return typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= PZ_MAX;
}

export function sumarDias(desde: Date, dias: number): string {
  return new Date(desde.getTime() + dias * 86400000).toISOString();
}

/** Devuelve la solicitud nueva o lanza Error con el motivo. */
export function transicion(s: Solicitud, a: Accion, ahora: Date, dias = 7): Solicitud {
  const mal = (m: string): never => {
    throw new Error(m);
  };
  const pasa = (e: Estado, pz: number | null, hasta: string | null): Solicitud => ({
    estado: e,
    pz_propuesto: s.pz_propuesto,
    pz_decidido: pz,
    disputa_hasta: hasta,
  });
  switch (s.estado) {
    case "pendiente":
      if (a.t === "aprobar") return pasa("aprobada", s.pz_propuesto, null);
      if (a.t === "modificar") {
        if (!pzValido(a.pz)) mal("Importe no válido");
        if (a.pz === s.pz_propuesto) mal("Si no cambia el importe, usa aprobar");
        return pasa("en_plazo", a.pz, sumarDias(ahora, dias));
      }
      if (a.t === "denegar") return pasa("en_plazo", 0, sumarDias(ahora, dias));
      return mal("Acción no permitida en una solicitud pendiente");
    case "en_plazo": {
      const pz = s.pz_decidido ?? 0;
      const firme = pz > 0 ? "aprobada" : "rechazada";
      if (a.t === "aceptar") return pasa(firme, pz, null);
      if (a.t === "disputar") {
        if (s.disputa_hasta && ahora > new Date(s.disputa_hasta)) mal("El plazo de disputa ha terminado");
        return pasa("en_disputa", pz, null);
      }
      if (a.t === "vencer") {
        if (!s.disputa_hasta || ahora <= new Date(s.disputa_hasta)) mal("El plazo sigue abierto");
        return pasa(firme, pz, null);
      }
      return mal("Acción no permitida durante el plazo");
    }
    case "en_disputa":
      if (a.t === "resolver") {
        if (!pzValido(a.pz)) mal("Importe no válido");
        return pasa(a.pz > 0 ? "aprobada" : "rechazada", a.pz, null);
      }
      return mal("Solo presidencia puede resolver una disputa");
    case "aprobada":
      if (a.t === "remitir") return pasa("remitida", s.pz_decidido, null);
      return mal("Ya es firme");
    default:
      return mal("Solicitud cerrada");
  }
}

/** Mes de nómina (AAAA-MM, hora de Madrid) al que cuenta una fecha. */
export function periodo(d: Date): string {
  const p = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit" }).format(d);
  return p.slice(0, 7);
}

/** Referencia idempotente para Placeta One. */
export const referenciaExterna = (id: string) => `sil:${id}`;

export function mesSiguiente(p: string): string {
  const [a, m] = p.split("-").map(Number);
  return m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, "0")}`;
}
/** Nómina a la que entra un complemento que queda firme en `d`: la del mes si su cierre aún no se hizo; si no, la siguiente (y así sucesivamente). */
export function periodoNomina(d: Date, cerrados: Set<string>): string {
  let p = periodo(d);
  while (cerrados.has(p)) p = mesSiguiente(p);
  return p;
}

// ---- Límite mensual y descuento por agente ----
export type ModoLimite = "diferir" | "bloquear" | "no_remunerar";
export const MODOS_LIMITE: ModoLimite[] = ["diferir", "bloquear", "no_remunerar"];

/** Importe que realmente se retribuye: el decidido menos el descuento (p. ej. 75 % si lo hizo un agente de IA). */
export function importeNeto(pz: number, descuentoPct: number): number {
  return Math.round((pz * (100 - descuentoPct)) / 100);
}

/** ¿Cabe `nuevo` bajo el límite, sabiendo lo ya comprometido? Sin límite, siempre. */
export function cabe(limite: number | null, comprometido: number, nuevo: number): boolean {
  return limite == null || comprometido + Math.max(nuevo, 1) <= limite;
}

export interface Pendiente { id: string; dip: string; restante: number }
export interface Reparto { id: string; pagar: number; resto: number }

/**
 * Reparte lo pendiente de cada persona bajo el límite del mes, en el orden dado.
 * `usado`: Pz ya enviados ese mes por persona. `sinLimite`: personas a las que no se aplica (baja de contrato).
 * Un complemento puede pagarse en parte; `resto` es lo que no cabe.
 */
export function repartirLimite(items: Pendiente[], limite: number | null, usado: Record<string, number>, sinLimite: Set<string> = new Set()): Reparto[] {
  const gastado = { ...usado };
  return items.map((it) => {
    const libre = limite == null || sinLimite.has(it.dip) ? Infinity : Math.max(0, limite - (gastado[it.dip] ?? 0));
    const pagar = Math.min(it.restante, libre);
    gastado[it.dip] = (gastado[it.dip] ?? 0) + pagar;
    return { id: it.id, pagar, resto: it.restante - pagar };
  });
}

/** Qué pasa con lo que no cabe: «no remunerar» lo pierde; «diferir» y «bloquear» lo pasan a la nómina siguiente. */
export const destinoResto = (m: ModoLimite): "diferir" | "descartar" => (m === "no_remunerar" ? "descartar" : "diferir");

export const referenciaParcial = (id: string, periodo: string) => `sil:${id}:${periodo}`;

// ---- Tareas conjuntas ----
/** Reparto por igual del 100 %; el resto de la división va a quien lleva la tarea. */
export function repartoIgual(dips: string[], lider: string): { dip: string; porcentaje: number }[] {
  const n = dips.length, base = Math.floor(100 / n), resto = 100 - base * n;
  return dips.map((dip) => ({ dip, porcentaje: base + (dip === lider ? resto : 0) }));
}
export const pzParticipante = (base: number, porcentaje: number) => Math.round((base * porcentaje) / 100);
