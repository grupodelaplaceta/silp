/** Reglas de Auditoría > Correo electrónico. Funciones puras (ver correo.test.ts). */
export const CAMPOS = ["p0", "p1", "p2", "p3", "codigos_alta", "pico_24h", "tope_aplicado", "en_cola", "fallidos", "bloqueos", "fuera_de_tramo"] as const;
export type Cifras = Record<(typeof CAMPOS)[number], number>;
export type Estado = "correcto" | "aviso" | "incidencia";
export const TOPE_CODIGOS = 300;
export const DIAS_VENTANA = 35;

/** Día natural en Madrid (AAAA-MM-DD). */
export const diaMadrid = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(d);
export const sumarDias = (dia: string, n: number) => new Date(Date.parse(dia + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);

/** Acepta solo las cifras previstas: cualquier otro campo se rechaza para que no entren datos personales. */
export function validar(body: unknown, hoy = diaMadrid()): { dia: string; cifras: Cifras } {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("Cuerpo no válido");
  const b = body as Record<string, unknown>;
  const sobra = Object.keys(b).filter((k) => k !== "dia" && !(CAMPOS as readonly string[]).includes(k));
  if (sobra.length) throw new Error("Campos no admitidos: " + sobra.join(", ").slice(0, 100));
  const dia = String(b.dia ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia) || sumarDias(dia, 0) !== dia) throw new Error("Día no válido");
  if (dia >= hoy) throw new Error("Solo se registran días ya terminados");
  if (dia < sumarDias(hoy, -DIAS_VENTANA)) throw new Error(`Solo se admiten los últimos ${DIAS_VENTANA} días`);
  const cifras = {} as Cifras;
  for (const k of CAMPOS) {
    const n = b[k];
    if (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > 1_000_000) throw new Error(`«${k}» debe ser un entero entre 0 y 1000000`);
    cifras[k] = n;
  }
  if (cifras.codigos_alta > cifras.p0) throw new Error("Los códigos de alta forman parte de P0");
  return { dia, cifras };
}

export const enviados = (c: Pick<Cifras, "p0" | "p1" | "p2" | "p3">) => c.p0 + c.p1 + c.p2 + c.p3;

/** `tope` es el aprobado en SILP, no el que declara la plataforma. */
export function evaluar(c: Cifras, tope: number): { estado: Estado; motivos: string[] } {
  const maximo = Math.max(c.pico_24h, enviados(c));
  const graves: string[] = [], avisos: string[] = [];
  if (maximo > tope) graves.push(`Supera el tope de ${tope}`);
  if (c.tope_aplicado > tope) graves.push(`La plataforma aplica un tope de ${c.tope_aplicado}, mayor que el aprobado (${tope})`);
  if (c.bloqueos > 0) graves.push("Google bloqueó el envío");
  if (c.fuera_de_tramo > 0) graves.push(`${c.fuera_de_tramo} envíos fuera de su tramo`);
  if (c.codigos_alta > TOPE_CODIGOS) graves.push(`Más de ${TOPE_CODIGOS} códigos de alta`);
  if (maximo <= tope && maximo > tope * 0.7) avisos.push("Supera el 70 % del tope");
  if (c.en_cola > 0) avisos.push(`${c.en_cola} correos aplazados`);
  if (c.fallidos > 0) avisos.push(`${c.fallidos} correos fallidos`);
  return graves.length ? { estado: "incidencia", motivos: [...graves, ...avisos] } : { estado: avisos.length ? "aviso" : "correcto", motivos: avisos };
}

/** Días terminados, desde `desde` (máximo la ventana), sin registro. */
export function diasSinRegistro(desde: string | null, recibidos: Iterable<string>, hoy = diaMadrid()): string[] {
  if (!desde) return [];
  const hay = new Set(recibidos), min = sumarDias(hoy, -DIAS_VENTANA), out: string[] = [];
  for (let d = desde > min ? desde : min; d < hoy; d = sumarDias(d, 1)) if (!hay.has(d)) out.push(d);
  return out;
}

export type Fila = Cifras & { plataforma: string; dia: string; estado: Estado; firmado_en: string | null };

/** Estadísticas de los últimos `n` días terminados. `faltan`: días sin registro (plataforma y día). */
export function resumen(filas: Fila[], faltan: { plataforma: string; dia: string }[], n: number, hoy = diaMadrid()) {
  const desde = sumarDias(hoy, -n);
  const f = filas.filter((r) => r.dia >= desde && r.dia < hoy);
  const sin = faltan.filter((r) => r.dia >= desde && r.dia < hoy).length;
  const dias = Array.from({ length: n }, (_, i) => {
    const dia = sumarDias(desde, i), del = f.filter((r) => r.dia === dia);
    const s = (k: "p0" | "p1" | "p2" | "p3") => del.reduce((t, r) => t + r[k], 0);
    return { dia, p0: s("p0"), p1: s("p1"), p2: s("p2"), p3: s("p3"), registros: del.length };
  });
  const esperados = f.length + sin;
  const bien = f.filter((r) => r.estado !== "incidencia").length;
  return {
    dias, sinRegistro: sin,
    total: f.reduce((t, r) => t + enviados(r), 0),
    fallidos: f.reduce((t, r) => t + r.fallidos, 0),
    codigos: f.reduce((t, r) => t + r.codigos_alta, 0),
    pico: f.reduce((t, r) => Math.max(t, r.pico_24h, enviados(r)), 0),
    sinIncidencia: esperados ? Math.floor((bien / esperados) * 100) : null,
  };
}
