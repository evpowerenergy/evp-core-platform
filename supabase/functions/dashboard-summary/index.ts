/// <reference path="./deno.d.ts" />
// @ts-ignore - URL import is supported by Deno runtime
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { executiveDetail } from './executive.ts';
import { daysOf, isDay, summarize } from './summary.ts';

/**
 * GET ?from=YYYY-MM-DD&to=YYYY-MM-DD for the new CRM's dashboard. Read only.
 * Server to server: `x-dashboard-key` must equal the DASHBOARD_SUMMARY_KEY
 * secret, unset means 503, and there are no CORS headers on purpose.
 */
const PAGE = 1000;
const CHUNK = 200;
const MAX_DAYS = 366;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });

async function keyMatches(given: string, expected: string): Promise<boolean> {
  const digest = async (s: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  const [a, b] = await Promise.all([digest(given), digest(expected)]);
  return a.reduce((diff, byte, i) => diff | (byte ^ b[i]), 0) === 0;
}

/** PostgREST stops at 1,000 rows without saying so, hence the paging. */
async function all(page: (from: number, to: number) => any): Promise<any[]> {
  const rows: any[] = [];
  for (let at = 0; ; at += PAGE) {
    const { data, error } = await page(at, at + PAGE - 1);
    if (error) throw error;
    rows.push(...data);
    if (data.length < PAGE) return rows;
  }
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'GET') return json({ error: 'Method not allowed' }, 405);
  const expected = Deno.env.get('DASHBOARD_SUMMARY_KEY');
  if (!expected) return json({ error: 'not configured' }, 503);
  if (!(await keyMatches(req.headers.get('x-dashboard-key') ?? '', expected))) return json({ error: 'Unauthorized' }, 401);

  const params = new URL(req.url).searchParams;
  const from = params.get('from');
  const to = params.get('to');
  if (!isDay(from) || !isDay(to) || from > to || daysOf(from, to).length > MAX_DAYS) {
    return json({ error: 'invalid range' }, 400);
  }

  try {
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const start = `${from}T00:00:00.000`;
    const end = `${to}T23:59:59.999`;
    const inRange = (q: any) => q.gte('created_at_thai', start).lte('created_at_thai', end).order('id');

    const [leads, logs, wonLogs, team, closedLogs] = await Promise.all([
      all((a, b) => inRange(db.from('leads').select('id, created_at_thai, platform, category, region, is_from_ppa_project, sale_owner_id, post_sales_owner_id').eq('has_contact_info', true)).range(a, b)),
      all((a, b) => inRange(db.from('lead_productivity_logs').select('id, leads!inner(category)')).range(a, b)),
      all((a, b) =>
        inRange(
          db
            .from('lead_productivity_logs')
            .select('id, lead_id, sale_id, interested_kw_size, leads!inner(platform, category)')
            .eq('status', 'ปิดการขายแล้ว')
            .or('sale_chance_status.eq.win,and(sale_chance_status.eq.win + สินเชื่อ,credit_approval_status.eq.อนุมัติ)'),
        ).range(a, b),
      ),
      all((a, b) => db.from('sales_team_with_user_info').select('id, name, status').order('id').range(a, b)),
      // The daily chart on the old page counts every closing log, won or not.
      all((a, b) => inRange(db.from('lead_productivity_logs').select('id, created_at_thai').eq('status', 'ปิดการขายแล้ว')).range(a, b)),
    ]);

    const quotations: any[] = [];
    for (let i = 0; i < logs.length; i += CHUNK) {
      const ids = logs.slice(i, i + CHUNK).map((l: any) => l.id);
      quotations.push(
        ...(await all((a, b) =>
          db
            .from('quotation_documents')
            .select('productivity_log_id, document_number, amount, created_at_thai')
            .in('productivity_log_id', ids)
            .eq('document_type', 'quotation')
            .order('id')
            .range(a, b),
        )),
      );
    }
    const executive = executiveDetail({ from, to }, leads, wonLogs, quotations, logs, closedLogs);
    return json({ ...summarize({ from, to }, leads, wonLogs, quotations, team), executive, generatedAt: new Date().toISOString() });
  } catch (error: any) {
    // The code only: a Postgres message can quote a customer's row.
    console.error('dashboard-summary failed', error?.code ?? 'unknown');
    return json({ error: 'summary failed' }, 500);
  }
});
