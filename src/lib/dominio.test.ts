import test from "node:test";
import assert from "node:assert/strict";
import { transicion, periodo, periodoNomina, type Solicitud } from "./dominio.ts";

const base: Solicitud = { estado: "pendiente", pz_propuesto: 50, pz_decidido: null, disputa_hasta: null };
const t0 = new Date("2027-03-10T10:00:00Z");

test("aprobar es firme con el importe propuesto", () => {
  const r = transicion(base, { t: "aprobar" }, t0);
  assert.equal(r.estado, "aprobada");
  assert.equal(r.pz_decidido, 50);
});
test("modificar abre plazo de 7 días", () => {
  const r = transicion(base, { t: "modificar", pz: 30 }, t0);
  assert.equal(r.estado, "en_plazo");
  assert.equal(r.disputa_hasta, "2027-03-17T10:00:00.000Z");
});
test("modificar con el mismo importe falla", () => {
  assert.throws(() => transicion(base, { t: "modificar", pz: 50 }, t0));
});
test("denegar y aceptar deja rechazada", () => {
  const d = transicion(base, { t: "denegar" }, t0);
  assert.equal(transicion(d, { t: "aceptar" }, t0).estado, "rechazada");
});
test("vencer solo tras el plazo", () => {
  const m = transicion(base, { t: "modificar", pz: 30 }, t0);
  assert.throws(() => transicion(m, { t: "vencer" }, t0));
  const r = transicion(m, { t: "vencer" }, new Date("2027-03-18T00:00:00Z"));
  assert.equal(r.estado, "aprobada");
  assert.equal(r.pz_decidido, 30);
});
test("no se disputa fuera de plazo", () => {
  const m = transicion(base, { t: "denegar" }, t0);
  assert.throws(() => transicion(m, { t: "disputar" }, new Date("2027-03-20T00:00:00Z")));
});
test("disputa se resuelve una sola vez", () => {
  const m = transicion(base, { t: "denegar" }, t0);
  const d = transicion(m, { t: "disputar" }, t0);
  const r = transicion(d, { t: "resolver", pz: 40 }, t0);
  assert.equal(r.estado, "aprobada");
  assert.throws(() => transicion(r, { t: "disputar" }, t0));
});
test("remitir solo lo aprobado", () => {
  assert.throws(() => transicion(base, { t: "remitir" }, t0));
  const a = transicion(base, { t: "aprobar" }, t0);
  assert.equal(transicion(a, { t: "remitir" }, t0).estado, "remitida");
});
test("periodo usa hora de Madrid", () => {
  assert.equal(periodo(new Date("2027-01-31T23:30:00Z")), "2027-02");
});
test("el complemento entra en la nómina del mes si no está cerrada", () => {
  assert.equal(periodoNomina(new Date("2027-03-10T10:00:00Z"), new Set()), "2027-03");
});
test("si el mes ya se cerró, va a la siguiente (también en diciembre)", () => {
  assert.equal(periodoNomina(new Date("2027-03-28T10:00:00Z"), new Set(["2027-03"])), "2027-04");
  assert.equal(periodoNomina(new Date("2027-12-28T10:00:00Z"), new Set(["2027-12"])), "2028-01");
});

import { importeNeto, cabe, repartirLimite, destinoResto } from "./dominio.ts";
test("descuento del 75 % deja el 25 %", () => {
  assert.equal(importeNeto(100, 75), 25);
  assert.equal(importeNeto(150, 0), 150);
  assert.equal(importeNeto(30, 75), 8);
});
test("cabe bajo el límite", () => {
  assert.equal(cabe(null, 9999, 500), true);
  assert.equal(cabe(100, 60, 40), true);
  assert.equal(cabe(100, 60, 41), false);
  assert.equal(cabe(100, 100, 0), false);
});
test("el límite reparte y arrastra el resto", () => {
  const r = repartirLimite([{ id: "a", dip: "X", restante: 60 }, { id: "b", dip: "X", restante: 60 }, { id: "c", dip: "Y", restante: 60 }], 100, {});
  assert.deepEqual(r, [{ id: "a", pagar: 60, resto: 0 }, { id: "b", pagar: 40, resto: 20 }, { id: "c", pagar: 60, resto: 0 }]);
});
test("lo ya enviado ese mes cuenta", () => {
  const r = repartirLimite([{ id: "a", dip: "X", restante: 50 }], 100, { X: 80 });
  assert.deepEqual(r, [{ id: "a", pagar: 20, resto: 30 }]);
  assert.equal(repartirLimite([{ id: "a", dip: "X", restante: 50 }], 100, { X: 100 })[0].pagar, 0);
});
test("la baja de contrato ignora el límite", () => {
  const r = repartirLimite([{ id: "a", dip: "X", restante: 500 }], 100, { X: 100 }, new Set(["X"]));
  assert.deepEqual(r, [{ id: "a", pagar: 500, resto: 0 }]);
});
test("sin límite se paga todo", () => {
  assert.equal(repartirLimite([{ id: "a", dip: "X", restante: 9000 }], null, {})[0].pagar, 9000);
});
test("destino de lo que no cabe", () => {
  assert.equal(destinoResto("diferir"), "diferir");
  assert.equal(destinoResto("bloquear"), "diferir");
  assert.equal(destinoResto("no_remunerar"), "descartar");
});

import { repartoIgual, pzParticipante } from "./dominio.ts";
test("reparto igual suma 100 y el resto va a quien lleva la tarea", () => {
  const r = repartoIgual(["A", "B", "C"], "B");
  assert.equal(r.reduce((t, x) => t + x.porcentaje, 0), 100);
  assert.equal(r.find((x) => x.dip === "B")!.porcentaje, 34);
  assert.equal(pzParticipante(150, 40), 60);
});
