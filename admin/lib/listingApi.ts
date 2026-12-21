import { resolveCaller, type Caller } from './bearerAuth';
import { getSupabaseServiceRoleClient } from './supabaseServer';
import { isDealStaff } from './staff';
import { dealType, defaultRentBasis, isRentBasis } from './dealKind';

/**
 * Shared auth + constants for the /api/listings/* Bearer routes (mobile
 * parity with the SellerListingPanel server actions in
 * admin/app/dashboard/deals/[id]/listingActions.ts).
 *
 * Keep the value lists in lockstep with:
 *   - houses.listing_status comment / web LISTING_STATUSES (migration 0047)
 *   - listing_offers.status CHECK constraint (migration 0047)
 */

export const LISTING_STAFF_ROLES = [
  'realtor',
  'firm_admin',
  'super_admin',
  'owner',
  'manager',
  'agent',
];

export const LISTING_STATUS_VALUES = [
  'coming_soon',
  'active',
  'under_contract',
  'pending',
  'sold',
  'leased',
  'withdrawn',
];

export const OFFER_STATUS_VALUES = [
  'received',
  'countered',
  'accepted',
  'rejected',
  'withdrawn',
];

/** The deal fields listing routes need: identity, flavor, and the numbers an accepted offer can fill. */
export type ListingDeal = {
  id: string;
  firm_id: string;
  kind: string | null;
  transaction_type: string | null;
  property_class: string | null;
  agreed_price: number | null;
  lease_rate: number | null;
  lease_rate_basis: string | null;
  lease_term_months: number | null;
  offer_house_id: string | null;
};

export const LISTING_DEAL_COLS =
  'id, firm_id, kind, transaction_type, property_class, agreed_price, lease_rate, lease_rate_basis, lease_term_months, offer_house_id';

export type ListingDealAuth =
  | { ok: true; me: Caller; deal: ListingDeal }
  | { ok: false; error: string; status: number };

/**
 * Resolve the caller (cookie or Bearer) and authorize them as firm staff on
 * the deal's host firm - the exact rule listingActions.ts enforces.
 */
export async function authorizeListingDeal(
  req: Request,
  searchId: string
): Promise<ListingDealAuth> {
  const me = await resolveCaller(req);
  if (!me?.user_id)
    return { ok: false, error: 'Not authenticated.', status: 401 };
  // Same staff rule as the web actions (isDealStaff): law-firm attorneys run
  // deals too.
  if (!isDealStaff(me))
    return {
      ok: false,
      error: 'Only firm staff can manage listings.',
      status: 403,
    };

  const service = getSupabaseServiceRoleClient();
  const { data: deal } = await service
    .from('client_searches')
    .select(LISTING_DEAL_COLS)
    .eq('id', searchId)
    .maybeSingle();
  if (!deal) return { ok: false, error: 'Deal not found.', status: 404 };
  if ((deal as any).firm_id !== me.firm_id)
    return { ok: false, error: 'You are not on this deal.', status: 403 };

  return { ok: true, me, deal: deal as unknown as ListingDeal };
}

/**
 * How a logged offer's amount is quoted on this deal, and its term. Sales
 * carry neither; a lease proposal or application always has a basis.
 */
export function offerLeaseFields(
  deal: ListingDeal,
  input: { rate_basis?: unknown; term_months?: unknown }
): { rate_basis: string | null; term_months: number | null } {
  if (!dealType(deal).lease) return { rate_basis: null, term_months: null };
  const rate_basis = isRentBasis(input.rate_basis) ? input.rate_basis : deal.lease_rate_basis || defaultRentBasis(deal);
  const term = Number(input.term_months);
  return { rate_basis, term_months: Number.isFinite(term) && term > 0 ? Math.round(term) : null };
}

/**
 * An accepted offer carries its numbers onto the deal (the database trigger
 * already moves the phase): the price on a sale; rent, basis, and term on a
 * lease; and the property if none was chosen. Only EMPTY fields are filled —
 * anything the agent typed on the deal wins. Best effort, never throws.
 */
export async function fillDealFromAcceptedOffer(
  deal: ListingDeal,
  offer: { amount?: number | null; rate_basis?: string | null; term_months?: number | null; house_id?: string | null }
): Promise<void> {
  try {
    const fill: Record<string, any> = {};
    if (dealType(deal).lease) {
      if (deal.lease_rate == null && offer.amount != null) {
        fill.lease_rate = offer.amount;
        fill.lease_rate_basis = offer.rate_basis || deal.lease_rate_basis || defaultRentBasis(deal);
      }
      if (deal.lease_term_months == null && offer.term_months != null) fill.lease_term_months = offer.term_months;
    } else if (deal.agreed_price == null && offer.amount != null) {
      fill.agreed_price = offer.amount;
    }
    if (!deal.offer_house_id && offer.house_id) fill.offer_house_id = offer.house_id;
    if (Object.keys(fill).length === 0) return;
    const { error } = await getSupabaseServiceRoleClient()
      .from('client_searches')
      .update(fill)
      .eq('id', deal.id);
    if (error) console.error('[fillDealFromAcceptedOffer]', error.message);
  } catch (e: any) {
    console.error('[fillDealFromAcceptedOffer]', e?.message || e);
  }
}
