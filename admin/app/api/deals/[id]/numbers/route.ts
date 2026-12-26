import { NextResponse } from 'next/server';
import { authorizeDealStaff } from '@/lib/dealAuth';
import { saveDealNumbers } from '@/lib/dealUpdates';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * DEAL NUMBERS - Bearer/cookie JSON API for the native mobile app. The twin
 * of updateDealFinancialsAction: same validation, key-date sync, and
 * activity log (lib/dealUpdates).
 *
 * POST /api/deals/[id]/numbers  body: any of
 *   agreed_price, closing_amount, earnest_money, commission_pct,
 *   commission_amount, contract_url, notes, closing_date,
 *   lease_rate, lease_rate_basis, lease_term_months, lease_start, lease_end,
 *   lease_type, leased_sf, security_deposit, ti_allowance_psf,
 *   free_rent_months, rent_escalation_pct
 * Omitted keys are left alone; null clears.
 *   → { ok:true } | { ok:false, error }
 *
 * Authorize: lib/dealAuth (the web deal actions' rule).
 */
export async function POST(req: Request, { params }: { params: { id: string } }) {
  try {
    const a = await authorizeDealStaff(req, params.id, 'id, firm_id, kind, transaction_type, property_class, lease_rate_basis');
    if (!a.ok) return NextResponse.json({ ok: false, error: a.error }, { status: a.status });
    const body = (await req.json().catch(() => ({}))) as Record<string, any>;
    const r = await saveDealNumbers(a.deal as any, a.me.user_id, body || {});
    if (!r.ok) return NextResponse.json({ ok: false, error: r.error }, { status: 400 });
    return NextResponse.json({ ok: true });
  } catch (err: any) {
    console.error('[/api/deals/[id]/numbers]', err);
    return NextResponse.json({ ok: false, error: err?.message || 'Unexpected error' }, { status: 500 });
  }
}
