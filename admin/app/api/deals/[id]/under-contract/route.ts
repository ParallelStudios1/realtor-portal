import { NextResponse } from 'next/server';
import { authorizeDealStaff } from '@/lib/dealAuth';
import { getSupabaseServiceRoleClient } from '@/lib/supabaseServer';
import { runContractStep, type ContractStepPayload } from '@/lib/contractStep';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * CONTRACT STEP - Bearer/cookie JSON API for the native mobile app. The twin
 * of goUnderContractAction (lib/contractStep): "Go under contract" on a sale,
 * "Mark approved" / "Mark LOI signed" on a lease.
 *
 * POST /api/deals/[id]/under-contract  body {
 *   binding_date?, earnest_money_due?, earnest_money_amount?,
 *   due_diligence_end?, lease_start?, closing_date?, contract_url?, message?,
 *   offer_house_id?, seller_name?, seller_email?,
 *   seller_realtor_name?, seller_realtor_email?, seller_realtor_firm?
 * }
 *   → { ok:true } | { ok:false, error }
 *
 * Authorize: lib/dealAuth (the web deal actions' rule).
 */

const DATE_KEYS = ['binding_date', 'earnest_money_due', 'due_diligence_end', 'lease_start', 'closing_date'] as const;
const TEXT_KEYS = [
  'contract_url',
  'message',
  'seller_name',
  'seller_email',
  'seller_realtor_name',
  'seller_realtor_email',
  'seller_realtor_firm',
] as const;

export async function POST(req: Request, { params }: { params: { id: string } }) {
  try {
    const a = await authorizeDealStaff(req, params.id, 'id, firm_id, kind, transaction_type, property_class');
    if (!a.ok) return NextResponse.json({ ok: false, error: a.error }, { status: a.status });
    const me = a.me;
    const deal = a.deal;
    const service = getSupabaseServiceRoleClient();

    const body = (await req.json().catch(() => ({}))) as Record<string, any>;
    const payload: ContractStepPayload = {};
    for (const k of DATE_KEYS) {
      const v = body[k];
      if (v === undefined || v === null || v === '') continue;
      const d = String(v).slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || Number.isNaN(Date.parse(d + 'T00:00:00Z'))) {
        return NextResponse.json({ ok: false, error: 'Dates must be valid.' }, { status: 400 });
      }
      (payload as any)[k] = d;
    }
    for (const k of TEXT_KEYS) {
      const v = body[k];
      if (typeof v === 'string' && v.trim()) (payload as any)[k] = v.trim().slice(0, 2000);
    }
    if (body.earnest_money_amount !== undefined && body.earnest_money_amount !== null && body.earnest_money_amount !== '') {
      const n = Number(body.earnest_money_amount);
      if (!Number.isFinite(n) || n < 0) {
        return NextResponse.json({ ok: false, error: 'The deposit amount must be a positive number.' }, { status: 400 });
      }
      payload.earnest_money_amount = n;
    }
    // The chosen property must be on this deal.
    if (typeof body.offer_house_id === 'string' && body.offer_house_id) {
      const { data: house } = await service
        .from('houses')
        .select('id')
        .eq('id', body.offer_house_id)
        .eq('search_id', (deal as any).id)
        .maybeSingle();
      if (!house) {
        return NextResponse.json({ ok: false, error: 'That property is not on this deal.' }, { status: 400 });
      }
      payload.offer_house_id = body.offer_house_id;
    }

    const r = await runContractStep(deal as any, me.user_id, payload);
    if (!r.ok) return NextResponse.json({ ok: false, error: r.error }, { status: 400 });
    return NextResponse.json({ ok: true });
  } catch (err: any) {
    console.error('[/api/deals/[id]/under-contract]', err);
    return NextResponse.json({ ok: false, error: err?.message || 'Unexpected error' }, { status: 500 });
  }
}
