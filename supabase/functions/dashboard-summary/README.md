# dashboard-summary

Lead and sales totals, overall and per sales person, for the new CRM's dashboard (evpe-crm, `/dashboard`).
Read only; returns counts and sums, never a customer's name, phone or lead id.
`executive` holds what the Executive Dashboard adds: categories, kW, PPA, provinces.
The rules are the Executive Dashboard's own, so both screens must agree. The old
sales team page counts closed deals from another table and may differ.

Install, once, from the repo root. Use a long random key and keep it out of Git and chat:

    supabase secrets set DASHBOARD_SUMMARY_KEY=<key> --project-ref ttfjapfdzrxmbxbarfbn
    supabase functions deploy dashboard-summary --project-ref ttfjapfdzrxmbxbarfbn

Deploy only this function by name: the live project may hold newer versions of
the others than this repo does. Then set on the new CRM:

    LEGACY_DASHBOARD_URL=https://ttfjapfdzrxmbxbarfbn.supabase.co/functions/v1/dashboard-summary
    LEGACY_DASHBOARD_KEY=<the same key>

Test the maths: `node --test *_test.ts` (Node 22.18+), from this folder.
