"use client";
import { useEffect, useState } from "react";

type Api = (url: string, method?: string, body?: unknown) => Promise<any>;

/** Innovación > Control de aplicaciones: qué versión se publica, cuál se bloquea y qué mensaje se enseña. */
export function ControlApps({ api, setErr }: { api: Api; setErr: (m: string) => void }) {
  const [apps, setApps] = useState<any[] | null>(null);
  const [fallo, setFallo] = useState("");
  const cargar = () => api("/api/apps").then((j) => { setApps(j.apps); setFallo(""); }).catch((e) => setFallo(e.message));
  useEffect(() => { cargar(); }, []);
  if (fallo) return <div className="err" role="alert">{fallo}</div>;
  if (!apps) return <p className="muted">Cargando…</p>;
  return <>{apps.map((a) => <Ficha key={a.slug + a.actualizado_en} app={a} guardar={async (cambios) => { setErr(""); try { await api("/api/apps", "PUT", { slug: a.slug, ...cambios }); await cargar(); } catch (e: any) { setErr(e.message); } }} />)}</>;
}

function Ficha({ app, guardar }: { app: any; guardar: (c: object) => Promise<void> }) {
  const [f, setF] = useState({ version_ultima: String(app.version_ultima), version_minima: String(app.version_minima), url: app.url, mensaje: app.mensaje });
  const campo = (k: keyof typeof f, titulo: string, extra: object = {}) =>
    <label style={{ display: "grid", gap: 4 }}><span className="muted">{titulo}</span><input value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} {...extra} /></label>;
  const enviar = () => {
    const min = Number(f.version_minima);
    if (min > Number(app.version_minima) && !confirm(`Las versiones de ${app.nombre} anteriores a la ${min} dejarán de funcionar. ¿Continuar?`)) return;
    guardar(f);
  };
  return (
    <div className="card" style={{ display: "grid", gap: 12 }}>
      <div className="row" style={{ justifyContent: "space-between" }}><h3>{app.nombre}</h3>
        <span className={app.version_minima > 0 ? "chip warn" : "chip"}>{app.version_minima > 0 ? `Bloqueadas las anteriores a ${app.version_minima}` : "Sin bloqueo"}</span></div>
      {campo("version_ultima", "Última versión publicada (versionCode). 0: no avisar", { type: "number", min: 0 })}
      {campo("version_minima", "Versión mínima permitida. Las anteriores quedan bloqueadas", { type: "number", min: 0 })}
      {campo("url", "Enlace del botón «Actualizar»", { type: "url", placeholder: "https://…" })}
      <label style={{ display: "grid", gap: 4 }}><span className="muted">Mensaje que se enseña junto a «Actualizar» y «Cerrar»</span>
        <textarea rows={3} maxLength={500} value={f.mensaje} onChange={(e) => setF({ ...f, mensaje: e.target.value })} /></label>
      <div><button className="btn ac" onClick={enviar}>Guardar</button></div>
    </div>
  );
}
