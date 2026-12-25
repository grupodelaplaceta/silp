import { test } from "node:test";
import assert from "node:assert/strict";
import { validarControl } from "./apps.ts";

const base = { version_minima: 2, version_ultima: 3, url: "https://laplaceta.org/app.apk", mensaje: " Actualiza " };
test("admite un control correcto y todo a cero", () => {
  assert.equal(validarControl(base).mensaje, "Actualiza");
  assert.equal(validarControl({ version_minima: 0, version_ultima: 0 }).url, "");
});
test("no deja bloquear sin salida", () => {
  assert.throws(() => validarControl({ ...base, version_minima: 4 }));
  assert.throws(() => validarControl({ ...base, url: "" }));
  assert.throws(() => validarControl({ ...base, url: "http://x.es/a.apk" }));
  assert.throws(() => validarControl({ ...base, version_ultima: 2.5 }));
});
