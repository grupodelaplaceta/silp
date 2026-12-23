import test from "node:test";
import assert from "node:assert/strict";
import { validar, evaluar, diasSinRegistro, resumen, type Cifras } from "./correo.ts";

const c: Cifras = { p0: 10, p1: 20, p2: 30, p3: 40, codigos_alta: 5, pico_24h: 100, tope_aplicado: 1000, en_cola: 0, fallidos: 0, bloqueos: 0, fuera_de_tramo: 0 };
const hoy = "2026-12-23";

test("un día normal es correcto", () => assert.equal(evaluar(c, 1000).estado, "correcto"));
test("aviso por encima del 70 % y no justo en 700", () => {
  assert.equal(evaluar({ ...c, pico_24h: 700 }, 1000).estado, "correcto");
  assert.equal(evaluar({ ...c, pico_24h: 701 }, 1000).estado, "aviso");
});
test("los aplazados dan aviso", () => assert.equal(evaluar({ ...c, en_cola: 3 }, 1000).estado, "aviso"));
test("incidencias: tope, configuración, bloqueo, tramo y códigos", () => {
  for (const x of [{ pico_24h: 1001 }, { p3: 2000 }, { tope_aplicado: 2000 }, { bloqueos: 1 }, { fuera_de_tramo: 1 }, { p0: 400, codigos_alta: 301 }])
    assert.equal(evaluar({ ...c, ...x }, 1000).estado, "incidencia", JSON.stringify(x));
});
test("rechaza datos personales, días sin terminar y cifras raras", () => {
  const ok = { dia: "2026-12-22", ...c };
  assert.equal(validar(ok, hoy).dia, "2026-12-22");
  for (const mal of [{ ...ok, email: "a@b.es" }, { ...ok, dia: hoy }, { ...ok, dia: "2026-02-31" }, { ...ok, dia: "2026-01-01" }, { ...ok, p1: -1 }, { ...ok, p1: "3" }, { ...ok, codigos_alta: 50 }])
    assert.throws(() => validar(mal, hoy), JSON.stringify(mal));
});
test("detecta los días sin registro", () => {
  assert.deepEqual(diasSinRegistro("2026-12-20", ["2026-12-21"], hoy), ["2026-12-20", "2026-12-22"]);
  assert.deepEqual(diasSinRegistro(null, [], hoy), []);
  assert.equal(diasSinRegistro("2020-01-01", [], hoy).length, 35);
});

test("resume el periodo y cuenta los días que faltan", () => {
  const f = (dia: string, estado: "correcto" | "incidencia") => ({ ...c, plataforma: "edu", dia, estado, firmado_en: null });
  const r = resumen([f("2026-12-22", "correcto"), f("2026-12-21", "incidencia"), f("2026-12-01", "correcto")], [{ plataforma: "edu", dia: "2026-12-20" }], 7, hoy);
  assert.equal(r.dias.length, 7);
  assert.equal(r.total, 200);
  assert.equal(r.sinIncidencia, 33);
  assert.equal(r.sinRegistro, 1);
  assert.equal(resumen([], [], 7, hoy).sinIncidencia, null);
});
