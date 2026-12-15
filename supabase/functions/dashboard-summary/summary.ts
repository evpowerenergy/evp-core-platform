/**
 * The Executive Dashboard's figures as counts and sums, pure. The rules are the
 * page's own (ExecutiveDashboard.tsx, getSalesDataInPeriod in salesUtils.ts), so
 * both screens must agree. No customer detail leaves this file: no name, phone,
 * LINE ID, lead id or quotation number. Sales staff are named.
 */
export type LeadRow = {
  created_at_thai: string | null;
  platform: string | null;
  sale_owner_id: number | null;
  post_sales_owner_id: number | null;
};
export type LogRow = { id: number };
export type WonLogRow = { id: number; lead_id: number; sale_id: number | null; leads: { platform: string | null } };
export type SellerRow = { id: number; name: string | null; status: string | null };
export type QuotationRow = {
  productivity_log_id: number;
  document_number: string | null;
  amount: number | string | null;
  created_at_thai: string | null;
};

const NO_PLATFORM = "ไม่ระบุช่องทาง";
const NO_SELLER = "ไม่ระบุเซลส์";
export const docKey = (n: string | null) => (n ?? "").toLowerCase().replace(/\s+/g, "");

/** One quotation entered twice on a log counts once, at its newest amount. */
export function quotationsByLog(quotations: QuotationRow[]) {
  const byLog = new Map<number, Map<string, QuotationRow>>();
  for (const q of quotations) {
    const docs = byLog.get(q.productivity_log_id) ?? new Map<string, QuotationRow>();
    byLog.set(q.productivity_log_id, docs);
    const seen = docs.get(docKey(q.document_number));
    if (!seen || (q.created_at_thai ?? "") > (seen.created_at_thai ?? "")) docs.set(docKey(q.document_number), q);
  }
  return (logId: number) => {
    const docs = [...(byLog.get(logId)?.values() ?? [])];
    return { count: docs.length, amount: docs.reduce((sum, q) => sum + (Number(q.amount) || 0), 0) };
  };
}

export function isDay(value: string | null): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const at = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === value;
}

/** Every day of the range, so a day without leads is a zero and not a gap. */
export function daysOf(from: string, to: string): string[] {
  const days: string[] = [];
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`); t += 86_400_000) {
    days.push(new Date(t).toISOString().slice(0, 10));
  }
  return days;
}

export function summarize(
  range: { from: string; to: string },
  leads: LeadRow[],
  wonLogs: WonLogRow[],
  quotations: QuotationRow[],
  team: SellerRow[] = [],
) {
  const daily = new Map(daysOf(range.from, range.to).map((d) => [d, 0]));
  const platforms = new Map<string, { name: string; leads: number; owned: number; closed: number; value: number }>();
  const platform = (name: string | null) => {
    const key = name?.trim() || NO_PLATFORM;
    const row = platforms.get(key) ?? { name: key, leads: 0, owned: 0, closed: 0, value: 0 };
    platforms.set(key, row);
    return row;
  };

  // Keyed by id: two people may share a name. Active staff show even at zero.
  const sellers = new Map<number | null, { name: string; leads: number; closed: number; value: number }>();
  const names = new Map(team.map((m) => [m.id, m.name?.trim() || NO_SELLER]));
  const seller = (id: number | null) => {
    const row = sellers.get(id) ?? { name: (id !== null && names.get(id)) || NO_SELLER, leads: 0, closed: 0, value: 0 };
    sellers.set(id, row);
    return row;
  };
  for (const m of team) if (m.status === "active") seller(m.id);

  let assigned = 0;
  for (const l of leads) {
    if (l.sale_owner_id || l.post_sales_owner_id) assigned += 1;
    // A lead with both an owner and an after-sales owner counts once for each person.
    for (const id of new Set([l.sale_owner_id, l.post_sales_owner_id])) if (id) seller(id).leads += 1;
    const source = platform(l.platform);
    source.leads += 1;
    // The own/partner cards count only leads a sales person holds.
    if (l.sale_owner_id) source.owned += 1;
    // *_thai already holds Bangkok wall time: its text is read, never converted.
    const day = (l.created_at_thai ?? "").slice(0, 10);
    if (daily.has(day)) daily.set(day, daily.get(day)! + 1);
  }

  const newestOf = quotationsByLog(quotations);

  let closed = 0;
  let value = 0;
  const customers = new Set<number>();
  for (const log of wonLogs) {
    const { count, amount } = newestOf(log.id);
    if (count === 0) continue;
    closed += count;
    value += amount;
    customers.add(log.lead_id);
    const row = platform(log.leads.platform);
    row.closed += count;
    row.value += amount;
    const by = seller(log.sale_id);
    by.closed += count;
    by.value += amount;
  }

  return {
    ...range,
    leads: { total: leads.length, assigned, unassigned: leads.length - assigned },
    sales: {
      closed,
      customers: customers.size,
      value: Math.round(value * 100) / 100,
      quotations: new Set(quotations.map((q) => docKey(q.document_number)).filter(Boolean)).size,
    },
    daily: [...daily].map(([day, count]) => ({ day, count })),
    platforms: [...platforms.values()]
      .map((p) => ({ ...p, value: Math.round(p.value * 100) / 100 }))
      .sort((a, b) => b.leads - a.leads || b.value - a.value),
    sellers: [...sellers.values()]
      .map((p) => ({ ...p, value: Math.round(p.value * 100) / 100 }))
      .sort((a, b) => b.value - a.value || b.closed - a.closed || b.leads - a.leads),
  };
}
