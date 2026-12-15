import test from "node:test";
import assert from "node:assert/strict";
import { daysOf, isDay, summarize } from "./summary.ts";

const range = { from: "2026-12-01", to: "2026-12-03" };
const lead = (day: string, platform: string | null, owner: number | null, post: number | null = null) => ({
  created_at_thai: `${day}T23:30:00+00:00`, platform, sale_owner_id: owner, post_sales_owner_id: post,
});
const qt = (log: number, no: string, amount: number | string, at = "2026-12-02T01:00:00") => ({
  productivity_log_id: log, document_number: no, amount, created_at_thai: at,
});

test("counts leads, owners and Bangkok days the way the old page does", () => {
  const s = summarize(range, [lead("2026-12-01", "Facebook", 1), lead("2026-12-03", "Huawei", null, 2), lead("2026-12-03", null, null)], [], []);
  assert.deepEqual(s.leads, { total: 3, assigned: 2, unassigned: 1 });
  assert.deepEqual(s.daily.map((d) => d.count), [1, 0, 2]);
});

test("one quotation twice on a log counts once, at the newest amount", () => {
  const won = [{ id: 10, lead_id: 5, sale_id: 1, leads: { platform: "Facebook" } }, { id: 11, lead_id: 5, sale_id: 1, leads: { platform: "Facebook" } }, { id: 12, lead_id: 6, sale_id: 1, leads: { platform: "Line" } }];
  const s = summarize(range, [], won, [qt(10, "QT 1", 100), qt(10, "qt1", "250.25", "2026-12-02T02:00:00"), qt(11, "QT2", 50), qt(99, "QT3", 999)]);
  assert.deepEqual(s.sales, { closed: 2, customers: 1, value: 300.25, quotations: 3 });
  assert.deepEqual(s.platforms, [{ name: "Facebook", leads: 0, owned: 0, closed: 2, value: 300.25 }]);
});

test("returns no customer or document identifiers", () => {
  const text = JSON.stringify(summarize(range, [lead("2026-12-01", "Line", 1)], [{ id: 771, lead_id: 772, sale_id: 1, leads: { platform: "Line" } }], [qt(771, "QT-SECRET", 1)]));
  assert.doesNotMatch(text, /SECRET|771|772/);
});

test("each sale goes to whoever closed it, and the people add up to the total", () => {
  const won = [{ id: 1, lead_id: 5, sale_id: 2, leads: { platform: "Line" } }, { id: 2, lead_id: 6, sale_id: null, leads: { platform: "Line" } }];
  const team = [{ id: 1, name: "A", status: "active" }, { id: 2, name: "B", status: "inactive" }, { id: 3, name: "C", status: "inactive" }];
  const s = summarize(range, [lead("2026-12-01", "Line", 1, 1), lead("2026-12-01", "Line", 1, 2)], won, [qt(1, "Q1", 70), qt(2, "Q2", 30)], team);
  assert.deepEqual(s.sellers, [
    { name: "B", leads: 1, closed: 1, value: 70 },
    { name: "ไม่ระบุเซลส์", leads: 0, closed: 1, value: 30 },
    { name: "A", leads: 2, closed: 0, value: 0 },
  ]);
  assert.equal(s.sellers.reduce((n, p) => n + p.value, 0), s.sales.value);
});

test("days", () => {
  assert.equal(isDay("2026-02-30"), false);
  assert.equal(isDay("2026-12-01"), true);
  assert.equal(daysOf("2026-11-30", "2026-12-02").length, 3);
});
