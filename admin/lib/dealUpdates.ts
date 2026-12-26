import { getSupabaseServiceRoleClient } from './supabaseServer';
import { cleanDealNumbers } from './dealNumbers';
import { dealTerms, dealType, defaultRentBasis, normalizeDealType } from './dealKind';
import { closingDateLabelFor, leaseStartLabelFor } from './phaseRules';

/**
 * Deal writes shared by the web server actions and the mobile JSON API, so a
 * number or a deal type saved from the phone goes through exactly the same
 * validation, key-date sync, and activity log as one saved on the web.
 * Callers authorize first; these only write.
 */

export type DealRef = {
  id: string;
  firm_id: string;
  kind?: string | null;
  transaction_type?: string | null;
  property_class?: string | null;
  lease_rate_basis?: string | null;
};

/** True when the property is one of this deal's own (never another deal's). */
export async function houseIsOnDeal(dealId: string, houseId: string): Promise<boolean> {
  const { data } = await getSupabaseServiceRoleClient()
    .from('houses')
    .select('id')
    .eq('id', houseId)
    .eq('search_id', dealId)
    .maybeSingle();
  return !!data;
}

async function logActivity(deal: DealRef, actorId: string, action: string, target: string, metadata: any) {
  await getSupabaseServiceRoleClient().from('activities').insert({
    firm_id: deal.firm_id,
    search_id: deal.id,
    actor_id: actorId,
    action,
    target,
    metadata: metadata ?? null,
  });
}

/** Prices, commission, contract link, and lease terms. */
export async function saveDealNumbers(
  deal: DealRef,
  actorId: string,
  payload: Record<string, any>
): Promise<{ ok: true } | { ok: false; error: string }> {
  const cleaned = cleanDealNumbers(payload);
  if ('error' in cleaned) return { ok: false, error: cleaned.error };
  const update = cleaned.update;
  if (Object.keys(update).length === 0) return { ok: true };
  const service = getSupabaseServiceRoleClient();
  // What's there now, so the timeline names only what actually changed.
  const { data: before } = await service
    .from('client_searches')
    .select(Object.keys(update).join(', '))
    .eq('id', deal.id)
    .maybeSingle();
  const { error } = await service.from('client_searches').update(update).eq('id', deal.id);
  if (error) return { ok: false, error: error.message };

  // Keep Key dates in step with the numbers: the closing (or lease signing)
  // date and a lease's start show up there like every other date.
  const keyDates: Array<{ label: string; date: string }> = [];
  if (update.closing_date) keyDates.push({ label: closingDateLabelFor(deal), date: update.closing_date });
  if (update.lease_start && dealType(deal).lease)
    keyDates.push({ label: leaseStartLabelFor(deal), date: update.lease_start });
  for (const d of keyDates) {
    await service.from('important_dates').upsert(
      {
        firm_id: deal.firm_id,
        search_id: deal.id,
        label: d.label,
        date: d.date,
        created_by: actorId,
      },
      { onConflict: 'search_id,label' as any, ignoreDuplicates: false }
    );
  }
  const changed = changedNumberLabels(deal, (before as Record<string, any>) || {}, update);
  if (changed.length > 0) await logActivity(deal, actorId, 'deal_updated', changed.join(', '), update);
  return { ok: true };
}

/**
 * The timeline line for a numbers save: plain names of the fields whose value
 * changed ("Rent, Term, Commencement"), never column names. Internal notes
 * are left out - clients can see the timeline.
 */
export function changedNumberLabels(
  deal: DealRef,
  before: Record<string, any>,
  update: Record<string, any>
): string[] {
  const lease = dealType(deal).lease;
  const LABELS: Record<string, string> = {
    agreed_price: 'Agreed price',
    closing_amount: 'Closing amount',
    earnest_money: 'Earnest money',
    commission_pct: 'Commission',
    commission_amount: 'Commission',
    contract_url: lease ? 'Lease link' : 'Contract link',
    closing_date: closingDateLabelFor(deal),
    lease_rate: 'Rent',
    lease_rate_basis: 'Rent',
    lease_term_months: 'Term',
    lease_start: leaseStartLabelFor(deal),
    lease_end: 'Lease end',
    lease_type: 'Lease type',
    leased_sf: 'Space',
    security_deposit: 'Security deposit',
    ti_allowance_psf: 'TI allowance',
    free_rent_months: 'Free rent',
    rent_escalation_pct: 'Annual increase',
  };
  const norm = (v: any) => {
    if (v === null || v === undefined || v === '') return null;
    if (typeof v === 'number') return v;
    const n = Number(v);
    if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)) return v.slice(0, 10);
    return Number.isFinite(n) && String(v).trim() !== '' ? n : String(v);
  };
  const out: string[] = [];
  for (const k of Object.keys(update)) {
    const label = LABELS[k];
    if (!label) continue; // notes and anything internal
    if (norm(before[k]) === norm(update[k])) continue;
    if (!out.includes(label)) out.push(label);
  }
  return out;
}

/** Residential/commercial, sale/lease, which side, and property type. */
export async function saveDealType(
  deal: DealRef,
  actorId: string,
  payload: { kind?: unknown; transaction_type?: unknown; property_class?: unknown; property_type?: unknown }
): Promise<{ ok: true } | { ok: false; error: string }> {
  // A change names all three parts. (Creation flows default missing parts;
  // a change must never quietly turn a commercial lease into a home sale.)
  if (
    (payload.kind !== 'buyer' && payload.kind !== 'seller') ||
    (payload.transaction_type !== 'sale' && payload.transaction_type !== 'lease') ||
    (payload.property_class !== 'residential' && payload.property_class !== 'commercial')
  )
    return { ok: false, error: 'Pick the property, the deal, and whose side your client is on.' };
  const type = normalizeDealType(payload);
  const update: Record<string, any> = { ...type };
  // A rent basis only means something on a lease; start a new lease with the
  // usual quoting for its class if none was set.
  if (type.transaction_type === 'lease' && !deal.lease_rate_basis) update.lease_rate_basis = defaultRentBasis(type);
  const { error } = await getSupabaseServiceRoleClient()
    .from('client_searches')
    .update(update)
    .eq('id', deal.id);
  if (error) return { ok: false, error: error.message };
  await logActivity(deal, actorId, 'deal_type_changed', dealTerms(type).typeLabel, type);
  return { ok: true };
}
