"use client";
import { useEffect, useState } from "react";

type Api = (url: string, method?: string, body?: unknown) => Promise<any>;
const REVISION: Record<string, string> = { pendiente: "Pendiente", en_revision: "En revisión", adherida: "Adherida", rechazada: "Rechazada" };
const CHIP: Record<string, string> = { correcto: "chip ok", aviso: "chip warn", incidencia: "chip bad" };
const corta = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("es-ES", { day: "numeric", month: "short" });

export function Correo({ api, gente, setErr }: { api: Api; gente: { dip: string; nombre: string }[]; setErr: (m: string) => void }) {
  const [d, setD] = useState<any>(null);
  const [fallo, setFallo] = useState("");
  const [token, setToken] = useState<{ nombre: string; valor: string } | null>(null);
  const [notas, setNotas] = useState<Record<string, string>>({});
  const [nuevo, setNuevo] = useState("");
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

  return (<>
    <div className="hero"><h1>Correo electrónico</h1><p>Cifras diarias de envío de cada plataforma. Aquí no llegan direcciones, asuntos ni contenido.</p></div>

    <h2 style={{ margin: "26px 0 10px" }}>Por revisar ({pendientes.length})</h2>
    {pendientes.length === 0 ? <div className="vacio">Sin avisos ni incidencias pendientes.</div> :
      <div className="lista">{pendientes.map((r: any) => { const k = `${r.plataforma}:${r.dia}`; return (
        <div className="card" key={k}>
          <div className="row" style={{ justifyContent: "space-between" }}><h3>{nombre(r.plataforma)} · {corta(r.dia)}</h3><span className={CHIP[r.estado]}>{r.estado}</span></div>
          <p className="muted" style={{ margin: 0 }}>{r.motivos.join(" · ")}</p>
          <div className="row" style={{ flexWrap: "nowrap" }}>
            <input aria-label="Nota de auditoría" placeholder={r.estado === "incidencia" ? "Nota (obligatoria)" : "Nota"} value={notas[k] ?? ""} onChange={(e) => setNotas({ ...notas, [k]: e.target.value })} />
            <button className="btn sm ac" onClick={() => hacer({ accion: "firmar", plataforma: r.plataforma, dia: r.dia, nota: notas[k] })}>Firmar</button>
          </div>
        </div>); })}</div>}

    <h2 style={{ margin: "26px 0 10px" }}>Registro de los últimos 35 días</h2>
    {correctos > 0 && <p><button className="btn sm" onClick={() => hacer({ accion: "cerrar_correctos" })}>Cerrar días correctos ({correctos})</button></p>}
    {d.registros.length === 0 ? <div className="vacio">Todavía no ha llegado ningún registro.</div> :
      <div style={{ overflowX: "auto" }}><table className="tabla"><thead><tr><th>Día</th><th>Plataforma</th><th>P0</th><th>P1</th><th>P2</th><th>P3</th><th>Total</th><th>Pico 24 h</th><th>En cola</th><th>Fallidos</th><th>Estado</th><th>Firma</th></tr></thead>
        <tbody>{d.registros.map((r: any) => (<tr key={r.plataforma + r.dia}><td>{corta(r.dia)}</td><td>{nombre(r.plataforma)}</td><td>{r.p0}</td><td>{r.p1}</td><td>{r.p2}</td><td>{r.p3}</td><td><b>{total(r)}</b></td><td>{r.pico_24h}</td><td>{r.en_cola}</td><td>{r.fallidos}</td>
          <td><span className={CHIP[r.estado]} title={r.motivos.join(" · ")}>{r.estado}</span></td><td>{r.firmado_en ? <span title={r.nota}>{persona(r.firmado_por)}</span> : <span className="muted">Sin firmar</span>}</td></tr>))}</tbody></table></div>}

    <h2 style={{ margin: "26px 0 10px" }}>Plataformas</h2>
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
  </>);
}
