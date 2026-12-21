import { NextResponse } from 'next/server';
import { resolveCaller } from '@/lib/bearerAuth';
import { isDealStaff } from '@/lib/staff';
import { getSupabaseServiceRoleClient } from '@/lib/supabaseServer';
import { saveDealType } from '@/lib/dealUpdates';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * DEAL TYPE - Bearer/cookie JSON API for the native mobile app. The twin of
 * updateDealTypeAction (lib/dealUpdates).
 *
 * POST /api/deals/[id]/type  body {
 *   kind: 'buyer' | 'seller',            // tenant | landlord on a lease
 *   transaction_type: 'sale' | 'lease',
 *   property_class: 'residential' | 'commercial',
 *   property_type?: string | null
 * }
 *   → { ok:true } | { ok:false, error }
 *
 * Authorize: deal staff on the deal's host firm.
 */
export async function POST(req: Request, { params }: { params: { id: string } }) {
  try {
    const me = await resolveCaller(req);
    if (!me?.user_id) {
      return NextResponse.json({ ok: false, error: 'Not authenticated.' }, { status: 401 });
    }
    const service = getSupabaseServiceRoleClient();
    const { data: deal } = await service
      .from('client_searches')
      .select('id, firm_id, kind, transaction_type, property_class, lease_rate_basis')
      .eq('id', params.id)
      .maybeSingle();
    if (!deal) {
      return NextResponse.json({ ok: false, error: 'Deal not found.' }, { status: 404 });
    }
    if (!me.firm_id || me.firm_id !== (deal as any).firm_id || !isDealStaff(me)) {
      return NextResponse.json(
        { ok: false, error: 'Only the team running this deal can change its type.' },
        { status: 403 }
      );
    }
    const body = (await req.json().catch(() => ({}))) as Record<string, any>;
    const r = await saveDealType(deal as any, me.user_id, body || {});
    if (!r.ok) return NextResponse.json({ ok: false, error: r.error }, { status: 400 });
    return NextResponse.json({ ok: true });
  } catch (err: any) {
    console.error('[/api/deals/[id]/type]', err);
    return NextResponse.json({ ok: false, error: err?.message || 'Unexpected error' }, { status: 500 });
  }
}
