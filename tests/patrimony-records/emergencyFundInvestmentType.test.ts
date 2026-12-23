import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("accepts emergency_fund through the existing monthly record validation path", () => {
  const service = readFileSync("src/application/use-cases/PatrimonyRecordService.ts", "utf8");

  assert.match(service, /\["fixed_income", "variable_income", "emergency_fund"\]\.includes\(input\.investmentType\)/);
});

test("offers Fondo de emergencia in the monthly record form", () => {
  const records = readFileSync("src/ui/components/PatrimonyRecords.tsx", "utf8");

  assert.match(records, /<option value="emergency_fund">Fondo de emergencia<\/option>/);
});

test("keeps fixed income as the default in the monthly record form", () => {
  const records = readFileSync("src/ui/components/PatrimonyRecords.tsx", "utf8");
  assert.match(records, /useState<InvestmentTypeFormValue>\("fixed_income"\)/);
});
