import test from "node:test";
import assert from "node:assert/strict";
import { executiveDetail, kwSizeOf, provinceOf } from "./executive.ts";

const range = { from: "2026-12-01", to: "2026-12-02" };
const lead = (id: number, category: string | null, region: string | null, ppa = false) => ({ id, category, region, is_from_ppa_project: ppa });
const won = (id: number, lead_id: number, category: string, kw: string | null) => ({ id, lead_id, interested_kw_size: kw, leads: { category } });
const qt = (log: number, no: string, amount: number) => ({ productivity_log_id: log, document_number: no, amount, created_at_thai: "2026-12-01" });

test("splits leads, quotations and sales by category, and kW by Package only", () => {
  const e = executiveDetail(
    range,
    [lead(1, "Package", "กรุงเทพ", true), lead(2, "Package", "เชียงใหม่"), lead(3, "Wholesale", null)],
    [won(10, 1, "Package", "5.5 kW"), won(11, 9, "Wholesale", "99 kW"), won(12, 2, "Package", "8 kW")],
    [qt(10, "QT1", 100), qt(10, "qt 1", 100), qt(11, "QT2", 50), qt(13, "QT3", 7)],
    [{ id: 10, leads: { category: "Package" } }, { id: 11, leads: { category: "Wholesale" } }, { id: 13, leads: { category: "Package" } }],
    [{ created_at_thai: "2026-12-02T10:00:00" }],
  );
  assert.equal(e.ppaLeads, 1);
  assert.equal(e.closedLeads, 2); // log 12 has no quotation
  assert.deepEqual(e.categories, [
    { name: "Package", leads: 2, closedLeads: 1, closed: 1, value: 100, quotations: 2 },
    { name: "Wholesale", leads: 1, closedLeads: 1, closed: 1, value: 50, quotations: 1 },
  ]);
  assert.deepEqual(e.kwSizes, [{ size: "5.5 kW", count: 1 }]);
  assert.deepEqual(e.dailyClosed.map((d) => d.count), [0, 1]);
  // Lead 9 came in before the range, so no province takes its close.
  assert.deepEqual(e.provinces.map((p) => [p.name, p.leads, p.closedLeads]), [["กรุงเทพมหานคร", 1, 1], ["เชียงใหม่", 1, 0], ["ไม่ระบุ", 1, 0]]);
});

test("free text never gets out", () => {
  assert.equal(provinceOf("99/1 ถ.สุขุมวิท กรุงเทพมหานคร"), "ไม่ระบุ");
  assert.equal(provinceOf("จ. ระยอง"), "ระยอง");
  assert.equal(kwSizeOf("โทรหาคุณสมชาย 0812345678"), "อื่น ๆ");
  assert.equal(kwSizeOf("081-234-5678"), "อื่น ๆ");
  assert.equal(kwSizeOf("10.45 kW"), "10.45 kW");
  assert.equal(kwSizeOf("มากกว่า 100kW"), "มากกว่า 100kW");
  assert.equal(kwSizeOf(" "), null);
});
