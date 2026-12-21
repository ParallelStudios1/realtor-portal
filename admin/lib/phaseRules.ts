import {
  dealTerms,
  dealType,
  defaultRentBasis,
  isRentBasis,
  phaseLabelFor,
  type DealTypeLike,
} from './dealKind';

/**
 * What each phase requires, shared by the web action (updatePhaseAction) and
 * the mobile API (/api/deals/[id]/phase) so the two can never disagree.
 *
 * Residential sales keep their original rules and wording; commercial sales
 * have the same rules in their own words. Leases ask for rent instead of a
 * price, and a lease signing date instead of a closing date.
 */

export type PhaseExtras = {
  offer_amount?: number | null;
  counter_offer_amount?: number | null;
  closing_amount?: number | null;
  closing_date?: string | null;
  closed_message?: string | null;
  offer_house_id?: string | null;
  /** Lease: the agreed rent, in lease_rate_basis units. */
  lease_rate?: number | null;
  lease_rate_basis?: string | null;
  /** Lease: commencement / move-in. */
  lease_start?: string | null;
};

export type PhaseDeal = DealTypeLike & {
  phase?: string | null;
  closing_amount?: number | string | null;
  lease_rate?: number | string | null;
  lease_rate_basis?: string | null;
};

const positive = (v: unknown) => v !== null && v !== undefined && v !== '' && Number(v) > 0;

/** An error message when the move isn't allowed yet, otherwise null. */
export function phaseChangeError(deal: PhaseDeal, phase: string, extras?: PhaseExtras | null): string | null {
  if (phase === (deal.phase || 'searching')) return null;
  const t = dealType(deal);
  const terms = dealTerms(deal);
  const label = phaseLabelFor(phase, deal);
  const x = extras || {};

  if (!t.lease && !t.standard) {
    // Commercial sale: the same rules in the deal's own words (LOI, property).
    if (phase === 'offer_made') {
      if (!positive(x.offer_amount)) return `The LOI price is required to move to ${label}.`;
      if (!x.offer_house_id) return `Pick which ${terms.property} the ${terms.offer} is on to move to ${label}.`;
    }
    if (phase === 'counter_offer' && !positive(x.counter_offer_amount))
      return `A counter-offer amount is required to move to ${label}.`;
    if (phase === 'under_contract')
      return `Use "${terms.contractAction}" to move into ${label} - it captures the ${terms.property}, dates, and the ${terms.otherRole.toLowerCase()}.`;
    if (phase === 'closing') {
      if (!x.closing_date) return `A closing date is required to move to ${label}.`;
      if (!positive(x.closing_amount)) return `A closing amount is required to move to ${label}.`;
    }
    if (phase === 'closed' && !positive(x.closing_amount ?? deal.closing_amount))
      return `A final closing amount is required to mark the deal ${label}.`;
    return null;
  }

  if (!t.lease) {
    if (phase === 'offer_made') {
      if (!positive(x.offer_amount)) return 'An offer amount is required to move to Offer made.';
      if (!x.offer_house_id) return 'Pick which house the offer is on to move to Offer made.';
    }
    if (phase === 'counter_offer' && !positive(x.counter_offer_amount))
      return 'A counter-offer amount is required to move to Counter offer.';
    if (phase === 'under_contract')
      return 'Use "Go under contract" to move into Under contract - it captures the house, dates, and seller.';
    if (phase === 'closing') {
      if (!x.closing_date) return 'A closing date is required to move to Closing.';
      if (!positive(x.closing_amount)) return 'A closing amount is required to move to Closing.';
    }
    if (phase === 'closed' && !positive(x.closing_amount ?? deal.closing_amount))
      return 'A final closing amount is required to mark the deal Closed.';
    return null;
  }

  if (phase === 'offer_made') {
    if (!positive(x.offer_amount)) return `The proposed rent is required to move to ${label}.`;
    if (!x.offer_house_id) return `Pick which ${terms.property} the ${terms.offer} is for to move to ${label}.`;
  }
  if (phase === 'counter_offer' && !positive(x.counter_offer_amount))
    return `The counter rent is required to move to ${label}.`;
  if (phase === 'under_contract')
    return `Use "${terms.contractAction}" to move into ${label} - it captures the ${terms.property}, dates, and the ${terms.otherRole.toLowerCase()}.`;
  if (phase === 'closing') {
    if (!x.closing_date) return `A lease signing date is required to move to ${label}.`;
    if (!positive(x.lease_rate ?? deal.lease_rate)) return `The agreed rent is required to move to ${label}.`;
  }
  if (phase === 'closed' && !positive(x.lease_rate ?? deal.lease_rate))
    return `The agreed rent is required to mark the deal ${label}.`;
  return null;
}

/** The client_searches columns a phase change writes, from the extras supplied. */
export function phaseChangeUpdates(deal: PhaseDeal, phase: string, extras?: PhaseExtras | null): Record<string, any> {
  const x = extras || {};
  const updates: Record<string, any> = { phase };
  if (x.offer_amount != null) updates.offer_amount = x.offer_amount;
  if (x.counter_offer_amount != null) updates.counter_offer_amount = x.counter_offer_amount;
  if (x.closing_amount != null) updates.closing_amount = x.closing_amount;
  if (x.closing_date) updates.closing_date = x.closing_date;
  if (x.closed_message) updates.closed_message = x.closed_message;
  if (x.offer_house_id) updates.offer_house_id = x.offer_house_id;
  if (dealType(deal).lease) {
    if (x.lease_rate != null) updates.lease_rate = x.lease_rate;
    if (x.lease_start) updates.lease_start = x.lease_start;
    // Rent amounts mean nothing without their basis. Keep the deal's basis,
    // or set the one the caller chose, or the default for this kind of deal.
    if (isRentBasis(x.lease_rate_basis)) updates.lease_rate_basis = x.lease_rate_basis;
    else if (
      !deal.lease_rate_basis &&
      (x.lease_rate != null || x.offer_amount != null || x.counter_offer_amount != null)
    )
      updates.lease_rate_basis = defaultRentBasis(deal);
  }
  return updates;
}

/** Key-date label for client_searches.closing_date on this kind of deal. */
export function closingDateLabelFor(deal: DealTypeLike): string {
  return dealType(deal).lease ? 'Lease signing' : 'Closing day';
}

/** Key-date label for client_searches.lease_start. */
export function leaseStartLabelFor(deal: DealTypeLike): string {
  return dealType(deal).commercial ? 'Commencement' : 'Move-in';
}
