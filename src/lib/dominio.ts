// Reglas del SILP, sin dependencias: se prueban solas.
export const DEPARTAMENTOS = [
  { slug: "presidencia", nombre: "Presidencia" },
  { slug: "junta", nombre: "Junta en general" },
  { slug: "juventud", nombre: "Juventud" },
  { slug: "infancia", nombre: "Infancia" },
  { slug: "educacion", nombre: "Educación" },
] as const;

export type Estado =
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
