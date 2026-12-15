/**
 * What the Executive Dashboard shows beyond the totals: PPA, category, kW,
 * daily closes and provinces, by the page's own formulas. Pure. `region` and
 * `interested_kw_size` are free text that can hold an address, so only a known
 * province or something that reads as a size leaves this file.
 */
import { daysOf, docKey, quotationsByLog, type QuotationRow } from "./summary.ts";

export type ExecLead = { id: number; category: string | null; region: string | null; is_from_ppa_project: boolean | null };
export type ExecWonLog = { id: number; lead_id: number; interested_kw_size: string | null; leads: { category: string | null } };
export type ExecLog = { id: number; leads: { category: string | null } };
export type ExecClosedLog = { created_at_thai: string | null };

const UNKNOWN = "ไม่ระบุ";
const OTHER_SIZE = "อื่น ๆ";

const PROVINCES = (
  "กรุงเทพมหานคร กระบี่ กาญจนบุรี กาฬสินธุ์ กำแพงเพชร ขอนแก่น จันทบุรี ฉะเชิงเทรา ชลบุรี ชัยนาท ชัยภูมิ ชุมพร เชียงราย เชียงใหม่ " +
  "ตรัง ตราด ตาก นครนายก นครปฐม นครพนม นครราชสีมา นครศรีธรรมราช นครสวรรค์ นนทบุรี นราธิวาส น่าน บึงกาฬ บุรีรัมย์ ปทุมธานี " +
  "ประจวบคีรีขันธ์ ปราจีนบุรี ปัตตานี พระนครศรีอยุธยา พะเยา พังงา พัทลุง พิจิตร พิษณุโลก เพชรบุรี เพชรบูรณ์ แพร่ ภูเก็ต มหาสารคาม " +
  "มุกดาหาร แม่ฮ่องสอน ยโสธร ยะลา ร้อยเอ็ด ระนอง ระยอง ราชบุรี ลพบุรี ลำปาง ลำพูน เลย ศรีสะเกษ สกลนคร สงขลา สตูล สมุทรปราการ " +
  "สมุทรสงคราม สมุทรสาคร สระแก้ว สระบุรี สิงห์บุรี สุโขทัย สุพรรณบุรี สุราษฎร์ธานี สุรินทร์ หนองคาย หนองบัวลำภู อ่างทอง อำนาจเจริญ " +
  "อุดรธานี อุตรดิตถ์ อุทัยธานี อุบลราชธานี"
).split(" ");
const KNOWN = new Set(PROVINCES);
const ALIASES: Record<string, string> = {
  กรุงเทพ: "กรุงเทพมหานคร", "กรุงเทพฯ": "กรุงเทพมหานคร", กทม: "กรุงเทพมหานคร", "กทม.": "กรุงเทพมหานคร",
  bangkok: "กรุงเทพมหานคร", bkk: "กรุงเทพมหานคร", "chiang mai": "เชียงใหม่", chiangmai: "เชียงใหม่",
  "chiang rai": "เชียงราย", chiangrai: "เชียงราย", อยุธยา: "พระนครศรีอยุธยา", โคราช: "นครราชสีมา",
};

export function provinceOf(region: string | null): string {
  const text = (region ?? "").trim().replace(/^(จังหวัด|จ\.)\s*/, "");
  return KNOWN.has(text) ? text : (ALIASES[text.toLowerCase()] ?? UNKNOWN);
}

export function kwSizeOf(text: string | null): string | null {
  const t = (text ?? "").trim();
  if (!t) return null;
  // The form offers "5kW", "มากกว่า 100kW" and "ไม่ระบุ"; anything else is not repeated.
  return t === UNKNOWN || /^(มากกว่า\s*)?\d{1,4}(\.\d{1,2})?\s*(kwp?)?$/i.test(t) ? t : OTHER_SIZE;
}

const bump = <K>(m: Map<K, number>, key: K, n = 1) => m.set(key, (m.get(key) ?? 0) + n);

export function executiveDetail(
  range: { from: string; to: string },
  leads: ExecLead[],
  wonLogs: ExecWonLog[],
  quotations: QuotationRow[],
  logs: ExecLog[],
  closedLogs: ExecClosedLog[],
) {
  const categories = new Map<string, { leads: number; closedLeads: Set<number>; closed: number; value: number; quotations: Set<string> }>();
  const category = (name: string | null) => {
    const key = name?.trim() || UNKNOWN;
    const row = categories.get(key) ?? { leads: 0, closedLeads: new Set(), closed: 0, value: 0, quotations: new Set() };
    categories.set(key, row);
    return row;
  };

  const provinces = new Map<string, { leads: number; closedLeads: Set<number> }>();
  const provinceByLead = new Map<number, string>();
  for (const l of leads) {
    category(l.category).leads += 1;
    const name = provinceOf(l.region);
    provinceByLead.set(l.id, name);
    const row = provinces.get(name) ?? { leads: 0, closedLeads: new Set<number>() };
    row.leads += 1;
    provinces.set(name, row);
  }

  const categoryOfLog = new Map(logs.map((l) => [l.id, l.leads.category]));
  for (const q of quotations) {
    const key = docKey(q.document_number);
    if (key) category(categoryOfLog.get(q.productivity_log_id) ?? null).quotations.add(key);
  }

  const kw = new Map<string, number>();
  const closedLeads = new Set<number>();
  const newestOf = quotationsByLog(quotations);
  for (const log of wonLogs) {
    const { count, amount } = newestOf(log.id);
    if (count === 0) continue;
    closedLeads.add(log.lead_id);
    const row = category(log.leads.category);
    row.closed += count;
    row.value += amount;
    row.closedLeads.add(log.lead_id);
    const size = kwSizeOf(log.interested_kw_size);
    if (log.leads.category === "Package" && size) bump(kw, size, count);
    // A close counts for a province only when its lead came in during the range.
    const province = provinceByLead.get(log.lead_id);
    if (province) provinces.get(province)!.closedLeads.add(log.lead_id);
  }

  const daily = new Map(daysOf(range.from, range.to).map((d) => [d, 0]));
  for (const l of closedLogs) {
    const day = (l.created_at_thai ?? "").slice(0, 10);
    if (daily.has(day)) bump(daily, day);
  }

  return {
    ppaLeads: leads.filter((l) => l.is_from_ppa_project === true).length,
    closedLeads: closedLeads.size,
    categories: [...categories]
      .map(([name, c]) => ({
        name, leads: c.leads, closedLeads: c.closedLeads.size, closed: c.closed, value: Math.round(c.value * 100) / 100, quotations: c.quotations.size,
      }))
      .sort((a, b) => b.value - a.value || b.quotations - a.quotations || b.leads - a.leads),
    kwSizes: [...kw].map(([size, count]) => ({ size, count })).sort((a, b) => b.count - a.count),
    dailyClosed: [...daily].map(([day, count]) => ({ day, count })),
    provinces: [...provinces]
      .map(([name, p]) => ({ name, leads: p.leads, closedLeads: p.closedLeads.size }))
      .sort((a, b) => b.leads - a.leads),
  };
}
