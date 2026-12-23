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

test("manual entry fills the panel with balanced fields and stacks them on small screens", () => {
  const styles = readFileSync("src/app/globals.css", "utf8");

  assert.match(records, /activeTab === "entry" \? \(\s*<section>\s*<form className="[^"]*\brecord-entry-form\b/);
  assert.match(records, /<label className="record-entry-wide">\s*Nota/);
  assert.match(records, /className="form-actions record-entry-wide"/);
  assert.match(styles, /\.record-entry-form\s*\{\s*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/);
  assert.match(styles, /\.record-entry-form > \.record-entry-wide\s*\{\s*grid-column: 1 \/ -1;/);
  assert.match(styles, /@media \(max-width: 640px\) \{[^}]*\.record-entry-form\s*\{\s*grid-template-columns: minmax\(0, 1fr\);/);
});
