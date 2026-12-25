"use client";
import { Correo } from "./correo";
import { ControlApps } from "./apps";
import { auth } from "@/lib/cliente";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type Dep = { id: string; slug: string; nombre: string };
type Yo = { dip: string; nombre: string; presidencia: boolean; membresias: { departamento_id: string; slug: string; rol: string }[] };
type Sol = any; type Tarea = any; type Persona = { dip: string; nombre: string };

/** Tarea pequeña enviada y validada por presidencia: se cierra y sale del tablero. Si se deniega, reaparece. */
function cerrada(t: any): boolean {
  if (t.tipo !== "pequena") return false;
  const req: string[] = (t.sil_participantes ?? []).length ? t.sil_participantes.map((p: any) => p.dip) : t.asignado_dip ? [t.asignado_dip] : [];
  if (!req.length) return false;
  return req.every((dip) => {
    const u = (t.sil_solicitudes ?? []).filter((s: any) => s.dip === dip && !s.fase_id).sort((a: any, b: any) => String(b.creada_en).localeCompare(String(a.creada_en)))[0];
    return !!u && ["aprobada", "remitida", "sin_retribuir"].includes(u.estado);
  });
}

const COLS = [["por_hacer", "Por hacer"], ["en_curso", "En curso"], ["hecha", "Hecha"]] as const;
const ESTADO: Record<string, [string, string]> = {
  pendiente: ["En revisión", ""], en_plazo: ["Plazo de disputa", "warn"], en_disputa: ["En disputa", "warn"],
  aprobada: ["Aprobada", "ok"], rechazada: ["Denegada", "bad"], remitida: ["En tu nómina", "ok"], sin_retribuir: ["Fuera del límite", "bad"],
};
const AREAS = [["tablero", "Tablero", "board"], ["proyectos", "Proyectos", "flag"], ["equipo", "Equipo", "users"]] as const;

async function api(url: string, method = "GET", body?: unknown) {
  const { data: ses } = await auth().getSession();
  const r = await fetch(url, { method, headers: { "content-type": "application/json", ...(ses.session ? { authorization: `Bearer ${ses.session.access_token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "Error");
  return j;
}
let cfgCache: { descuento_agente_pct: number } | null = null;
function useDescuento(): number {
  const [d, setD] = useState<number>(cfgCache?.descuento_agente_pct ?? 75);
  useEffect(() => { if (!cfgCache) api("/api/config").then((c) => { cfgCache = c; setD(c.descuento_agente_pct); }).catch(() => {}); }, []);
  return d;
}
const neto = (n: number | null | undefined, d: number) => (n == null ? null : Math.round((n * (100 - d)) / 100));
/** Importe final que se retribuye: el decidido (o propuesto) menos el descuento por agente. */
const finalPz = (s: any) => neto(s.pz_decidido ?? s.pz_propuesto, s.descuento_pct ?? 0) ?? 0;
const pz = (n: number | null | undefined) => <span className="pz">{n ?? "—"} Pz</span>;
const fecha = (s: string) => new Date(s).toLocaleDateString("es-ES", { day: "numeric", month: "short" });
const ini = (n: string) => n.split(" ").map((x) => x[0]).slice(0, 2).join("").toUpperCase();
const useHash = () => {
  const [h, setH] = useState("");
  useEffect(() => { const f = () => setH(location.hash.slice(1)); f(); addEventListener("hashchange", f); return () => removeEventListener("hashchange", f); }, []);
  return h;
};
const dias = (f: string) => Math.ceil((new Date(f + "T23:59:59").getTime() - Date.now()) / 86400000);
function Limite({ t }: { t: Tarea }) {
  if (!t.fecha_limite || t.columna === "hecha") return null;
  const d = dias(t.fecha_limite);
  return <span className={"chip " + (d < 0 ? "bad" : d <= 3 ? "warn" : "")}>{d < 0 ? `Venció ${fecha(t.fecha_limite + "T12:00:00")}` : d === 0 ? "Vence hoy" : `Límite ${fecha(t.fecha_limite + "T12:00:00")}`}</span>;
}
const ir = (h: string) => { location.hash = h; };
/** Áreas propias de un departamento, además de las comunes. */
const EXTRA: Record<string, readonly (readonly [string, string, string])[]> = { innovacion: [["aplicaciones", "Control de aplicaciones", "key"]] };
const areasDe = (slug: string) => [...AREAS, ...(EXTRA[slug] ?? [])];

export default function App() {
  const hash = useHash();
  const [yo, setYo] = useState<Yo | null>(null);
  const [deps, setDeps] = useState<Dep[]>([]);
  const [gente, setGente] = useState<Persona[]>([]);
  const [tareas, setTareas] = useState<Tarea[]>([]);
  const [sols, setSols] = useState<Sol[]>([]);
  const [err, setErr] = useState("");
  const [fatal, setFatal] = useState("");
  const [login, setLogin] = useState(false);
  const [pw, setPw] = useState(false);
  const [menu, setMenu] = useState(false);
  const [nueva, setNueva] = useState(false);

  const cargar = useCallback(async () => {
    try {
      const [t, s, g] = await Promise.all([api("/api/tareas"), api("/api/solicitudes"), api("/api/equipo")]);
      setTareas(t.tareas); setSols(s.solicitudes); setGente(g.personas);
    } catch (e: any) { setErr(e.message); }
  }, []);
  const entrar = useCallback(() => {
    api("/api/yo").then((j) => { setLogin(false); setYo(j.yo); setDeps(j.departamentos); cargar(); })
      .catch((e) => { if (/Inicia sesión/.test(e.message)) setLogin(true); else setFatal(e.message); });
  }, [cargar]);
  useEffect(() => { entrar(); }, [entrar]);
  useEffect(() => { setMenu(false); window.scrollTo(0, 0); }, [hash]);
  const run = async (f: () => Promise<unknown>) => { setErr(""); try { await f(); await cargar(); } catch (e: any) { setErr(e.message); } };
  const nombre = useCallback((dip?: string | null) => gente.find((p) => p.dip === dip)?.nombre ?? (dip ? dip : "Sin asignar"), [gente]);

  if (login) return <Login onOk={entrar} />;
  if (fatal) return <main className="main"><div className="hero"><h1>SILP</h1><p>{fatal}</p><p><button className="btn" onClick={async () => { await auth().signOut(); location.reload(); }}>Cerrar sesión</button></p></div></main>;
  if (!yo) return <main className="main"><p className="muted">Cargando…</p></main>;

  const esInnovacion = yo.membresias.some((m) => m.slug === "innovacion"); // auditoría
  const pendientes = sols.filter((s) => s.estado === "pendiente" || s.estado === "en_disputa").length;
  const visibles = deps.filter((d) => yo.presidencia || yo.membresias.some((m) => m.departamento_id === d.id));
  const [v, a, b] = (hash || "tablero").split("/");

  const abiertas = tareas.filter((t) => !cerrada(t));
  const cerradas = tareas.filter(cerrada);
  const ctx = { yo, deps, tareas: abiertas, sols, gente, nombre, run, setErr };

  let titulo = "Mi tablero", vista: React.ReactNode;
  if (v === "t") { const t = tareas.find((x) => x.id === a); titulo = t?.titulo ?? "Tarea"; vista = t ? <Detalle key={t.id} t={t} {...ctx} tareas={tareas} /> : <div className="vacio">Esta tarea no existe o no tienes acceso.</div>; }
  else if (v === "d") {
    const d = deps.find((x) => x.slug === a);
    titulo = d?.nombre ?? "";
    vista = !d ? null
      : d.slug === "innovacion" && b === "aplicaciones" && (yo.presidencia || esInnovacion)
        ? <><Cab t="Control de aplicaciones" p="Actualizaciones y versiones bloqueadas de las apps móviles." /><ControlApps api={api} setErr={setErr} /></>
        : <DepVista d={d} area={b || "tablero"} {...ctx} />;
  }
  else if (v === "cerradas") { titulo = "Cerradas"; vista = <Cerradas ts={cerradas} yo={yo} nombre={nombre} sols={sols} />; }
  else if (v === "pz") { titulo = "Mis Pz"; vista = <><Cab t="Mis Pz" p="Lo que has enviado y en qué estado está." /><MisPz sols={sols.filter((s) => s.dip === yo.dip)} run={run} /></>; }
  else if (v === "nomina") { titulo = "Nómina"; vista = <Nomina yo={yo} setErr={setErr} />; }
  else if (v === "agentes") { titulo = "Agentes de IA"; vista = <Agentes setErr={setErr} />; }
  else if (v === "tipos" && yo.presidencia) { titulo = "Tipos de tarea"; vista = <Tipos deps={deps} setErr={setErr} />; }
  else if (v === "revision" && yo.presidencia) { titulo = "Revisión"; vista = <Revision sols={sols} run={run} />; }
  else if (v === "personas" && yo.presidencia) { titulo = "Personas"; vista = <Personas deps={deps} run={run} setErr={setErr} />; }
  else if (v === "destinos" && yo.presidencia) { titulo = "Nómina de destino"; vista = <DestinosPagina setErr={setErr} />; }
  else if (v === "cierre" && yo.presidencia) { titulo = "Cierre"; vista = <Cierre run={run} setErr={setErr} />; }
  else if (v === "auditoria" && a === "correo" && (yo.presidencia || esInnovacion)) { titulo = "Correo electrónico"; vista = <Correo api={api} gente={gente} setErr={setErr} />; }
  else vista = <MiTablero {...ctx} />;

  const activo = (h: string) => (hash || "tablero") === h ? "page" : undefined;
  const depDe = v === "d" ? deps.find((x) => x.slug === a) : v === "t" ? (() => { const t = tareas.find((x) => x.id === a); return t ? deps.find((x) => x.slug === t.sil_departamentos.slug) : undefined; })() : undefined;
  const migas: { t: string; h?: string }[] = [{ t: "SILP", h: "tablero" }];
  if (v === "d" && depDe) migas.push({ t: depDe.nombre, h: `d/${depDe.slug}/tablero` }, { t: areasDe(depDe.slug).find((x) => x[0] === (b || "tablero"))?.[1] ?? "Tablero" });
  else if (v === "t") { if (depDe) migas.push({ t: depDe.nombre, h: `d/${depDe.slug}/tablero` }); migas.push({ t: titulo }); }
  else if (v === "auditoria") migas.push({ t: "Auditoría" }, { t: titulo });
  else migas.push({ t: titulo });
  return (
    <div className="shell">
      <aside className={"side" + (menu ? " abierto" : "")}>
        <a className="marca" href="#tablero">
          <img src="/img/sello.png" alt="" />
          <span><b>SILP</b><small>Grupo de La Placeta · Plan 2027</small></span>
        </a>
        <nav className="nav" aria-label="Secciones">
          <p className="grp">Mi espacio</p>
          <button aria-current={activo("tablero")} onClick={() => ir("tablero")}><Ico n="board" />Mi tablero</button>
          <button aria-current={activo("cerradas")} onClick={() => ir("cerradas")}><Ico n="doc" />Cerradas{cerradas.length > 0 && <span className="chip" style={{ marginLeft: "auto" }}>{cerradas.length}</span>}</button>
          <button aria-current={activo("pz")} onClick={() => ir("pz")}><Ico n="coin" />Mis Pz</button>
          <button aria-current={activo("nomina")} onClick={() => ir("nomina")}><Ico n="doc" />Nómina</button>
          <button aria-current={activo("agentes")} onClick={() => ir("agentes")}><Ico n="bot" />Agentes de IA</button>
          <p className="grp">Departamentos</p>
          {visibles.map((d) => {
            const dentro = hash === `d/${d.slug}` || hash.startsWith(`d/${d.slug}/`) || depDe?.id === d.id;
            return (
              <div key={d.id} style={{ ["--dc" as any]: COLOR_DEP[d.slug] }}>
                <button className="dep" aria-expanded={dentro} onClick={() => ir(`d/${d.slug}/tablero`)}><i className="dot" />{d.nombre}<Ico n="chev" cls="chev" /></button>
                <div className="sub2w" data-open={dentro}><div className="sub2">{areasDe(d.slug).map(([k, n, ic]) => <button key={k} aria-current={hash === `d/${d.slug}/${k}` || (hash === `d/${d.slug}` && k === "tablero") ? "page" : undefined} onClick={() => ir(`d/${d.slug}/${k}`)} tabIndex={dentro ? 0 : -1}><Ico n={ic} />{n}</button>)}</div></div>
              </div>);
          })}
          {(yo.presidencia || esInnovacion) && <><p className="grp">Auditoría</p>
            <button aria-current={activo("auditoria/correo")} onClick={() => ir("auditoria/correo")}><Ico n="mail" />Correo electrónico</button></>}
          {yo.presidencia && <><p className="grp">Gestión de presidencia</p>
            <button aria-current={activo("revision")} onClick={() => ir("revision")}><Ico n="check" />Revisión{pendientes > 0 && <span className="n">{pendientes}</span>}</button>
            <button aria-current={activo("tipos")} onClick={() => ir("tipos")}><Ico n="tag" />Tipos de tarea</button>
            <button aria-current={activo("personas")} onClick={() => ir("personas")}><Ico n="users" />Personas</button>
            <button aria-current={activo("destinos")} onClick={() => ir("destinos")}><Ico n="coin" />Nómina de destino</button>
            <button aria-current={activo("cierre")} onClick={() => ir("cierre")}><Ico n="calendar" />Cierre de mes</button></>}
        </nav>
        <div className="yo"><span className="av">{ini(yo.nombre)}</span><span><b>{yo.nombre}</b>{yo.presidencia ? "Presidencia" : "Colaborador/a"}</span><button className="ibtn salir" title="Cambiar contraseña" aria-label="Cambiar contraseña" onClick={() => setPw(true)}><Ico n="key" /></button><button className="ibtn salir" style={{ marginLeft: 0 }} title="Cerrar sesión" aria-label="Cerrar sesión" onClick={async () => { await auth().signOut(); setYo(null); setTareas([]); setSols([]); setLogin(true); }}><Ico n="out" /></button></div>
      </aside>
      {menu && <div className="velo" onClick={() => setMenu(false)} />}
      <nav className="abajo" aria-label="Accesos rápidos">
        <button aria-current={activo("tablero")} onClick={() => ir("tablero")}><Ico n="board" />Tablero</button>
        <button aria-current={activo("pz")} onClick={() => ir("pz")}><Ico n="coin" />Mis Pz</button>
        <button className="mas" onClick={() => setNueva(true)}><i><Ico n="plus" /></i>Nueva</button>
        {yo.presidencia ? <button aria-current={activo("revision")} onClick={() => ir("revision")}><Ico n="check" />Revisión{pendientes > 0 && <span className="pip">{pendientes}</span>}</button>
          : esInnovacion ? <button aria-current={activo("auditoria/correo")} onClick={() => ir("auditoria/correo")}><Ico n="mail" />Correo</button>
          : <button aria-current={activo("nomina")} onClick={() => ir("nomina")}><Ico n="doc" />Nómina</button>}
        <button aria-expanded={menu} onClick={() => setMenu(true)}><Ico n="menu" />Menú</button>
      </nav>
      <div className="col-main">
        <header className="top">
          <button className="burger" aria-label="Menú" onClick={() => setMenu(true)}><Ico n="menu" /></button>
          <nav className="migas" aria-label="Ruta">{migas.map((m, i) => <span key={i}>{i > 0 && <span className="sep">/</span>}{m.h ? <a href={`#${m.h}`}>{m.t}</a> : <b>{m.t}</b>}</span>)}</nav>
          <Buscar tareas={tareas} />
          {yo.presidencia && <button className="ibtn" aria-label={`${pendientes} pendientes de revisión`} title="Pendientes de revisión" onClick={() => ir("revision")}><Ico n="bell" />{pendientes > 0 && <span className="pip">{pendientes}</span>}</button>}
          <button className="btn ac sm nuevo" onClick={() => setNueva(true)}><Ico n="plus" /><span>Nueva</span></button>
        </header>
        <main className="main">
          {err && <div className="err" role="alert">{err}</div>}
          <div className="vista" key={hash}>{vista}</div>
          {nueva && <NuevaTarea yo={yo} deps={deps} run={run} cerrar={() => setNueva(false)} />}
          {pw && <CambiarPw cerrar={() => setPw(false)} />}
        </main>
      </div>
    </div>
  );
}

const COLOR_DEP: Record<string, string> = { presidencia: "#6a60e4", junta: "#0284c7", juventud: "#e2560f", infancia: "#c2870a", educacion: "#0d8f80", innovacion: "#b02bc4" };
const ICONOS: Record<string, string> = {
  mail: "M3 6h18v12H3zM3 7l9 7 9-7",
  board: "M4 5h4v14H4zM10 5h4v9h-4zM16 5h4v6h-4z", coin: "M12 3a9 9 0 100 18 9 9 0 000-18zm0 4v10m-2.5-7.5c0-1 1-1.5 2.5-1.5s2.5.6 2.5 1.6S13 11 12 11.2s-2.5.7-2.5 1.7S10.5 14.5 12 14.5s2.5-.5 2.5-1.5",
  bot: "M12 3v3m-6 4h12a2 2 0 012 2v6a2 2 0 01-2 2H6a2 2 0 01-2-2v-6a2 2 0 012-2zm3 4v1m6-1v1", chev: "M9 6l6 6-6 6",
  check: "M5 12l5 5L20 7", tag: "M3 12V4h8l10 10-8 8zM7.5 8.5h.01", users: "M8 11a3 3 0 100-6 3 3 0 000 6zm8 0a3 3 0 100-6 3 3 0 000 6zM2 20c0-3 3-5 6-5s6 2 6 5m2-5c3 0 6 2 6 5",
  calendar: "M4 6h16v14H4zM4 10h16M8 3v4m8-4v4", menu: "M4 7h16M4 12h16M4 17h16", bell: "M6 17V11a6 6 0 1112 0v6l2 2H4zm4 3a2 2 0 004 0",
  key: "M15 7a4 4 0 11-3.9 4.9L4 19v-3H1v-3h3l5.1-5.1A4 4 0 0115 7zm1 1h.01", doc: "M7 3h7l4 4v14H7zM14 3v5h4M10 13h5M10 17h5", out: "M9 4H5v16h4M16 8l4 4-4 4M20 12H9", plus: "M12 5v14M5 12h14", search: "M11 4a7 7 0 100 14 7 7 0 000-14zm9 16l-4-4", list: "M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01", flag: "M5 21V4m0 0h12l-2 4 2 4H5",
};
function Ico({ n, cls }: { n: string; cls?: string }) {
  return <svg className={"ico " + (cls ?? "")} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONOS[n]} /></svg>;
}
function Buscar({ tareas }: { tareas: Tarea[] }) {
  const [q, setQ] = useState(""); const [foco, setFoco] = useState(false);
  const r = q.trim().length < 2 ? [] : tareas.filter((t) => t.titulo.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 6);
  return (
    <div className="busca" onBlur={() => setTimeout(() => setFoco(false), 120)}>
      <Ico n="search" /><input placeholder="Buscar tarea…" aria-label="Buscar tarea" value={q} onFocus={() => setFoco(true)} onChange={(e) => setQ(e.target.value)} />
      {foco && q.trim().length >= 2 && <div className="res">{r.length ? r.map((t) => <a key={t.id} href={`#t/${t.id}`} onClick={() => setQ("")}><b>{t.titulo}</b><span className="muted">{t.sil_departamentos.nombre}</span></a>) : <span className="muted" style={{ padding: 10 }}>Sin resultados</span>}</div>}
    </div>
  );
}

const Cab = ({ t, p, children }: { t: string; p?: string; children?: React.ReactNode }) => (
  <div className="cab"><div><h1>{t}</h1>{p && <p className="muted" style={{ margin: "4px 0 0" }}>{p}</p>}</div><div className="row">{children}</div></div>
);

/* ---------- Tablero compacto ---------- */
function Tablero({ ts, nombre, mostrarDep }: { ts: Tarea[]; nombre: (d?: string | null) => string; mostrarDep?: boolean }) {
  const [col, setCol] = useState("por_hacer");
  const n = (k: string) => ts.filter((t) => t.columna === k).length;
  return (<>
    <div className="tabs colsel">{COLS.map(([k, t]) => <button key={k} className="tab" aria-pressed={col === k} onClick={() => setCol(k)}>{t} ({n(k)})</button>)}</div>
    <div className="board">
      {COLS.map(([k, t]) => (
        <section key={k} className={"col" + (col === k ? "" : " oculta")} aria-label={t}>
          <h3>{t}<span className="muted">{n(k)}</span></h3>
          <div className="colbody">
            {ts.filter((x) => x.columna === k).map((x) => <Mini key={x.id} t={x} nombre={nombre} mostrarDep={mostrarDep} />)}
            {n(k) === 0 && <p className="muted" style={{ textAlign: "center", margin: 12 }}>Vacío</p>}
          </div>
        </section>
      ))}
    </div>
  </>);
}
function progreso(t: Tarea) {
  const f = t.sil_fases ?? []; if (!f.length) return null;
  const h = f.filter((x: any) => t.sil_solicitudes.some((s: Sol) => s.fase_id === x.id && ["aprobada", "remitida"].includes(s.estado))).length;
  return { h, n: f.length };
}
function Cerradas({ ts, yo, nombre, sols }: any) {
  const lista = ts.filter((t: any) => yo.presidencia || t.asignado_dip === yo.dip || (t.sil_participantes ?? []).some((p: any) => p.dip === yo.dip));
  return (<>
    <Cab t="Cerradas" p="Tareas enviadas y validadas por presidencia. Si una se deniega, vuelve al tablero." />
    {lista.length === 0 && <div className="vacio">Todavía no hay tareas cerradas.</div>}
    <div className="listado">{lista.map((t: any) => {
      const ss = (t.sil_solicitudes ?? []).filter((s: any) => !s.fase_id && ["aprobada", "remitida", "sin_retribuir"].includes(s.estado));
      return <a className="fila" key={t.id} href={`#t/${t.id}`}>
        <span><b>{t.titulo}</b><br /><span className="muted">{t.sil_departamentos.nombre} · {nombre(t.asignado_dip)}{(t.sil_participantes ?? []).length > 1 ? ` y ${(t.sil_participantes.length - 1)} más` : ""}</span></span>
        <span style={{ textAlign: "right" }}>{pz(ss.reduce((a: number, s: any) => a + (s.pz_decidido ?? 0), 0))}<br /><span className="muted">{ss[0]?.decidida_en ? fecha(ss[0].decidida_en) : ""}</span></span>
      </a>; })}</div>
  </>);
}

function Mini({ t, nombre, mostrarDep }: { t: Tarea; nombre: (d?: string | null) => string; mostrarDep?: boolean }) {
  const p = progreso(t);
  const st = t.sil_solicitudes.find((s: Sol) => ["pendiente", "en_plazo", "en_disputa"].includes(s.estado));
  const desc = useDescuento();
  return (
    <a className="mini" href={`#t/${t.id}`}>
      <span className="mt">{t.titulo}</span>
      <span className="mm">
        {t.tipo === "pequena" ? pz(t.pz_fijo ?? t.pz_propuesto) : p ? <span className="prog" title={`${p.h} de ${p.n} fases`}><i style={{ width: `${(p.h / p.n) * 100}%` }} /></span> : <span className="chip">Sin fases</span>}
        {st && <span className={"chip " + ESTADO[st.estado][1]}>{ESTADO[st.estado][0]}</span>}
        <Limite t={t} />
        {(t as any).via_agente && <span className="chip warn" title={`Abierta o trabajada mediante un agente de IA: se retribuye con −${desc} %`}>Agente −{desc} %</span>}
        {mostrarDep && <span className="chip">{t.sil_departamentos.nombre}</span>}
        <span className="av" title={nombre(t.asignado_dip)}>{t.asignado_dip ? ini(nombre(t.asignado_dip)) : "·"}</span>
      </span>
    </a>
  );
}

function MiTablero({ yo, deps, tareas, sols, nombre, run }: any) {
  const [nueva, setNueva] = useState(false);
  const mias = tareas.filter((t: Tarea) => (t.asignado_dip === yo.dip || ((t as any).sil_participantes ?? []).some((p: any) => p.dip === yo.dip)));
  const libres = tareas.filter((t: Tarea) => !t.asignado_dip);
  const mes = new Date().toISOString().slice(0, 7);
  const firmes = sols.filter((s: Sol) => s.dip === yo.dip && ["aprobada", "remitida"].includes(s.estado) && (s.periodo ?? "") === mes).reduce((a: number, s: Sol) => a + (s.pz_decidido ?? 0), 0);
  const enRev = sols.filter((s: Sol) => s.dip === yo.dip && ["pendiente", "en_plazo", "en_disputa"].includes(s.estado)).length;
  return (<>
    <Cab t={`Hola, ${yo.nombre.split(" ")[0]}`} p="Tu tablero personal. Abre una tarea para ver todo su detalle."><button className="btn ac" onClick={() => setNueva(true)}>+ Nueva tarea</button></Cab>
    <div className="kpis">
      <div className="kpi"><span className="muted">Firme este mes</span><b>{firmes} Pz</b></div>
      <div className="kpi"><span className="muted">En revisión</span><b>{enRev}</b></div>
      <div className="kpi"><span className="muted">Activas</span><b>{mias.filter((t: Tarea) => t.columna !== "hecha").length}</b></div>
    </div>
    <Tablero ts={mias} nombre={nombre} mostrarDep />
    {libres.length > 0 && <><h2 style={{ margin: "26px 0 10px" }}>Libres para recoger</h2>
      <div className="listado">{libres.map((t: Tarea) => (
        <div className="fila" key={t.id}><a href={`#t/${t.id}`}><b>{t.titulo}</b><span className="muted"> · {t.sil_departamentos.nombre}</span></a>
          <span className="row" style={{ gap: 8 }}>{t.pz_fijo != null && pz(t.pz_fijo)}<button className="btn sm" onClick={() => run(() => api(`/api/tareas/${t.id}`, "PATCH", { reclamar: true }))}>Quedármela</button></span></div>))}</div></>}
    {nueva && <NuevaTarea yo={yo} deps={deps} run={run} cerrar={() => setNueva(false)} />}
  </>);
}

/* ---------- Departamento ---------- */
function DepVista({ d, area, yo, deps, tareas, gente, nombre, run }: any) {
  const [nueva, setNueva] = useState(false);
  const ts = tareas.filter((t: Tarea) => t.sil_departamentos.slug === d.slug);
  const esResp = yo.presidencia || yo.membresias.some((m: any) => m.departamento_id === d.id && m.rol === "responsable");
  const miembros = gente.filter((p: any) => p.sil_membresias?.some((m: any) => m.departamento_id === d.id));
  return (<>
    <Cab t={d.nombre} p={AREAS.find((a) => a[0] === area)?.[1]}><button className="btn ac" onClick={() => setNueva(true)}>+ Nueva tarea</button></Cab>
    {area === "tablero" && <Tablero ts={ts} nombre={nombre} />}
    {area === "proyectos" && (ts.filter((t: Tarea) => t.tipo === "grande").length === 0 ? <div className="vacio">Sin proyectos largos todavía.</div> :
      <div className="listado">{ts.filter((t: Tarea) => t.tipo === "grande").map((t: Tarea) => { const p = progreso(t); return (
        <a className="fila" href={`#t/${t.id}`} key={t.id}><span><b>{t.titulo}</b><br /><span className="muted">{nombre(t.asignado_dip)}</span></span>
          <span className="row" style={{ gap: 10 }}>{p ? <><span className="prog"><i style={{ width: `${(p.h / p.n) * 100}%` }} /></span><span className="muted">{p.h}/{p.n} fases</span></> : <span className="chip">Sin fases</span>}</span></a>); })}</div>)}
    {area === "equipo" && (<>
      <div className="listado">{miembros.map((p: any) => { const r = p.sil_membresias.find((m: any) => m.departamento_id === d.id).rol; const n = ts.filter((t: Tarea) => t.asignado_dip === p.dip && t.columna !== "hecha").length; return (
        <div className="fila" key={p.dip}><span className="row" style={{ gap: 10 }}><span className="av">{ini(p.nombre)}</span><b>{p.nombre}</b></span><span className="row" style={{ gap: 8 }}><span className="chip">{r}</span><span className="muted">{n} activas</span></span></div>); })}
        {!miembros.length && <div className="vacio">Aún no hay nadie asignado a este departamento.</div>}</div>
      {!esResp && <p className="muted" style={{ marginTop: 12 }}>Solo presidencia asigna personas a departamentos.</p>}
    </>)}
    {nueva && <NuevaTarea yo={yo} deps={deps} run={run} cerrar={() => setNueva(false)} depIni={d.id} />}
  </>);
}

/* ---------- Detalle de tarea ---------- */
type Pestana = "resumen" | "fases" | "subtareas" | "docs" | "historial";
function Detalle({ t, yo, tareas, gente, nombre, run, sols }: any) {
  const dto = useDescuento();
  const parts = (t.sil_participantes ?? []) as { dip: string; porcentaje: number }[];
  const lider = t.asignado_dip === yo.dip;
  const soy = lider || parts.some((p) => p.dip === yo.dip);
  const gestiona = lider || yo.presidencia || yo.membresias?.some((m: any) => m.departamento_id === t.departamento_id && m.rol === "responsable");
  const [nuevoP, setNuevoP] = useState({ dip: "", pct: "" });
  const [tab, setTab] = useState<Pestana>("resumen");
  const [desc, setDesc] = useState(t.descripcion ?? "");
  const [edit, setEdit] = useState(false);
  const [f, setF] = useState<"fase" | "sub" | "adj" | "envio" | null>(null);
  const [envioFase, setEnvioFase] = useState<string | undefined>();
  const [abierta, setAbierta] = useState<string | null>(null);
  const [docF, setDocF] = useState("");
  const otras = tareas.filter((x: Tarea) => (x.asignado_dip === yo.dip || ((x as any).sil_participantes ?? []).some((p: any) => p.dip === yo.dip)) && x.id !== t.id);
  const estadoDe = (fid?: string) => { const l = t.sil_solicitudes.filter((s: any) => (fid ? s.fase_id === fid : !s.fase_id)); return l.find((s: any) => s.dip === yo.dip) ?? (parts.length ? undefined : l[0]); };
  const pos = COLS.findIndex((c) => c[0] === t.columna);
  const mover = (c: string) => run(() => api(`/api/tareas/${t.id}`, "PATCH", { columna: c }));
  const subs = (t.sil_subtareas ?? []).slice().sort((a: any, b: any) => a.creada_en.localeCompare(b.creada_en));
  const fases = (t.sil_fases ?? []).slice().sort((a: any, b: any) => a.orden - b.orden);
  const docs = t.sil_adjuntos ?? [];
  const hist = (t.sil_historial ?? []).slice().sort((a: any, b: any) => b.en.localeCompare(a.en)).slice(0, 40);
  const stT = estadoDe();
  const tabs: [Pestana, string][] = [["resumen", "Resumen"], ...(t.tipo === "grande" ? [["fases", `Fases (${fases.length})`] as [Pestana, string]] : []), ["subtareas", `Subtareas (${subs.length})`], ["docs", `Documentos (${docs.length})`], ["historial", "Historial"]];
  return (<>
    <div className="dhead">
      {otras.length > 0 && <div className="crumb"><select className="cambia" aria-label="Cambiar de tarea" value="" onChange={(e) => e.target.value && ir(`t/${e.target.value}`)}><option value="">Mis otras tareas ({otras.length}) ▾</option>{otras.map((x: Tarea) => <option key={x.id} value={x.id}>{x.titulo}</option>)}</select></div>}
      <div className="dtop">
        <h1 className="dt">{t.titulo}</h1>
        <div className="row">
          {t.tipo === "pequena" && soy && !stT && pos < 2 && <button className="btn" onClick={() => mover(COLS[pos + 1][0])}>{pos === 0 ? "Empezar" : "Marcar hecha"}</button>}
          {t.tipo === "pequena" && soy && !stT && pos === 2 && <button className="btn ac" onClick={() => { setEnvioFase(undefined); setF("envio"); }}>Enviar a revisión</button>}
          {t.tipo === "pequena" && soy && !stT && pos > 0 && <button className="btn ghost sm" onClick={() => mover(COLS[pos - 1][0])}>Volver a «{COLS[pos - 1][1]}»</button>}
        </div>
      </div>
      <dl className="props">
        <div><dt>Estado</dt><dd>{stT ? <span className={"chip " + ESTADO[stT.estado][1]}>{ESTADO[stT.estado][0]}</span> : <span className="chip">{COLS[pos][1]}</span>}</dd></div>
        <div><dt>{parts.length ? "Lleva la tarea" : "Asignada a"}</dt><dd><span className="av">{t.asignado_dip ? ini(nombre(t.asignado_dip)) : "·"}</span> {nombre(t.asignado_dip)}{parts.length > 0 && <span className="chip" style={{ marginLeft: 6 }}>Conjunta · {parts.length}</span>}</dd></div>
        <div><dt>Asignación</dt><dd>{t.asignada_en ? fecha(t.asignada_en) : "—"}</dd></div>
        <div><dt>Fecha límite</dt><dd>{soy ? <input type="date" aria-label="Fecha límite" value={t.fecha_limite ?? ""} onChange={(e) => run(() => api(`/api/tareas/${t.id}`, "PATCH", { fecha_limite: e.target.value || null }))} /> : (t.fecha_limite ? fecha(t.fecha_limite + "T12:00:00") : "Sin fecha")} <Limite t={t} /></dd></div>
        <div><dt>{t.tipo === "grande" ? "Tipo" : "Importe"}</dt><dd>{t.tipo === "grande" ? "Proyecto largo" : <>{pz(t.pz_fijo ?? t.pz_propuesto)} {t.origen === "fija" && <span className="chip ok">Fijado</span>}{t.via_agente && <> <span className="chip warn">Vía agente −{dto} %</span> <span className="muted">→ se retribuirá {neto(t.pz_fijo ?? t.pz_propuesto, dto)} Pz</span></>}</>}</dd></div>
        {t.via_agente && <div><dt>Origen</dt><dd><span className="chip warn">Agente de IA</span> <span className="muted">abierta o trabajada vía SILP AI MCP; el descuento se aplica al enviarla</span></dd></div>}
      </dl>
      <nav className="ptabs" aria-label="Secciones de la tarea">{tabs.map(([k, n]) => <button key={k} aria-current={tab === k ? "page" : undefined} onClick={() => setTab(k)}>{n}</button>)}</nav>
    </div>

    <div className="dbody">
      {tab === "resumen" && <>
        <div className="sh"><h2>Descripción</h2>{soy && !edit && <button className="btn sm ghost" onClick={() => setEdit(true)}>Editar</button>}</div>
        {edit ? <><textarea style={{ minHeight: 200 }} value={desc} onChange={(e) => setDesc(e.target.value)} />
          <div className="row" style={{ marginTop: 8 }}><button className="btn sm ghost" onClick={() => { setDesc(t.descripcion ?? ""); setEdit(false); }}>Cancelar</button>
            <button className="btn sm ac" onClick={() => run(() => api(`/api/tareas/${t.id}`, "PATCH", { descripcion: desc })).then(() => setEdit(false))}>Guardar</button></div></>
          : <p className="prosa">{t.descripcion || <span className="muted">Sin descripción todavía.</span>}</p>}
        {stT?.motivo_decision && <div className="aviso" style={{ marginTop: 16 }}>Presidencia: «{stT.motivo_decision}» · <a href="#pz">Mis Pz</a></div>}
        <div className="sh" style={{ marginTop: 20 }}><h2>Participantes</h2></div>
        {parts.length === 0 && <p className="muted" style={{ marginTop: 0 }}>Tarea individual. {gestiona && t.asignado_dip ? "Añade a otra persona para convertirla en conjunta: cada una envía y cobra su porcentaje." : ""}</p>}
        {parts.map((p) => <div className="row" key={p.dip} style={{ justifyContent: "space-between", padding: "4px 0" }}>
          <span><span className="av">{ini(nombre(p.dip))}</span> {nombre(p.dip)} {p.dip === t.asignado_dip && <span className="muted">· lleva la tarea</span>}</span>
          <span className="row" style={{ gap: 8 }}><b>{p.porcentaje} %</b>{gestiona && p.dip !== t.asignado_dip && <button className="btn sm ghost" onClick={() => run(() => api(`/api/tareas/${t.id}`, "POST", { kind: "quitar_participante", dip: p.dip }))}>Quitar</button>}</span></div>)}
        {gestiona && t.asignado_dip && <div className="row" style={{ marginTop: 8 }}>
          <select aria-label="Añadir participante" value={nuevoP.dip} onChange={(e) => setNuevoP({ ...nuevoP, dip: e.target.value })}><option value="">Añadir persona…</option>{gente.filter((g: any) => g.dip !== t.asignado_dip || false).map((g: any) => <option key={g.dip} value={g.dip}>{g.nombre}</option>)}</select>
          <input aria-label="Porcentaje" placeholder="% (vacío = reparto igual)" inputMode="numeric" style={{ width: 190 }} value={nuevoP.pct} onChange={(e) => setNuevoP({ ...nuevoP, pct: e.target.value.replace(/\D/g, "") })} />
          <button className="btn sm" disabled={!nuevoP.dip} onClick={() => run(() => api(`/api/tareas/${t.id}`, "POST", { kind: "participante", dip: nuevoP.dip, porcentaje: nuevoP.pct || undefined })).then(() => setNuevoP({ dip: "", pct: "" }))}>Añadir</button></div>}
        <div className="resumen">
          <div><b>{subs.filter((x: any) => x.hecha).length}/{subs.length}</b><span className="muted">subtareas</span></div>
          {t.tipo === "grande" && <div><b>{fases.length}</b><span className="muted">fases</span></div>}
          <div><b>{docs.length}</b><span className="muted">documentos</span></div>
        </div>
      </>}

      {tab === "fases" && <>
        <div className="sh"><h2>Fases</h2>{soy && <button className="btn sm ghost" onClick={() => setF("fase")}>+ Añadir fase</button>}</div>
        <p className="muted" style={{ marginTop: 0 }}>El proyecto no se cierra: cada fase se documenta, se envía y se retribuye por separado.</p>
        {fases.length === 0 && <div className="vacio">Divide el proyecto en fases, cada una con su importe.</div>}
        {fases.map((x: any, i: number) => { const st = estadoDe(x.id); const open = abierta === x.id; return (
          <div className="faseDoc" key={x.id}>
            <button className="fhead" aria-expanded={open} onClick={() => { setAbierta(open ? null : x.id); setDocF(x.documentacion ?? ""); }}>
              <b>{i + 1}. {x.titulo}</b><span className="row" style={{ gap: 8 }}>{pz(st?.pz_decidido ?? x.pz_propuesto)}{st && <span className={"chip " + ESTADO[st.estado][1]}>{ESTADO[st.estado][0]}</span>}<span aria-hidden>{open ? "▾" : "▸"}</span></span></button>
            {open && <div className="fbody">
              {soy && !st ? <><textarea style={{ minHeight: 140 }} value={docF} onChange={(e) => setDocF(e.target.value)} placeholder="Documenta qué se entregará y cómo…" />
                <div className="row" style={{ marginTop: 8 }}><button className="btn sm" onClick={() => run(() => api(`/api/tareas/${t.id}`, "PATCH", { fase_id: x.id, documentacion: docF }))}>Guardar</button>
                  <button className="btn sm ac" onClick={() => { setEnvioFase(x.id); setF("envio"); }}>Enviar a revisión</button></div></>
                : <p className="prosa">{x.documentacion || <span className="muted">Sin documentación.</span>}</p>}
            </div>}
          </div>); })}
      </>}

      {tab === "subtareas" && <>
        <div className="sh"><h2>Subtareas</h2><button className="btn sm ghost" onClick={() => setF("sub")}>+ Añadir</button></div>
        {subs.length === 0 && <div className="vacio">Pasos concretos y quién se encarga de cada uno.</div>}
        {subs.map((x: any) => (<label className="chk" key={x.id}>
          <input type="checkbox" checked={x.hecha} disabled={!(soy || x.asignado_dip === yo.dip)} onChange={(e) => run(() => api(`/api/tareas/${t.id}`, "PATCH", { subtarea_id: x.id, hecha: e.target.checked }))} />
          <span className={x.hecha ? "hecho" : ""}>{x.titulo}</span><span className="chip">{nombre(x.asignado_dip)}</span></label>))}
      </>}

      {tab === "docs" && <>
        <div className="sh"><h2>Documentos</h2><button className="btn sm ghost" onClick={() => setF("adj")}>+ Enlace</button></div>
        {docs.length === 0 && <div className="vacio">Enlaces a documentos, carpetas o evidencias.</div>}
        {docs.map((x: any) => <a className="adj" key={x.id} href={x.url} target="_blank" rel="noopener noreferrer">{x.titulo}<span className="muted"> · {nombre(x["añadido_por"])}</span></a>)}
      </>}

      {tab === "historial" && <>
        <div className="sh"><h2>Historial</h2></div>
        {hist.length === 0 && <p className="muted">Sin cambios registrados.</p>}
        <ol className="hist">{hist.map((h: any) => (
          <li key={h.id}><span className="muted">{new Date(h.en).toLocaleString("es-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span> <b>{nombre(h.actor_dip)}</b>{h.via_agente && <span className="chip" style={{ marginLeft: 6 }}>vía SILP AI MCP</span>} {h.accion.charAt(0).toLowerCase() + h.accion.slice(1)}{h.detalle && <span className="muted"> · {h.detalle}</span>}</li>))}</ol>
      </>}
    </div>
    {f === "fase" && <FaseForm t={t} run={run} cerrar={() => setF(null)} />}
    {f === "envio" && <EnvioForm t={t} fase_id={envioFase} run={run} cerrar={() => setF(null)} />}
    {f === "sub" && <SubForm t={t} gente={gente} run={run} cerrar={() => setF(null)} />}
    {f === "adj" && <AdjForm t={t} run={run} cerrar={() => setF(null)} />}
  </>);
}
function SubForm({ t, gente, run, cerrar }: any) {
  const [titulo, setT] = useState(""); const [a, setA] = useState("");
  return <Dlg titulo="Nueva subtarea" cerrar={cerrar}>
    <label>Qué hay que hacer<input value={titulo} onChange={(e) => setT(e.target.value)} /></label>
    <label>Quién se encarga<select value={a} onChange={(e) => setA(e.target.value)}><option value="">Sin asignar</option>{gente.map((p: Persona) => <option key={p.dip} value={p.dip}>{p.nombre}</option>)}</select></label>
    <div className="row"><button className="btn ghost" onClick={cerrar}>Cancelar</button><button className="btn ac" onClick={() => run(() => api(`/api/tareas/${t.id}`, "POST", { kind: "subtarea", titulo, asignado_dip: a })).then(cerrar)}>Añadir</button></div>
  </Dlg>;
}
function AdjForm({ t, run, cerrar }: any) {
  const [titulo, setT] = useState(""); const [url, setU] = useState("https://");
  return <Dlg titulo="Añadir documento" cerrar={cerrar}>
    <label>Nombre<input value={titulo} onChange={(e) => setT(e.target.value)} /></label>
    <label>Enlace (https)<input value={url} onChange={(e) => setU(e.target.value)} /></label>
    <div className="row"><button className="btn ghost" onClick={cerrar}>Cancelar</button><button className="btn ac" onClick={() => run(() => api(`/api/tareas/${t.id}`, "POST", { kind: "adjunto", titulo, url })).then(cerrar)}>Añadir</button></div>
  </Dlg>;
}

function Dlg({ titulo, cerrar, children }: { titulo: string; cerrar: () => void; children: React.ReactNode }) {
  const r = useRef<HTMLDialogElement>(null);
  useEffect(() => { r.current?.showModal(); }, []);
  return <dialog ref={r} onClose={cerrar}><div className="dlg"><h2>{titulo}</h2>{children}</div></dialog>;
}
function FaseForm({ t, run, cerrar }: any) {
  const [f, setF] = useState({ titulo: "", documentacion: "", pz: "" });
  return <Dlg titulo="Nueva fase" cerrar={cerrar}>
    <label>Título<input value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} /></label>
    <label>Qué se entregará (documentación)<textarea value={f.documentacion} onChange={(e) => setF({ ...f, documentacion: e.target.value })} /></label>
    <label>Pz que propones<input inputMode="numeric" value={f.pz} onChange={(e) => setF({ ...f, pz: e.target.value })} /></label>
    <div className="row"><button className="btn ghost" onClick={cerrar}>Cancelar</button>
      <button className="btn ac" onClick={() => run(() => api(`/api/tareas/${t.id}`, "POST", { ...f, pz: Number(f.pz) })).then(cerrar)}>Añadir</button></div>
  </Dlg>;
}
function EnvioForm({ t, fase_id, run, cerrar }: any) {
  const [ev, setEv] = useState("");
  return <Dlg titulo="Enviar a presidencia" cerrar={cerrar}>
    <p className="muted" style={{ margin: 0 }}>Presidencia revisará el importe. Si lo cambia o lo deniega, tendrás un plazo para disputar.</p>
    <label>Qué has hecho (enlace o resumen)<textarea value={ev} onChange={(e) => setEv(e.target.value)} /></label>
    <div className="row"><button className="btn ghost" onClick={cerrar}>Cancelar</button>
      <button className="btn ac" onClick={() => run(() => api("/api/solicitudes", "POST", { tarea_id: t.id, fase_id, evidencia: ev })).then(cerrar)}>Enviar</button></div>
  </Dlg>;
}
function NuevaTarea({ yo, deps, run, cerrar, depIni }: any) {
  const mis = deps.filter((d: Dep) => yo.presidencia || yo.membresias.some((m: any) => m.departamento_id === d.id));
  const resp = (id: string) => yo.presidencia || yo.membresias.some((m: any) => m.departamento_id === id && m.rol === "responsable");
  const [f, setF] = useState({ titulo: "", descripcion: "", departamento_id: depIni ?? mis[0]?.id ?? "", tipo: "pequena", pz: "", libre: false, fecha_limite: "" });
  const [tipos, setTipos] = useState<any[]>([]);
  useEffect(() => { api("/api/tipos").then((j) => setTipos(j.tipos)).catch(() => {}); }, []);
  const [tipoId, setTipoId] = useState("");
  const disp = tipos.filter((x) => x.activo && (!x.departamento_id || x.departamento_id === f.departamento_id));
  const tp = disp.find((x) => x.id === tipoId);
  const set = (k: string, v: any) => setF({ ...f, [k]: v });
  if (!mis.length) return <Dlg titulo="Nueva tarea" cerrar={cerrar}><p>Aún no tienes departamento. Pídeselo a presidencia.</p><button className="btn" onClick={cerrar}>Vale</button></Dlg>;
  return <Dlg titulo="Nueva tarea" cerrar={cerrar}>
    <label>Título<input value={f.titulo} onChange={(e) => set("titulo", e.target.value)} /></label>
    <label>Departamento<select value={f.departamento_id} onChange={(e) => set("departamento_id", e.target.value)}>{mis.map((d: Dep) => <option key={d.id} value={d.id}>{d.nombre}</option>)}</select></label>
    {disp.length > 0 && <label>Tipo de tarea con importe fijado<select value={tipoId} onChange={(e) => setTipoId(e.target.value)}><option value="">Otra (propongo yo el importe)</option>{disp.map((x) => <option key={x.id} value={x.id}>{x.nombre} · {x.pz} Pz</option>)}</select></label>}
    {!tp && <label>Tamaño<select value={f.tipo} onChange={(e) => set("tipo", e.target.value)}><option value="pequena">Pequeña (un solo importe)</option><option value="grande">Larga, por fases</option></select></label>}
    {!tp && f.tipo === "pequena" && <label>Pz que propones<input inputMode="numeric" value={f.pz} onChange={(e) => set("pz", e.target.value)} /></label>}
    <label>Fecha límite (opcional)<input type="date" value={f.fecha_limite} onChange={(e) => set("fecha_limite", e.target.value)} /></label>
    <label>Descripción<textarea value={f.descripcion} onChange={(e) => set("descripcion", e.target.value)} /></label>
    {resp(f.departamento_id) && <label style={{ flexDirection: "row", gap: 8, alignItems: "center" }}><input type="checkbox" style={{ width: "auto" }} checked={f.libre} onChange={(e) => set("libre", e.target.checked)} />Fijar el importe y dejarla libre para el equipo</label>}
    <div className="row"><button className="btn ghost" onClick={cerrar}>Cancelar</button>
      <button className="btn ac" onClick={() => run(() => api("/api/tareas", "POST", { ...f, tipo_id: tipoId || undefined, tipo: tp ? "pequena" : f.tipo, origen: f.libre ? "fija" : "autoasignada", pz: tp ? undefined : f.tipo === "pequena" ? Number(f.pz) : undefined })).then(cerrar)}>Crear</button></div>
  </Dlg>;
}

function MisPz({ sols, run }: { sols: Sol[]; run: any }) {
  const [disp, setDisp] = useState<Sol | null>(null);
  const [cfg, setCfg] = useState<any>(null);
  useEffect(() => { api("/api/config").then(setCfg).catch(() => {}); }, [sols.length]);
  if (!sols.length) return <div className="vacio">Aún no has enviado nada. Cuando termines una tarea, aparecerá aquí.</div>;
  return <div className="lista">
    {cfg?.limite_mensual_pz != null && <div className="aviso">Este mes llevas <b>{cfg.usado} de {cfg.limite_mensual_pz} Pz</b> de complementos. {cfg.modo_limite === "diferir" ? "Lo que pase del límite se cobrará en la nómina siguiente." : cfg.modo_limite === "bloquear" ? "Al llegar al límite no podrás asumir ni enviar más tareas este mes." : "Lo que pase del límite no se retribuirá."}</div>}
    {sols.map((s) => (
    <div className="card sol" key={s.id}>
      <div><h3>{s.sil_fases?.titulo ? `${s.sil_tareas.titulo} — ${s.sil_fases.titulo}` : s.sil_tareas.titulo}</h3><span className="muted">{s.sil_tareas.sil_departamentos.nombre}</span></div>
      <div style={{ textAlign: "right" }}><span className={"chip " + ESTADO[s.estado][1]}>{ESTADO[s.estado][0]}</span><br />{pz(finalPz(s))}{s.descuento_pct > 0 && <><br /><span className="muted">{s.pz_decidido ?? s.pz_propuesto} Pz −{s.descuento_pct} % por agente de IA</span></>}{s.pz_pagado > 0 && s.estado !== "remitida" && <><br /><span className="muted">{s.pz_pagado} Pz ya enviados</span></>}</div>
      {s.decidida_en && <a className="muted" style={{ gridColumn: "1/-1" }} href={`/api/documentos/resolucion/${s.id}`} target="_blank" rel="noopener">Ver comunicado de presidencia</a>}
      {s.estado === "en_plazo" && <>
        <p className="muted" style={{ gridColumn: "1/-1", margin: 0 }}>Presidencia {s.pz_decidido > 0 ? `ha ajustado el importe (propusiste ${s.pz_propuesto} Pz)` : "ha denegado la solicitud"}: «{s.motivo_decision}». Puedes disputar hasta el {fecha(s.disputa_hasta)}.</p>
        <div className="acc"><button className="btn sm" onClick={() => run(() => api(`/api/solicitudes/${s.id}`, "POST", { t: "aceptar" }))}>Aceptar</button>
          <button className="btn sm bad" onClick={() => setDisp(s)}>Disputar</button></div></>}
      {s.estado === "en_disputa" && <p className="muted" style={{ gridColumn: "1/-1", margin: 0 }}>Presidencia resolverá tu disputa. Su decisión será definitiva.</p>}
    </div>))}
    {disp && <Motivo titulo="Disputar la decisión" boton="Disputar" cerrar={() => setDisp(null)} ok={(m) => run(() => api(`/api/solicitudes/${disp.id}`, "POST", { t: "disputar", motivo: m }))} />}
  </div>;
}

function Motivo({ titulo, boton, cerrar, ok, pzIni }: { titulo: string; boton: string; cerrar: () => void; ok: (m: string, pz?: number) => void; pzIni?: number }) {
  const [m, setM] = useState(""); const [p, setP] = useState(pzIni != null ? String(pzIni) : "");
  return <Dlg titulo={titulo} cerrar={cerrar}>
    {pzIni != null && <label>Importe en Pz<input inputMode="numeric" value={p} onChange={(e) => setP(e.target.value)} /></label>}
    <label>Motivo<textarea value={m} onChange={(e) => setM(e.target.value)} /></label>
    <div className="row"><button className="btn ghost" onClick={cerrar}>Cancelar</button><button className="btn ac" onClick={() => { ok(m, pzIni != null ? Number(p) : undefined); cerrar(); }}>{boton}</button></div>
  </Dlg>;
}

/* ---------- Presidencia ---------- */
function Revision({ sols, run }: { sols: Sol[]; run: any }) {
  const [acc, setAcc] = useState<{ s: Sol; t: "modificar" | "denegar" | "resolver" } | null>(null);
  const cola = sols.filter((s) => s.estado === "pendiente" || s.estado === "en_disputa");
  const dec = (id: string, body: object) => run(() => api(`/api/solicitudes/${id}`, "POST", body));
  return (<>
    <div className="hero"><h1>Revisión</h1><p>Aprueba, modifica o deniega. Si cambias o deniegas, la persona dispone de 7 días para aceptar o disputar.</p></div>
    {cola.length === 0 ? <div className="vacio">Nada pendiente. 🎉</div> :
      <div className="lista">{cola.map((s) => (
        <div className="card sol" key={s.id}>
          <div><h3>{s.sil_fases?.titulo ? `${s.sil_tareas.titulo} — ${s.sil_fases.titulo}` : s.sil_tareas.titulo}</h3>
            <span className="muted">{s.sil_personas.nombre} · {s.sil_tareas.sil_departamentos.nombre}</span></div>
          <div style={{ textAlign: "right" }}>{pz(s.pz_propuesto)}{s.descuento_pct > 0 && <><br /><span className="muted">se retribuye {finalPz({ ...s, pz_decidido: s.pz_propuesto })} Pz (−{s.descuento_pct} % por agente de IA)</span></>}{s.estado === "en_disputa" && <><br /><span className="chip warn">Disputa</span></>}</div>
          {s.evidencia && <p style={{ gridColumn: "1/-1", margin: 0 }}>{s.evidencia}</p>}
          {s.estado === "en_disputa" && <p className="muted" style={{ gridColumn: "1/-1", margin: 0 }}>Decidiste {s.pz_decidido} Pz («{s.motivo_decision}»). Disputa: «{s.motivo_disputa}»</p>}
          <div className="acc">
            {s.estado === "pendiente" ? <>
              <button className="btn sm ac" onClick={() => dec(s.id, { t: "aprobar" })}>Aprobar</button>
              <button className="btn sm" onClick={() => setAcc({ s, t: "modificar" })}>Modificar</button>
              <button className="btn sm bad" onClick={() => setAcc({ s, t: "denegar" })}>Denegar</button></> :
              <button className="btn sm ac" onClick={() => setAcc({ s, t: "resolver" })}>Resolver disputa</button>}
          </div></div>))}</div>}
    {acc && <Motivo
      titulo={acc.t === "modificar" ? "Modificar importe" : acc.t === "denegar" ? "Denegar" : "Resolver disputa (definitivo)"}
      boton="Confirmar" pzIni={acc.t === "denegar" ? undefined : (acc.s.pz_decidido ?? acc.s.pz_propuesto)}
      cerrar={() => setAcc(null)}
      ok={(motivo, pzv) => dec(acc.s.id, { t: acc.t, pz: pzv, motivo })} />}
  </>);
}

function Personas({ deps, run, setErr }: any) {
  const [ps, setPs] = useState<any[]>([]);
  const [f, setF] = useState({ dip: "", nombre: "", email: "", pw: "", m: {} as Record<string, string> });
  const [baja, setBaja] = useState<any>(null); const [info, setInfo] = useState("");
  const cargar = () => api("/api/personas").then((j) => setPs(j.personas)).catch((e) => setErr(e.message));
  useEffect(() => { cargar(); }, []);
  const guardar = () => run(async () => {
    await api("/api/personas", "POST", { dip: f.dip, nombre: f.nombre, email: f.email, password: f.pw || undefined, membresias: Object.entries(f.m).filter(([, r]) => r).map(([departamento_id, rol]) => ({ departamento_id, rol })) });
    setF({ dip: "", nombre: "", email: "", pw: "", m: {} }); await cargar();
  });
  return (<>
    <div className="hero"><h1>Personas</h1><p>Asigna a cada persona los departamentos que le corresponden y su rol en ellos.</p></div>
    <div className="card" style={{ marginBottom: 20 }}>
      <h3>Añadir o editar</h3>
      <div className="row"><label style={{ flex: 1, minWidth: 140 }}>DIP<input value={f.dip} onChange={(e) => setF({ ...f, dip: e.target.value })} /></label>
        <label style={{ flex: 2, minWidth: 180 }}>Nombre<input value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} /></label></div>
      <label>Correo (con el que entrará)<input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
      <label>Contraseña inicial o nueva (opcional si ya tiene)<span className="row" style={{ flexWrap: "nowrap" }}><input value={f.pw} onChange={(e) => setF({ ...f, pw: e.target.value })} /><button type="button" className="btn sm ghost" onClick={() => setF({ ...f, pw: Array.from(crypto.getRandomValues(new Uint8Array(12)), (x) => "abcdefghjkmnpqrstuvwxyz23456789"[x % 31]).join("") + "7K" })}>Generar</button></span></label>
      {deps.map((d: Dep) => <label key={d.id} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}><span style={{ width: 130 }}>{d.nombre}</span>
        <select value={f.m[d.id] ?? ""} onChange={(e) => setF({ ...f, m: { ...f.m, [d.id]: e.target.value } })}><option value="">—</option><option value="colaborador">Colaborador/a</option><option value="responsable">Responsable</option></select></label>)}
      <div><button className="btn ac" onClick={guardar}>Guardar</button></div>
    </div>
    <div className="lista">{ps.map((p) => (
      <div className="card" key={p.dip}><div className="row" style={{ justifyContent: "space-between" }}><h3>{p.nombre}</h3>{p.es_presidencia && <span className="chip ok">Presidencia</span>}{p.baja_en && <span className="chip bad">Contrato cerrado</span>}</div>
        <div className="row">{p.sil_membresias.map((m: any) => <span className="chip" key={m.departamento_id}>{deps.find((d: Dep) => d.id === m.departamento_id)?.nombre} · {m.rol}</span>)}
          {!p.sil_membresias.length && <span className="muted">Sin departamentos</span>}</div>
        <div className="row">{!p.baja_en && <button className="btn sm ghost" onClick={() => setF({ dip: p.dip, nombre: p.nombre, email: p.email ?? "", pw: "", m: Object.fromEntries(p.sil_membresias.map((m: any) => [m.departamento_id, m.rol])) })}>Editar</button>}
          {!p.es_presidencia && !p.baja_en && <button className="btn sm bad" onClick={() => setBaja(p)}>Cerrar contrato</button>}
          {p.baja_en && <button className="btn sm ghost" onClick={() => run(async () => { await api("/api/personas/baja", "POST", { dip: p.dip, reincorporar: true }); await cargar(); })}>Reincorporar</button>}</div></div>))}</div>
    {info && <div className="aviso">{info}</div>}
    {baja && <Motivo titulo={`Cerrar el contrato de ${baja.nombre}`} boton="Cerrar contrato y enviar última nómina" cerrar={() => setBaja(null)} ok={(m) => run(async () => { const r = await api("/api/personas/baja", "POST", { dip: baja.dip, motivo: m }); setInfo(r.aviso ?? `Contrato cerrado. Enviados ${r.remitidas} complementos (${r.pz} Pz) a la última nómina, sin límite.`); await cargar(); })} />}
  </>);
}

function Destinos({ setErr }: any) {
  const [d, setD] = useState<any>(null); const [fallo, setFallo] = useState("");
  const [man, setMan] = useState<Record<string, string>>({});
  const cargar = () => api("/api/nominas/destinos").then((j) => { setD(j); setFallo(""); }).catch((e) => setFallo(e.message));
  useEffect(() => { cargar(); }, []);
  const fijar = async (p: any, v: string, et = "") => { try { await api("/api/nominas/destinos", "PUT", { dip: p.dip, retribucion: v || null, etiqueta: et }); cargar(); } catch (e: any) { setErr(e.message); } };
  if (fallo) return <div className="aviso">No se pudieron cargar las nóminas: {fallo}</div>;
  if (!d) return <p className="muted">Cargando nóminas de Placeta One…</p>;
  const faltan = d.personas.filter((p: any) => !p.destino).length;
  return <div className="card" style={{ maxWidth: 760, marginBottom: 18 }}>
    <h3>Nómina de destino de los complementos</h3>
    <p className="muted" style={{ margin: 0 }}>Fija, persona a persona, a qué nómina de Placeta One ({d.periodo}) se suman sus complementos de SILP. Hasta que no se fije, sus complementos no se envían.</p>
    {d.aviso && <div className="aviso">{d.aviso}</div>}
    {d.sin_id && <div className="aviso">Placeta One no devuelve contratos.</div>}
    {faltan > 0 && <div className="aviso"><b>{faltan}</b> {faltan === 1 ? "persona sin nómina fijada" : "personas sin nómina fijada"}.</div>}
    {d.personas.map((p: any) => {
      const conId = p.nominas.filter((n: any) => n.retribucion);
      return <div key={p.dip} className="row" style={{ alignItems: "center", gap: 10, flexWrap: "wrap", padding: "6px 0", borderTop: "1px solid var(--line)" }}>
        <span style={{ width: 180 }}><b>{p.nombre}</b>{p.nominas.length > 0 && <><br /><span className="muted">{p.nominas.map((n: any) => `${n.concepto} ${n.importe} Pz`).join(" · ")}</span></>}</span>
        {conId.length > 0
          ? <select aria-label={`Nómina de ${p.nombre}`} value={p.destino ?? ""} onChange={(e) => { const n = conId.find((x: any) => x.retribucion === e.target.value); fijar(p, e.target.value, n ? `${n.concepto} · ${n.importe}` : ""); }}>
              <option value="">Elige una nómina…</option>
              {conId.map((n: any) => <option key={n.retribucion} value={n.retribucion}>{n.concepto} · {n.importe} Pz</option>)}
            </select>
          : <span className="row" style={{ flexWrap: "nowrap", gap: 6 }}>
              <input aria-label={`Identificador de la nómina de ${p.nombre}`} placeholder={p.destino ?? "Identificador del contrato"} value={man[p.dip] ?? ""} onChange={(e) => setMan({ ...man, [p.dip]: e.target.value.trim() })} style={{ width: 260 }} />
              <button className="btn sm" disabled={!man[p.dip]} onClick={() => fijar(p, man[p.dip]).then(() => setMan({ ...man, [p.dip]: "" }))}>Fijar</button>
            </span>}
        {p.destino ? <><span className="chip ok">Fijada</span><button className="btn sm ghost" onClick={() => fijar(p, "")}>Quitar</button></> : <span className="chip warn">Falta fijar</span>}
      </div>; })}
  </div>;
}

function DestinosPagina({ setErr }: any) {
  return (<>
    <div className="hero"><h1>Nómina de destino</h1><p>Elige, para cada persona, el contrato de nómina de Placeta One al que se suman sus complementos de actividad.</p></div>
    <Destinos setErr={setErr} />
  </>);
}

function LimiteMensual({ setErr }: any) {
  const [c, setC] = useState<any>(null); const [ok, setOk] = useState(false);
  useEffect(() => { api("/api/config").then(setC).catch((e) => setErr(e.message)); }, []);
  if (!c) return null;
  const guardar = async () => { try { await api("/api/config", "PUT", { limite_mensual_pz: c.limite_mensual_pz === "" ? null : c.limite_mensual_pz, modo_limite: c.modo_limite, descuento_agente_pct: Number(c.descuento_agente_pct) }); setOk(true); setTimeout(() => setOk(false), 2000); } catch (e: any) { setErr(e.message); } };
  const MODOS: [string, string][] = [["diferir", "Si se llega, lo que sobra pasa a la nómina siguiente"], ["bloquear", "Al llegar, no se pueden asumir ni enviar más tareas"], ["no_remunerar", "Al llegar, lo que sobra no se retribuye"]];
  return <div className="card" style={{ maxWidth: 520, marginBottom: 18 }}>
    <h3>Límite mensual de complementos</h3>
    <label>Límite por persona y mes, en Pz (vacío = sin límite)<input inputMode="numeric" value={c.limite_mensual_pz ?? ""} onChange={(e) => setC({ ...c, limite_mensual_pz: e.target.value.replace(/\D/g, "") })} /></label>
    <label>Qué hacer al alcanzarlo<select value={c.modo_limite} onChange={(e) => setC({ ...c, modo_limite: e.target.value })}>{MODOS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
    <label>Descuento si la tarea se abre o realiza mediante un agente de IA (%)<input inputMode="numeric" value={c.descuento_agente_pct} onChange={(e) => setC({ ...c, descuento_agente_pct: e.target.value.replace(/\D/g, "") })} /></label>
    <p className="muted" style={{ margin: 0 }}>Al cerrar el contrato de una persona se le envía todo lo pendiente en su última nómina, sea cual sea el límite.</p>
    <div className="row"><button className="btn ac" onClick={guardar}>Guardar</button>{ok && <span className="muted">Guardado</span>}</div>
  </div>;
}

function Cierre({ run, setErr }: any) {
  const [mes, setMes] = useState(new Date().toISOString().slice(0, 7));
  const [sim, setSim] = useState<any>(null);
  const [res, setRes] = useState<any>(null);
  const simular = async () => { try { setSim((await api("/api/cierre", "POST", { periodo: mes, simular: true }))); setRes(null); } catch (e: any) { setErr(e.message); } };
  const remitir = async () => { try { setRes(await api("/api/cierre", "POST", { periodo: mes })); setSim(null); await run(async () => {}); } catch (e: any) { setErr(e.message); } };
  return (<>
    <div className="hero"><h1>Cierre de mes</h1><p>Al emitir la nómina del mes, todo lo aprobado hasta entonces entra en Placeta One como complemento de actividad, respetando el límite mensual por persona. Lo que se apruebe después irá a la nómina siguiente. Es idempotente: reenviar no duplica.</p></div>
    <p className="muted"><a href="#destinos">Nómina de destino de cada persona</a> · se fija en su propia pantalla.</p>
    <LimiteMensual setErr={setErr} />
    <div className="card" style={{ maxWidth: 520 }}>
      <label>Mes<input type="month" value={mes} onChange={(e) => setMes(e.target.value)} /></label>
      <div className="row"><button className="btn" onClick={simular}>Ver qué se enviará</button></div>
      {sim && <><p><b>{sim.total}</b> complementos · <b>{sim.pz} Pz</b>{sim.diferidos > 0 && <> · <b>{sim.diferidos} Pz</b> pasan a la siguiente nómina por el límite</>}{sim.perdidos > 0 && <> · <b>{sim.perdidos} Pz</b> sin retribuir por el límite</>}</p>{sim.sin_destino?.length > 0 && <div className="aviso">Sin nómina de destino fijada (no se enviarán): {sim.sin_destino.join(", ")}.</div>}<button className="btn ac" disabled={!sim.total && !sim.diferidos && !sim.perdidos} onClick={remitir}>Remitir a Placeta One</button></>}
      {res && <p>Remitidos: <b>{res.remitidas}</b> ({res.pz} Pz){res.diferidas > 0 && <> · diferidos: <b>{res.diferidas} Pz</b></>}{res.perdidos > 0 && <> · sin retribuir: <b>{res.perdidos} Pz</b></>}{res.fallos.length > 0 && <> · con error: <b>{res.fallos.length}</b> ({res.fallos[0].error})</>}</p>}
    </div>
  </>);
}


/* ---------- Agentes de IA (MCP) ---------- */
function Agentes({ setErr }: { setErr: (m: string) => void }) {
  const [ag, setAg] = useState<any[]>([]); const [url, setUrl] = useState("");
  const [nombre, setNombre] = useState(""); const [alc, setAlc] = useState("lectura"); const [tok, setTok] = useState("");
  const cargar = () => api("/api/agentes").then((j) => { setAg(j.agentes); setUrl(j.mcp_url); }).catch((e) => setErr(e.message));
  useEffect(() => { cargar(); }, []);
  const crear = async () => { try { const j = await api("/api/agentes", "POST", { nombre, alcance: alc }); setTok(j.token); setNombre(""); cargar(); } catch (e: any) { setErr(e.message); } };
  const revocar = async (id: string) => { try { await api(`/api/agentes?id=${id}`, "DELETE"); cargar(); } catch (e: any) { setErr(e.message); } };
  return (<>
    <Cab t="Agentes de IA" p="Deja que un agente (Claude u otro compatible con MCP) gestione tus tareas con tus mismos permisos." />
    <div className="aviso">Un agente puede listar, crear, mover y documentar <b>tus</b> tareas y enviarlas a revisión. Nunca puede aprobar importes, hacer el cierre ni gestionar personas. Todo lo que haga queda en el historial.</div>
    <div className="card" style={{ marginBottom: 18, maxWidth: 640 }}>
      <h3>Dirección del servidor MCP</h3><div className="code">{url}</div>
      <h3 style={{ marginTop: 6 }}>Conectar un agente nuevo</h3>
      <div className="form2">
        <label>Nombre (por ejemplo «Claude en mi móvil»)<input value={nombre} onChange={(e) => setNombre(e.target.value)} /></label>
        <label>Permiso<select value={alc} onChange={(e) => setAlc(e.target.value)}><option value="lectura">Solo lectura</option><option value="escritura">Lectura y escritura</option></select></label>
        <div><button className="btn ac" onClick={crear}>Crear acceso</button></div>
      </div>
      {tok && <><p style={{ margin: 0 }}><b>Copia este token ahora:</b> no se volverá a mostrar. Úsalo como «Authorization: Bearer …».</p><div className="code">{tok}</div></>}
    </div>
    <div className="listado" style={{ maxWidth: 640 }}>
      {ag.length === 0 && <div className="fila muted">Aún no has conectado ningún agente.</div>}
      {ag.map((a) => (<div className="fila" key={a.id}>
        <span><b>{a.nombre}</b><br /><span className="muted">{a.alcance === "escritura" ? "Lectura y escritura" : "Solo lectura"} · caduca {fecha(a.caduca_en)}{a.ultimo_uso ? ` · último uso ${fecha(a.ultimo_uso)}` : ""}</span></span>
        {a.revocado_en ? <span className="chip bad">Revocado</span> : <button className="btn sm bad" onClick={() => revocar(a.id)}>Revocar</button>}</div>))}
    </div>
  </>);
}

/* ---------- Tipos de tarea (presidencia) ---------- */
function Tipos({ deps, setErr }: { deps: Dep[]; setErr: (m: string) => void }) {
  const [ts, setTs] = useState<any[]>([]);
  const vacio = { id: "", nombre: "", descripcion: "", pz: "", departamento_id: "", activo: true };
  const [f, setF] = useState<any>(vacio);
  const cargar = () => api("/api/tipos").then((j) => setTs(j.tipos)).catch((e) => setErr(e.message));
  useEffect(() => { cargar(); }, []);
  const guardar = async () => { try { await api("/api/tipos", "POST", { ...f, id: f.id || undefined, pz: Number(f.pz) }); setF(vacio); cargar(); } catch (e: any) { setErr(e.message); } };
  return (<>
    <Cab t="Tipos de tarea" p="Define clases de tarea con su complemento fijo en Pz. Cualquiera de su departamento podrá asignárselas al crear una tarea." />
    <div className="card" style={{ maxWidth: 640, marginBottom: 18 }}>
      <h3>{f.id ? "Editar tipo" : "Nuevo tipo"}</h3>
      <div className="form2">
        <label>Nombre<input value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} /></label>
        <label>Descripción<input value={f.descripcion} onChange={(e) => setF({ ...f, descripcion: e.target.value })} /></label>
        <div className="row"><label style={{ flex: 1 }}>Complemento (Pz)<input inputMode="numeric" value={f.pz} onChange={(e) => setF({ ...f, pz: e.target.value })} /></label>
          <label style={{ flex: 2 }}>Departamento<select value={f.departamento_id} onChange={(e) => setF({ ...f, departamento_id: e.target.value })}><option value="">Todos</option>{deps.map((d) => <option key={d.id} value={d.id}>{d.nombre}</option>)}</select></label></div>
        <div className="row"><button className="btn ac" onClick={guardar}>Guardar</button>{f.id && <button className="btn ghost" onClick={() => setF(vacio)}>Cancelar</button>}</div>
      </div>
    </div>
    <div className="listado" style={{ maxWidth: 640 }}>
      {ts.length === 0 && <div className="fila muted">Aún no hay tipos.</div>}
      {ts.map((t) => (<div className="fila" key={t.id}><span><b>{t.nombre}</b> {!t.activo && <span className="chip bad">Desactivado</span>}<br /><span className="muted">{t.sil_departamentos?.nombre ?? "Todos los departamentos"}{t.descripcion ? ` · ${t.descripcion}` : ""}</span></span>
        <span className="row" style={{ gap: 8 }}>{pz(t.pz)}<button className="btn sm ghost" onClick={() => setF({ id: t.id, nombre: t.nombre, descripcion: t.descripcion, pz: String(t.pz), departamento_id: t.departamento_id ?? "", activo: t.activo })}>Editar</button>
          <button className="btn sm ghost" onClick={async () => { try { await api("/api/tipos", "POST", { id: t.id, nombre: t.nombre, descripcion: t.descripcion, pz: t.pz, departamento_id: t.departamento_id, activo: !t.activo }); cargar(); } catch (e: any) { setErr(e.message); } }}>{t.activo ? "Desactivar" : "Activar"}</button></span></div>))}
    </div>
  </>);
}


/* ---------- Inicio de sesión (Supabase Auth, correo y contraseña) ---------- */
function Login({ onOk }: { onOk: () => void }) {
  const [email, setEmail] = useState(""); const [pw, setPw] = useState("");
  const [msg, setMsg] = useState(""); const [ocupado, setOcupado] = useState(false);
  const entrar = async () => {
    setOcupado(true); setMsg("");
    const { error } = await auth().signInWithPassword({ email: email.trim().toLowerCase(), password: pw });
    setOcupado(false);
    if (error) setMsg("Correo o contraseña incorrectos."); else onOk();
  };
  return (
    <main className="login">
      <form className="logincard" onSubmit={(e) => { e.preventDefault(); entrar(); }}>
        <img src="/logo/silp-horizontal-claro.png" alt="SILP · Sistema de Infraestructura de La Placeta" />
        <h1>Entrar</h1>
        <p className="muted" style={{ margin: 0 }}>Acceso para la administración de Grupo de La Placeta.</p>
        <label>Correo<input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label>Contraseña<input type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} /></label>
        <button className="btn ac" type="submit" disabled={ocupado || !email.includes("@") || pw.length < 6}>Entrar</button>
        {msg && <div className="err" role="alert">{msg}</div>}
        <p className="muted" style={{ margin: 0 }}>¿Sin acceso o sin contraseña? Pídeselo a presidencia.</p>
      </form>
    </main>
  );
}

function CambiarPw({ cerrar }: { cerrar: () => void }) {
  const [a, setA] = useState(""); const [b, setB] = useState(""); const [m, setM] = useState("");
  const ok = a.length >= 10 && a === b;
  return <Dlg titulo="Cambiar contraseña" cerrar={cerrar}>
    <label>Nueva contraseña (mínimo 10 caracteres)<input type="password" autoComplete="new-password" value={a} onChange={(e) => setA(e.target.value)} /></label>
    <label>Repítela<input type="password" autoComplete="new-password" value={b} onChange={(e) => setB(e.target.value)} /></label>
    {m && <div className="err" role="alert">{m}</div>}
    <div className="row"><button className="btn ghost" onClick={cerrar}>Cancelar</button>
      <button className="btn ac" disabled={!ok} onClick={async () => { const { error } = await auth().updateUser({ password: a }); if (error) setM("No se pudo cambiar: " + error.message); else cerrar(); }}>Guardar</button></div>
  </Dlg>;
}


/* ---------- Nómina (datos de Placeta One) ---------- */
const eur = (n: number) => `${Number(n).toLocaleString("es-ES", { maximumFractionDigits: 2 })} Pz`;
function Nomina({ yo, setErr }: { yo: Yo; setErr: (m: string) => void }) {
  const [mes, setMes] = useState(new Date().toISOString().slice(0, 7));
  const [todos, setTodos] = useState(false);
  const [d, setD] = useState<any>(null);
  useEffect(() => { setD(null); api(`/api/nominas?periodo=${mes}${todos ? "&todos=1" : ""}`).then(setD).catch((e) => setErr(e.message)); }, [mes, todos, setErr]);
  const tot = (xs: any[]) => xs.reduce((a, x) => a + Number(x.importe), 0);
  const personas = useMemo(() => {
    if (!d) return [] as any[];
    const m = new Map<string, any>();
    const get = (x: any) => { if (!m.has(x.persona)) m.set(x.persona, { dip: x.persona, nombre: x.nombre, previsto: [], pagado: [], silp: [], rev: [] }); return m.get(x.persona); };
    d.previsto.forEach((x: any) => get(x).previsto.push(x)); d.pagado.forEach((x: any) => get(x).pagado.push(x)); d.silp_pendiente.forEach((x: any) => get(x).silp.push(x)); (d.en_revision ?? []).forEach((x: any) => get(x).rev.push(x));
    return [...m.values()].sort((a, b) => a.nombre.localeCompare(b.nombre));
  }, [d]);
  const suma = (xs: any[]) => xs.reduce((a, x) => a + Number(x.importe), 0);
  const resumen = (p: any) => {
    const base = suma(p.previsto.filter((x: any) => x.tipo === "retribucion"));
    const comp = suma(p.previsto.filter((x: any) => x.tipo !== "retribucion"));
    const silp = suma(p.silp);
    return { base, comp, silp, total: base + comp + silp };
  };
  const abrirPdf = async (dip: string) => {
    const { data } = await auth().getSession();
    const r = await fetch(`/api/nominas/recibo?periodo=${mes}&dip=${dip}`, { headers: data.session ? { authorization: `Bearer ${data.session.access_token}` } : {} });
    if (!r.ok) { setErr(await r.text()); return; }
    window.open(URL.createObjectURL(await r.blob()), "_blank");
  };
  return (<>
    <Cab t="Nómina" p="La nómina de la administración se gestiona y se paga en Placeta One. Aquí ves tu nómina final: salario base más complementos, con los de SILP ya con descuentos y límite aplicados.">
      {yo.presidencia && <div className="tabs" style={{ margin: 0 }}><button className="tab" aria-pressed={!todos} onClick={() => setTodos(false)}>La mía</button><button className="tab" aria-pressed={todos} onClick={() => setTodos(true)}>Toda la administración</button></div>}
      <input type="month" aria-label="Mes" value={mes} onChange={(e) => e.target.value && setMes(e.target.value)} style={{ width: "auto" }} />
    </Cab>
    {!d ? <p className="muted">Cargando…</p> : <>
      {d.aviso && <div className="aviso">{d.aviso}</div>}
      {d.limite != null && <div className="aviso">Límite mensual de complementos SILP: {d.limite} Pz por persona.</div>}
      <div className="kpis">
        <div className="kpi"><span className="muted">Previsto en Placeta One</span><b>{eur(tot(d.previsto))}</b></div>
        <div className="kpi"><span className="muted">Pagado</span><b>{eur(tot(d.pagado))}</b></div>
        <div className="kpi"><span className="muted">Complementos SILP que entran</span><b>{eur(tot(d.silp_pendiente))}</b></div>
        <div className="kpi"><span className="muted">Nómina final prevista</span><b>{eur(tot(d.previsto) + tot(d.silp_pendiente))}</b></div>
      </div>
      {personas.length === 0 && <div className="vacio">No hay movimientos de nómina en este periodo.</div>}
      <div className="lista">{personas.map((p) => (
        <section className="card" key={p.dip}>
          <div className="row" style={{ justifyContent: "space-between" }}><h3>{p.nombre}</h3>
            </div>
          <table className="tabla"><tbody>
            {p.previsto.map((x: any, i: number) => <tr key={"v" + i}><td><span className="chip">{x.tipo === "retribucion" ? "Retribución" : "Complemento"}</span></td><td>{x.concepto}</td><td className="der">{eur(x.importe)}</td></tr>)}
            {p.silp.map((x: any) => <tr key={x.id}><td><span className="chip warn">SILP</span></td><td>{x.concepto}<br /><span className="muted">{x.descuento_pct > 0 ? `${x.bruto} Pz −${x.descuento_pct} % por agente de IA = ${x.neto} Pz` : `${x.bruto} Pz`}{x.resto > 0 ? ` · ${x.resto} Pz no entran este mes por el límite` : ""}</span></td><td className="der">{eur(x.importe)}</td></tr>)}
            {p.previsto.length + p.silp.length === 0 && <tr><td colSpan={3} className="muted">Sin conceptos previstos.</td></tr>}
          </tbody><tfoot>
            <tr><td colSpan={2} className="muted">Salario base</td><td className="der">{eur(resumen(p).base)}</td></tr>
            <tr><td colSpan={2} className="muted">Complementos en Placeta One</td><td className="der">{eur(resumen(p).comp)}</td></tr>
            <tr><td colSpan={2} className="muted">Complementos SILP (tras descuentos y límite)</td><td className="der">{eur(resumen(p).silp)}</td></tr>
            <tr><td colSpan={2}><b>Nómina final prevista</b></td><td className="der"><b>{eur(resumen(p).total)}</b></td></tr>
          </tfoot></table>
          {p.rev.length > 0 && <><span className="muted">En revisión de presidencia (no incluido en el total; importe final si se aprueba)</span><table className="tabla"><tbody>
            {p.rev.map((x: any) => <tr key={x.id}><td><span className="chip">En revisión</span></td><td>{x.concepto}<br /><span className="muted">{x.descuento_pct > 0 ? `${x.bruto} Pz −${x.descuento_pct} % por agente de IA` : `${x.bruto} Pz`}</span></td><td className="der">{eur(x.neto)}</td></tr>)}
          </tbody></table></>}
          {p.pagado.length > 0 && <><span className="muted">Pagado este mes</span><table className="tabla"><tbody>
            {p.pagado.map((x: any, i: number) => <tr key={"p" + i}><td><span className="chip ok">Pagado</span></td><td>{x.concepto}</td><td className="der">{eur(x.importe)}</td></tr>)}
          </tbody></table></>}
        </section>))}</div>
    </>}
  </>);
}
