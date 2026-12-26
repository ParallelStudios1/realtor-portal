import { NextResponse } from 'next/server';
import { authorizeDealStaff } from '@/lib/dealAuth';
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
 * Authorize: lib/dealAuth (the web deal actions' rule).
 */
export async function POST(req: Request, { params }: { params: { id: string } }) {
  try {
    const a = await authorizeDealStaff(req, params.id, 'id, firm_id, kind, transaction_type, property_class, lease_rate_basis');
    if (!a.ok) return NextResponse.json({ ok: false, error: a.error }, { status: a.status });
    const body = (await req.json().catch(() => ({}))) as Record<string, any>;
    const r = await saveDealType(a.deal as any, a.me.user_id, body || {});
    if (!r.ok) return NextResponse.json({ ok: false, error: r.error }, { status: 400 });
    return NextResponse.json({ ok: true });
  } catch (err: any) {
    console.error('[/api/deals/[id]/type]', err);
    return NextResponse.json({ ok: false, error: err?.message || 'Unexpected error' }, { status: 500 });
  }
}
