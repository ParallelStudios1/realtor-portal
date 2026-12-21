'use server';

import { revalidatePath } from 'next/cache';
import { isDealStaff } from '@/lib/staff';
import { getMe } from '@/lib/supabaseSsr';
import { getSupabaseServiceRoleClient } from '@/lib/supabaseServer';
import { isRentBasis } from '@/lib/dealKind';
import {
  LISTING_DEAL_COLS,
  fillDealFromAcceptedOffer,
  offerLeaseFields,
  type ListingDeal,
} from '@/lib/listingApi';

/**
 * LISTING + OFFERS server actions for seller deals.
 *
 * Listing agents manage the property they're selling (status, price, MLS,
 * list/sold dates) and track offers received from buyers. All actions are
 * firm-staff-authorized against the deal's host firm.
 */

const STAFF = ['realtor', 'firm_admin', 'super_admin', 'owner', 'manager', 'agent'];

async function authorizeDeal(searchId: string) {
  const me = await getMe();
  if (!me?.user_id) return { error: 'Not signed in.' as const };
  if (!isDealStaff(me))
    return { error: 'Only firm staff can manage listings.' as const };
  const service = getSupabaseServiceRoleClient();
  const { data: deal } = await service
    .from('client_searches')
    .select(LISTING_DEAL_COLS)
    .eq('id', searchId)
    .maybeSingle();
  if (!deal) return { error: 'Deal not found.' as const };
  if ((deal as any).firm_id !== me.firm_id)
    return { error: 'You are not on this deal.' as const };
  return { me, deal: deal as unknown as ListingDeal };
}

export async function updateListingAction(
  searchId: string,
  houseId: string,
  patch: {
    listing_status?: string | null;
    list_price?: number | null;
    mls_number?: string | null;
    listed_at?: string | null;
    commission_pct?: number | null;
    sold_price?: number | null;
    sold_at?: string | null;
    // Lease listings: the asking rent and how it's quoted.
    lease_rate?: number | null;
    lease_rate_basis?: string | null;
  }
) {
  const a = await authorizeDeal(searchId);
  if ('error' in a) return { ok: false as const, error: a.error };
  const service = getSupabaseServiceRoleClient();

  const update: Record<string, any> = {};
  for (const k of [
    'listing_status',
    'list_price',
    'mls_number',
    'listed_at',
    'commission_pct',
    'sold_price',
    'sold_at',
    'lease_rate',
  ] as const) {
    if (k in patch) update[k] = (patch as any)[k];
  }
  if ('lease_rate_basis' in patch) {
    const b = patch.lease_rate_basis;
    if (b !== null && b !== undefined && !isRentBasis(b))
      return { ok: false as const, error: 'Pick how the rent is quoted.' };
    update.lease_rate_basis = b ?? null;
  }
  for (const k of ['list_price', 'lease_rate', 'sold_price', 'commission_pct'] as const) {
    if (update[k] !== undefined && update[k] !== null) {
      const n = Number(update[k]);
      if (!Number.isFinite(n) || n < 0)
        return { ok: false as const, error: 'Amounts must be positive numbers.' };
      update[k] = n;
    }
  }
  // When marked sold, default the sold date to today if not given.
  if (update.listing_status === 'sold' && !update.sold_at) {
    update.sold_at = new Date().toISOString().slice(0, 10);
  }

  const { error } = await service
    .from('houses')
    .update(update)
    .eq('id', houseId)
    .eq('search_id', searchId);
  if (error) return { ok: false as const, error: error.message };

  revalidatePath('/dashboard/deals/' + searchId);
  revalidatePath('/deal/' + searchId);
  return { ok: true as const };
}

export async function addOfferAction(
  searchId: string,
  payload: {
    house_id?: string | null;
    buyer_name?: string | null;
    buyer_agent?: string | null;
    amount?: number | null;
    earnest_money?: number | null;
    financing?: string | null;
    status?: string | null;
    offer_date?: string | null;
    notes?: string | null;
    rate_basis?: string | null;
    term_months?: number | null;
  }
) {
  const a = await authorizeDeal(searchId);
  if ('error' in a) return { ok: false as const, error: a.error };
  const service = getSupabaseServiceRoleClient();
  if (payload.amount != null && (!Number.isFinite(Number(payload.amount)) || Number(payload.amount) < 0))
    return { ok: false as const, error: 'The amount must be a positive number.' };
  const leaseFields = offerLeaseFields(a.deal, payload);

  const { data, error } = await service
    .from('listing_offers')
    .insert({
      firm_id: a.deal.firm_id,
      search_id: searchId,
      house_id: payload.house_id || null,
      buyer_name: payload.buyer_name || null,
      buyer_agent: payload.buyer_agent || null,
      amount: payload.amount ?? null,
      earnest_money: payload.earnest_money ?? null,
      financing: payload.financing || null,
      status: payload.status || 'received',
      offer_date: payload.offer_date || null,
      notes: payload.notes || null,
      rate_basis: leaseFields.rate_basis,
      term_months: leaseFields.term_months,
      created_by: a.me.user_id,
    })
    .select(
      'id, house_id, buyer_name, buyer_agent, amount, earnest_money, financing, status, offer_date, notes, created_at, rate_basis, term_months'
    )
    .single();
  if (error) return { ok: false as const, error: error.message };

  revalidatePath('/dashboard/deals/' + searchId);
  return { ok: true as const, offer: data };
}

export async function updateOfferStatusAction(
  searchId: string,
  offerId: string,
  status: string
) {
  const a = await authorizeDeal(searchId);
  if ('error' in a) return { ok: false as const, error: a.error };
  const allowed = ['received', 'countered', 'accepted', 'rejected', 'withdrawn'];
  if (!allowed.includes(status))
    return { ok: false as const, error: 'Invalid status.' };
  const service = getSupabaseServiceRoleClient();
  const { data: offer, error } = await service
    .from('listing_offers')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('id', offerId)
    .eq('search_id', searchId)
    .select('amount, rate_basis, term_months, house_id')
    .maybeSingle();
  if (error) return { ok: false as const, error: error.message };

  // An accepted offer carries its numbers onto the deal (empty fields only).
  if (status === 'accepted' && offer) await fillDealFromAcceptedOffer(a.deal, offer as any);
  revalidatePath('/dashboard/deals/' + searchId);
  return { ok: true as const };
}

export async function deleteOfferAction(searchId: string, offerId: string) {
  const a = await authorizeDeal(searchId);
  if ('error' in a) return { ok: false as const, error: a.error };
  const service = getSupabaseServiceRoleClient();
  const { error } = await service
    .from('listing_offers')
    .delete()
    .eq('id', offerId)
    .eq('search_id', searchId);
  if (error) return { ok: false as const, error: error.message };
  revalidatePath('/dashboard/deals/' + searchId);
  return { ok: true as const };
}
