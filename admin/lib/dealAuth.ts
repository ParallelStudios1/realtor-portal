import { createClient } from '@supabase/supabase-js';
import { resolveCaller, type Caller } from './bearerAuth';
import { getMe, getSupabaseServerClient } from './supabaseSsr';
import { getSupabaseServiceRoleClient } from './supabaseServer';
import { isDealStaff } from './staff';
import { canUsePremiumForDeal } from './planGate';

export type DealStaffAuth<T> =
  | { ok: true; me: Caller; deal: T }
  | { ok: false; status: number; error: string };

/**
 * Who may run a deal from the phone - the same rule as the web deal actions
 * (authorize() in app/dashboard/clients/[id]/actions.ts):
 *
 *   1. deal staff (law-firm attorneys included, clients never),
 *   2. who can see the deal under their OWN session (RLS: their firm's deal,
 *      or one another firm added them to),
 *   3. with a live plan for that deal (their firm's, or the host firm's
 *      guest pass for an invited co-realtor).
 *
 * Returns the deal row (selected with the service role, `cols`) on success.
 */
export async function authorizeDealStaff<T = Record<string, any>>(
  req: Request,
  dealId: string,
  cols: string
): Promise<DealStaffAuth<T>> {
  const me = await resolveCaller(req);
  if (!me?.user_id) return { ok: false, status: 401, error: 'Not authenticated.' };
  if (!isDealStaff(me)) {
    return { ok: false, status: 403, error: 'Only the team running this deal can do this.' };
  }

  // Visibility through the caller's own session, exactly like the web: the
  // cookie session when that's who resolveCaller found, else the bearer token.
  const cookieMe = await getMe();
  let userDb: any;
  if (cookieMe?.user_id === me.user_id) {
    userDb = getSupabaseServerClient();
  } else {
    const token = (req.headers.get('authorization') || '').match(/^Bearer\s+(.+)$/i)?.[1];
    if (!token) return { ok: false, status: 401, error: 'Not authenticated.' };
    userDb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false },
    });
  }
  const { data: visible } = await userDb.from('client_searches').select('id').eq('id', dealId).maybeSingle();
  if (!visible) return { ok: false, status: 404, error: 'Deal not found.' };

  const service = getSupabaseServiceRoleClient();
  const { data: deal } = await service.from('client_searches').select(cols).eq('id', dealId).maybeSingle();
  if (!deal) return { ok: false, status: 404, error: 'Deal not found.' };

  const planOk = await canUsePremiumForDeal(me.firm_id, dealId, me.email, me.user_id);
  if (!planOk) {
    return {
      ok: false,
      status: 402,
      error: 'Your free trial has ended. Pick a plan in Settings → Billing to continue.',
    };
  }
  return { ok: true, me, deal: deal as unknown as T };
}
