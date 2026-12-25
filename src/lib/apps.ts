export type ControlApp = { version_minima: number; version_ultima: number; url: string; mensaje: string };

/** Valida lo que se publica: una versión mínima sin enlace o por encima de la publicada dejaría a todo el mundo fuera. */
export function validarControl(b: any): ControlApp {
  const num = (v: unknown, n: string) => {
    const x = Number(v);
    if (!Number.isInteger(x) || x < 0 || x > 2_000_000_000) throw new Error(`${n}: escribe un número de versión (0 o más)`);
    return x;
  };
  const c = { version_minima: num(b?.version_minima, "Versión mínima"), version_ultima: num(b?.version_ultima, "Última versión"), url: String(b?.url ?? "").trim(), mensaje: String(b?.mensaje ?? "").trim() };
  if (c.version_minima > c.version_ultima) throw new Error("La versión mínima no puede ser mayor que la última publicada");
  if (c.url && !/^https:\/\/[^\s]+$/.test(c.url)) throw new Error("El enlace debe empezar por https://");
  if (c.version_ultima > 0 && !c.url) throw new Error("Falta el enlace de descarga");
  if (c.mensaje.length > 500) throw new Error("El mensaje admite 500 caracteres");
  return c;
}
