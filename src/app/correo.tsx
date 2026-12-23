"use client";
import { useEffect, useState } from "react";
import { resumen, diaMadrid } from "@/lib/correo";

type Api = (url: string, method?: string, body?: unknown) => Promise<any>;
const REVISION: Record<string, string> = { pendiente: "Pendiente", en_revision: "En revisión", adherida: "Adherida", rechazada: "Rechazada" };
const CHIP: Record<string, string> = { correcto: "chip ok", aviso: "chip warn", incidencia: "chip bad" };
const corta = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("es-ES", { day: "numeric", month: "short" });

const num = (n: number) => n.toLocaleString("es-ES");
const SERIES = [["p0", "P0 · Seguridad y altas"], ["p1", "P1 · Urgente"], ["p2", "P2 · Comunicaciones"], ["p3", "P3 · Boletines"]] as const;

/** Barras apiladas por día, en HTML: se adaptan al ancho sin deformar texto. */
function Grafico({ dias }: { dias: ReturnType<typeof resumen>["dias"] }) {
  const [sel, setSel] = useState<number | null>(null);
  const suma = (d: (typeof dias)[number]) => d.p0 + d.p1 + d.p2 + d.p3;
  const bruto = Math.max(1, ...dias.map(suma)), paso = 10 ** Math.floor(Math.log10(bruto));
  const max = Math.max(4, Math.ceil(bruto / paso) * paso);
  const d = sel === null ? null : dias[sel];
  return (<figure className="graf">
    <div className="leyenda">{SERIES.map(([k, t]) => <span key={k}><i className={k} />{t}</span>)}</div>
    <p className="lectura" aria-live="polite">{d
      ? <><b>{corta(d.dia)}: {num(suma(d))}</b>{d.registros ? ` · P0 ${num(d.p0)} · P1 ${num(d.p1)} · P2 ${num(d.p2)} · P3 ${num(d.p3)}` : " · sin registros"}</>
      : "Toca o pasa el cursor por un día para ver el detalle."}</p>
    <div className="plot" onMouseLeave={() => setSel(null)}>
      {[1, 0.5].map((f) => <span className="guia" key={f} style={{ bottom: `${f * 100}%` }}><em>{num(max * f)}</em></span>)}
      {dias.map((x, i) => (
        <button key={x.dia} className="dia" aria-label={`${corta(x.dia)}: ${suma(x)} correos`} aria-pressed={sel === i} onMouseEnter={() => setSel(i)} onFocus={() => setSel(i)} onClick={() => setSel(i)}>
          {SERIES.map(([k]) => x[k] > 0 && <i key={k} className={k} style={{ height: `${(x[k] / max) * 100}%` }} />)}
        </button>))}
    </div>
    <div className="ejex"><span>{corta(dias[0].dia)}</span><span>{corta(dias[Math.floor(dias.length / 2)].dia)}</span><span>{corta(dias[dias.length - 1].dia)}</span></div>
  </figure>);
}

export function Correo({ api, gente, setErr }: { api: Api; gente: { dip: string; nombre: string }[]; setErr: (m: string) => void }) {
  const [d, setD] = useState<any>(null);
  const [fallo, setFallo] = useState("");
  const [token, setToken] = useState<{ nombre: string; valor: string } | null>(null);
  const [notas, setNotas] = useState<Record<string, string>>({});
  const [nuevo, setNuevo] = useState("");
  const [vista, setVista] = useState<"resumen" | "revisar" | "registro" | "plataformas">("resumen");
  const [dias, setDias] = useState(30);
  const [filtro, setFiltro] = useState("");
  const cargar = () => api("/api/correo").then((j) => { setD(j); setFallo(""); }).catch((e) => setFallo(e.message));
  useEffect(() => { cargar(); }, []);
  const hacer = async (body: object) => { setErr(""); try { const j = await api("/api/correo", "POST", body); await cargar(); return j; } catch (e: any) { setErr(e.message); } };
  if (fallo) return <div className="err" role="alert">{fallo}</div>;
  if (!d) return <p className="muted">Cargando…</p>;

  const nombre = (slug: string) => d.plataformas.find((p: any) => p.slug === slug)?.nombre ?? slug;
  const persona = (dip: string) => gente.find((g) => g.dip === dip)?.nombre ?? dip;
  const pendientes = [
    ...d.registros.filter((r: any) => !r.firmado_en && r.estado !== "correcto"),
    ...d.plataformas.flatMap((p: any) => p.sin_registro.map((dia: string) => ({ plataforma: p.slug, dia, estado: "incidencia", motivos: ["Sin registro"] }))),
  ].sort((a: any, b: any) => b.dia.localeCompare(a.dia));
  const correctos = d.registros.filter((r: any) => !r.firmado_en && r.estado === "correcto").length;
  const total = (r: any) => r.p0 + r.p1 + r.p2 + r.p3;
  const filas = d.registros.filter((r: any) => !filtro || r.plataforma === filtro);
  const faltan = d.plataformas.flatMap((p: any) => p.sin_registro.map((dia: string) => ({ plataforma: p.slug, dia }))).filter((x: any) => !filtro || x.plataforma === filtro);
  const est = resumen(filas, faltan, dias, diaMadrid());
  // Pico de cada plataforma en el periodo frente a su tope aprobado.
  const uso = d.plataformas.map((p: any) => ({ ...p, pico: resumen(d.registros.filter((r: any) => r.plataforma === p.slug), [], dias).pico, activa: p.conectada || d.registros.some((r: any) => r.plataforma === p.slug) }))
    .sort((a: any, b: any) => Number(b.activa) - Number(a.activa) || b.pico / b.tope - a.pico / a.tope);
  const selector = (
    <select aria-label="Plataforma" value={filtro} onChange={(e) => setFiltro(e.target.value)} style={{ width: "auto" }}>
      <option value="">Todas las plataformas</option>{d.plataformas.map((p: any) => <option key={p.slug} value={p.slug}>{p.nombre}</option>)}
    </select>);

  return (<>
    <div className="hero"><h1>Correo electrónico</h1><p>Cifras diarias de envío de cada plataforma. Aquí no llegan direcciones, asuntos ni contenido.</p></div>

    <div className="tabs">
      {([["resumen", "Resumen"], ["revisar", `Por revisar (${pendientes.length})`], ["registro", "Registro"], ["plataformas", "Plataformas"]] as const).map(([k, t]) =>
        <button key={k} className="tab" aria-pressed={vista === k} onClick={() => setVista(k)}>{t}</button>)}
    </div>

    {vista === "resumen" && <>
      <div className="row" style={{ marginBottom: 14 }}>
        {[7, 30].map((n) => <button key={n} className="tab" aria-pressed={dias === n} onClick={() => setDias(n)}>{n} días</button>)}
        {selector}
      </div>
      <div className="kpis cuatro">
        <div className="kpi"><span className="muted">Correos enviados</span><b>{num(est.total)}</b><span className="muted">{num(est.codigos)} códigos de alta</span></div>
        <div className="kpi"><span className="muted">Mayor pico en 24 h</span><b>{num(est.pico)}</b><span className="muted">en una plataforma</span></div>
        <div className="kpi"><span className="muted">Días sin incidencia</span><b>{est.sinIncidencia === null ? "—" : est.sinIncidencia + " %"}</b><span className="muted">{num(est.sinRegistro)} sin registro</span></div>
        <div className="kpi"><span className="muted">Correos fallidos</span><b>{num(est.fallidos)}</b><span className="muted">en el periodo</span></div>
      </div>
      <div className="sec"><h2>Envíos por día y prioridad</h2>
        {est.total === 0 ? <div className="vacio">No hay envíos registrados en este periodo.</div> : <Grafico key={dias + filtro} dias={est.dias} />}
      </div>
      <div className="sec"><h2>Uso del tope por plataforma</h2>
        <p className="muted" style={{ marginTop: 0 }}>Mayor envío en 24 horas del periodo frente al tope aprobado.</p>
        {uso.map((p: any) => { const pct = Math.round((p.pico / p.tope) * 100); return (
          <div className="uso" key={p.slug}>
            <span>{p.nombre}</span>
            <span className="medidor"><i className={pct > 100 ? "bad" : pct > 70 ? "warn" : ""} style={{ width: `${Math.min(100, pct)}%` }} /></span>
            <span className="muted">{p.activa ? <>{num(p.pico)} de {num(p.tope)} · {pct} %{pct > 100 ? " · supera el tope" : pct > 70 ? " · cerca del tope" : ""}</> : "Sin conectar"}</span>
          </div>); })}
      </div>
    </>}

    {vista === "revisar" && (pendientes.length === 0 ? <div className="vacio">Sin avisos ni incidencias pendientes.</div> :
      <div className="lista">{pendientes.map((r: any) => { const k = `${r.plataforma}:${r.dia}`; return (
        <div className="card" key={k} style={{ marginBottom: 0 }}>
          <div className="row" style={{ justifyContent: "space-between" }}><h3>{nombre(r.plataforma)} · {corta(r.dia)}</h3><span className={CHIP[r.estado]}>{r.estado}</span></div>
          <p className="muted" style={{ margin: 0 }}>{r.motivos.join(" · ")}</p>
          <div className="row" style={{ flexWrap: "nowrap" }}>
            <input aria-label="Nota de auditoría" placeholder={r.estado === "incidencia" ? "Nota (obligatoria)" : "Nota"} value={notas[k] ?? ""} onChange={(e) => setNotas({ ...notas, [k]: e.target.value })} />
            <button className="btn sm ac" onClick={() => hacer({ accion: "firmar", plataforma: r.plataforma, dia: r.dia, nota: notas[k] })}>Firmar</button>
          </div>
        </div>); })}</div>)}

    {vista === "registro" && <>
      <div className="row" style={{ marginBottom: 14 }}>{selector}
        {correctos > 0 && <button className="btn sm" onClick={() => hacer({ accion: "cerrar_correctos" })}>Cerrar días correctos de todas ({correctos})</button>}
      </div>
      {filas.length === 0 ? <div className="vacio">Todavía no ha llegado ningún registro.</div> :
        <div className="listado desliza"><table className="tabla registro"><thead><tr><th>Día</th><th>Plataforma</th><th>P0</th><th>P1</th><th>P2</th><th>P3</th><th>Total</th><th>Pico 24 h</th><th>En cola</th><th>Fallidos</th><th>Estado</th><th>Firma</th></tr></thead>
          <tbody>{filas.map((r: any) => (<tr key={r.plataforma + r.dia}><td>{corta(r.dia)}</td><td>{nombre(r.plataforma)}</td><td>{num(r.p0)}</td><td>{num(r.p1)}</td><td>{num(r.p2)}</td><td>{num(r.p3)}</td><td><b>{num(total(r))}</b></td><td>{num(r.pico_24h)}</td><td>{num(r.en_cola)}</td><td>{num(r.fallidos)}</td>
            <td><span className={CHIP[r.estado]} title={r.motivos.join(" · ")}>{r.estado}</span></td><td>{r.firmado_en ? <span title={r.nota}>{persona(r.firmado_por)}</span> : <span className="muted">Sin firmar</span>}</td></tr>))}</tbody></table></div>}
    </>}

    {vista === "plataformas" && <>
    {token && <div className="card" style={{ marginBottom: 12 }}><p style={{ margin: 0 }}><b>Token de {token.nombre}. Cópialo ahora:</b> no se volverá a mostrar. Guárdalo solo en las variables del servidor.</p><div className="code">{token.valor}</div></div>}
    <div className="listado">{d.plataformas.map((p: any) => (
      <div className="fila" key={p.slug} style={{ flexWrap: "wrap" }}>
        <span><b>{p.nombre}</b><br /><span className="muted">{p.buzon} · tope {p.tope} · {p.conectada ? "conectada" : "sin conectar"}</span></span>
        {d.presidencia ? <span className="row" style={{ gap: 8 }}>
          <select aria-label={`Revisión de ${p.nombre}`} value={p.revision} onChange={(e) => hacer({ accion: "plataforma", plataforma: p.slug, tope: p.tope, revision: e.target.value })}>{Object.entries(REVISION).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          <input aria-label={`Tope de ${p.nombre}`} type="number" min={1} max={1000} defaultValue={p.tope} style={{ width: 90 }} onBlur={(e) => Number(e.target.value) !== p.tope && hacer({ accion: "plataforma", plataforma: p.slug, tope: Number(e.target.value), revision: p.revision })} />
          <button className="btn sm ghost" onClick={async () => { if (p.conectada && !confirm(`El token actual de ${p.nombre} dejará de funcionar. ¿Continuar?`)) return; const j = await hacer({ accion: "token", plataforma: p.slug }); if (j) setToken({ nombre: p.nombre, valor: j.token }); }}>{p.conectada ? "Cambiar token" : "Conectar"}</button>
        </span> : <span className="chip">{REVISION[p.revision]}</span>}
      </div>))}</div>

    {d.presidencia && <><h2 style={{ margin: "26px 0 10px" }}>Personas de auditoría</h2>
      <div className="card" style={{ maxWidth: 520 }}>
        <div className="row">{d.auditores.length === 0 && <span className="muted">Nadie nombrado: revisa presidencia.</span>}{d.auditores.map((dip: string) => <span className="chip" key={dip}>{persona(dip)} <button className="btn sm ghost" onClick={() => hacer({ accion: "auditor", dip, quitar: true })}>Quitar</button></span>)}</div>
        <div className="row" style={{ flexWrap: "nowrap" }}><select aria-label="Persona" value={nuevo} onChange={(e) => setNuevo(e.target.value)}><option value="">Elegir persona…</option>{gente.filter((g) => !d.auditores.includes(g.dip)).map((g) => <option key={g.dip} value={g.dip}>{g.nombre}</option>)}</select>
          <button className="btn sm" disabled={!nuevo} onClick={() => hacer({ accion: "auditor", dip: nuevo }).then(() => setNuevo(""))}>Nombrar</button></div>
      </div></>}
    </>}
  </>);
}
