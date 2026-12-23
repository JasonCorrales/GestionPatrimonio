import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

const records = readFileSync("src/ui/components/PatrimonyRecords.tsx", "utf8");

test("the records page no longer offers bulk Excel import or its template", () => {
  assert.doesNotMatch(records, /carga masiva|PatrimonyBulkImport|plantilla de Excel/i);
  assert.equal(existsSync("public/templates/patrimony-records-template.xlsx"), false);
});

test("the records page still exposes manual entry and history", () => {
  assert.match(records, /onClick=\{\(\) => setActiveTab\("entry"\)\}/);
  assert.match(records, /Actualizar registro.*Guardar registro/);
  assert.match(records, /onClick=\{\(\) => setActiveTab\("history"\)\}/);
  assert.match(records, /Movimientos registrados/);
});
