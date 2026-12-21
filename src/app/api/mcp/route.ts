// Servidor MCP (HTTP sin estado, JSON-RPC) para que un agente de IA gestione TUS tareas.
// Se autentica con un token de agente (Bearer sil_…) y reutiliza la API del panel con los mismos permisos que tú.
// Un agente nunca puede aprobar/denegar, hacer el cierre ni gestionar personas.
const TOOLS = [
  { name: "listar_tareas", description: "Lista tus tareas (y las de tus departamentos) con estado, importe, fecha límite y fases.", inputSchema: { type: "object", properties: { departamento: { type: "string", description: "slug opcional: presidencia, junta, juventud, infancia, educacion" } } } },
  { name: "ver_tarea", description: "Detalle completo de una tarea: descripción, fases, subtareas, documentos e historial.", inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] } },
  { name: "listar_tipos", description: "Tipos de tarea disponibles, cada uno con su complemento fijo en Pz.", inputSchema: { type: "object", properties: {} } },
  { name: "mis_pz", description: "Tus solicitudes de retribución y su estado.", inputSchema: { type: "object", properties: {} } },
  { name: "crear_tarea", description: "Crea una tarea tuya. Con tipo_id el importe lo fija el tipo; si no, propón pz (tarea pequeña) o usa tipo_tarea=grande para dividirla en fases.", inputSchema: { type: "object", properties: { titulo: { type: "string" }, departamento: { type: "string", description: "slug" }, descripcion: { type: "string" }, tipo_tarea: { type: "string", enum: ["pequena", "grande"] }, pz: { type: "number" }, tipo_id: { type: "string" }, fecha_limite: { type: "string", description: "AAAA-MM-DD" } }, required: ["titulo", "departamento"] } },
  { name: "mover_tarea", description: "Cambia la columna de una tarea tuya.", inputSchema: { type: "object", properties: { id: { type: "string" }, columna: { type: "string", enum: ["por_hacer", "en_curso", "hecha"] } }, required: ["id", "columna"] } },
  { name: "editar_tarea", description: "Cambia la descripción y/o la fecha límite (AAAA-MM-DD o null) de una tarea tuya.", inputSchema: { type: "object", properties: { id: { type: "string" }, descripcion: { type: "string" }, fecha_limite: { type: ["string", "null"] } }, required: ["id"] } },
  { name: "anadir_fase", description: "Añade una fase con su importe propuesto a una tarea grande tuya.", inputSchema: { type: "object", properties: { id: { type: "string" }, titulo: { type: "string" }, documentacion: { type: "string" }, pz: { type: "number" } }, required: ["id", "titulo", "pz"] } },
  { name: "anadir_subtarea", description: "Añade una subtarea.", inputSchema: { type: "object", properties: { id: { type: "string" }, titulo: { type: "string" }, asignado_dip: { type: "string" } }, required: ["id", "titulo"] } },
  { name: "anadir_documento", description: "Adjunta un enlace https a una tarea.", inputSchema: { type: "object", properties: { id: { type: "string" }, titulo: { type: "string" }, url: { type: "string" } }, required: ["id", "titulo", "url"] } },
  { name: "enviar_a_revision", description: "Envía a presidencia una tarea pequeña terminada o una fase. Presidencia decide; tú no.", inputSchema: { type: "object", properties: { id: { type: "string" }, fase_id: { type: "string" }, evidencia: { type: "string" } }, required: ["id"] } },
];

export async function POST(req: Request) {
  const auth = req.headers.get("authorization") ?? "";
  const base = new URL(req.url).origin;
  const call = async (path: string, method = "GET", body?: unknown) => {
    const r = await fetch(base + path, { method, headers: { authorization: auth, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    const j: any = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error ?? `Error ${r.status}`);
    return j;
  };
  let m: any;
  try { m = await req.json(); } catch { return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "JSON no válido" } }, { status: 400 }); }
  const ok = (result: unknown) => Response.json({ jsonrpc: "2.0", id: m.id, result });
  const fail = (code: number, message: string) => Response.json({ jsonrpc: "2.0", id: m.id, error: { code, message } });

  if (!auth.startsWith("Bearer sil_")) return Response.json({ error: "Falta el token de agente" }, { status: 401, headers: { "www-authenticate": "Bearer" } });
  if (m.method === "initialize") return ok({ protocolVersion: "2025-03-26", capabilities: { tools: {} }, serverInfo: { name: "silp-la-placeta", version: "0.1.0" }, instructions: "Gestionas las tareas de la persona que te conectó, con sus mismos permisos. No puedes aprobar importes ni tocar la nómina." });
  if (m.method?.startsWith("notifications/")) return new Response(null, { status: 202 });
  if (m.method === "ping") return ok({});
  if (m.method === "tools/list") return ok({ tools: TOOLS });
  if (m.method !== "tools/call") return fail(-32601, "Método no soportado");

  const a = m.params?.arguments ?? {};
  const texto = (x: unknown) => ok({ content: [{ type: "text", text: typeof x === "string" ? x : JSON.stringify(x, null, 1) }] });
  try {
    switch (m.params?.name) {
      case "listar_tareas": {
        const { tareas } = await call("/api/tareas" + (a.departamento ? `?dep=${encodeURIComponent(a.departamento)}` : ""));
        return texto(tareas.map((t: any) => ({ id: t.id, titulo: t.titulo, departamento: t.sil_departamentos.slug, columna: t.columna, tipo: t.tipo, pz: t.pz_fijo ?? t.pz_propuesto, fecha_limite: t.fecha_limite, asignado_dip: t.asignado_dip, fases: t.sil_fases.length })));
      }
      case "ver_tarea": { const { tareas } = await call("/api/tareas"); const t = tareas.find((x: any) => x.id === a.id); if (!t) throw new Error("No existe o no tienes acceso"); return texto(t); }
      case "listar_tipos": return texto((await call("/api/tipos")).tipos);
      case "mis_pz": return texto((await call("/api/solicitudes")).solicitudes.map((s: any) => ({ id: s.id, tarea: s.sil_tareas.titulo, fase: s.sil_fases?.titulo, estado: s.estado, pz_propuesto: s.pz_propuesto, pz_decidido: s.pz_decidido, descuento_agente_pct: s.descuento_pct, pz_final: Math.round(((s.pz_decidido ?? s.pz_propuesto) * (100 - (s.descuento_pct ?? 0))) / 100), disputa_hasta: s.disputa_hasta })));
      case "crear_tarea": {
        const yo = await call("/api/yo");
        const dep = yo.departamentos.find((d: any) => d.slug === a.departamento);
        if (!dep) throw new Error("Departamento desconocido");
        return texto(await call("/api/tareas", "POST", { titulo: a.titulo, departamento_id: dep.id, descripcion: a.descripcion, tipo: a.tipo_tarea ?? "pequena", pz: a.pz, tipo_id: a.tipo_id, fecha_limite: a.fecha_limite, origen: "autoasignada" }));
      }
      case "mover_tarea": return texto(await call(`/api/tareas/${a.id}`, "PATCH", { columna: a.columna }));
      case "editar_tarea": {
        if (a.descripcion !== undefined) await call(`/api/tareas/${a.id}`, "PATCH", { descripcion: a.descripcion });
        if ("fecha_limite" in a) await call(`/api/tareas/${a.id}`, "PATCH", { fecha_limite: a.fecha_limite });
        return texto("Hecho");
      }
      case "anadir_fase": return texto(await call(`/api/tareas/${a.id}`, "POST", { titulo: a.titulo, documentacion: a.documentacion, pz: a.pz }));
      case "anadir_subtarea": return texto(await call(`/api/tareas/${a.id}`, "POST", { kind: "subtarea", titulo: a.titulo, asignado_dip: a.asignado_dip }));
      case "anadir_documento": return texto(await call(`/api/tareas/${a.id}`, "POST", { kind: "adjunto", titulo: a.titulo, url: a.url }));
      case "enviar_a_revision": return texto(await call("/api/solicitudes", "POST", { tarea_id: a.id, fase_id: a.fase_id, evidencia: a.evidencia }));
      default: return fail(-32602, "Herramienta desconocida");
    }
  } catch (e: any) {
    return ok({ isError: true, content: [{ type: "text", text: e.message }] });
  }
}
export const GET = () => new Response("SILP MCP: usa POST con JSON-RPC", { status: 405 });
