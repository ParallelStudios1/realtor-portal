/**
 * Deal vocabulary — mobile mirror of admin/lib/dealKind.ts. Keep the two
 * identical (the web file is the source; this copy adds the short stepper
 * labels at the bottom). Every helper takes a DealFlavor: the deal row
 * itself (kind + transaction_type + property_class) or a bare kind string,
 * which reads as a residential sale.
 *
 * A deal's flavor is three independent choices stored on client_searches:
 *   kind              'buyer' | 'seller'   the side we represent. On a lease
 *                                          the same values mean tenant and
 *                                          landlord.
 *   transaction_type  'sale' | 'lease'
 *   property_class    'residential' | 'commercial'
 */

export type DealKind = 'buyer' | 'seller' | 'both' | null | undefined;
export type DealSide = 'buyer' | 'seller';
export type TransactionType = 'sale' | 'lease';
export type PropertyClass = 'residential' | 'commercial';
export type FlavorKey = 'res_sale' | 'com_sale' | 'res_lease' | 'com_lease';

/** Anything shaped like a deal row that identifies its flavor. */
export type DealTypeLike = {
  kind?: string | null;
  transaction_type?: string | null;
  property_class?: string | null;
};

/** The deal (preferred) or a bare kind string (read as a residential sale). */
export type DealFlavor = DealTypeLike | string | null | undefined;

export type DealType = {
  side: DealSide;
  lease: boolean;
  commercial: boolean;
  key: FlavorKey;
  /** Residential sale — the pipeline a firm's custom phase labels were written for. */
  standard: boolean;
};

export function dealType(f: DealFlavor): DealType {
  const o: DealTypeLike =
    f && typeof f === 'object' ? f : { kind: (f as string | null | undefined) ?? null };
  const side: DealSide = o.kind === 'seller' ? 'seller' : 'buyer';
  const lease = o.transaction_type === 'lease';
  const commercial = o.property_class === 'commercial';
  const key = ((commercial ? 'com_' : 'res_') + (lease ? 'lease' : 'sale')) as FlavorKey;
  return { side, lease, commercial, key, standard: !lease && !commercial };
}

export function isSellerKind(f: DealFlavor): boolean {
  return dealType(f).side === 'seller';
}

export function isLeaseDeal(f: DealFlavor): boolean {
  return dealType(f).lease;
}

export function isCommercialDeal(f: DealFlavor): boolean {
  return dealType(f).commercial;
}

/** Clean, validated deal-type fields for an insert/update. */
export function normalizeDealType(input: {
  kind?: unknown;
  transaction_type?: unknown;
  property_class?: unknown;
  property_type?: unknown;
}): {
  kind: DealSide;
  transaction_type: TransactionType;
  property_class: PropertyClass;
  property_type: string | null;
} {
  const kind: DealSide = input.kind === 'seller' ? 'seller' : 'buyer';
  const transaction_type: TransactionType = input.transaction_type === 'lease' ? 'lease' : 'sale';
  const property_class: PropertyClass =
    input.property_class === 'commercial' ? 'commercial' : 'residential';
  const rawType = typeof input.property_type === 'string' ? input.property_type.trim() : '';
  const known = (property_class === 'commercial'
    ? COMMERCIAL_PROPERTY_TYPES
    : RESIDENTIAL_PROPERTY_TYPES
  ).some((t) => t.id === rawType);
  return {
    kind,
    transaction_type,
    property_class,
    property_type: known ? rawType : null,
  };
}

/**
 * Canonical phase order - the single source of truth for every stepper and
 * picker. Mirrors the Postgres `deal_phase` enum exactly. Don't fork this
 * list locally: divergent copies are how /deal ended up missing
 * `counter_offer` while /client showed all seven.
 */
export const DEAL_PHASES = [
  'searching',
  'awaiting_offer',
  'offer_made',
  'counter_offer',
  'under_contract',
  'closing',
  'closed',
] as const;

type Table = Record<string, string>;
type Sided = { buyer: Table; seller: Table };

// -- Phase labels -----------------------------------------------------------

const PHASE_LABELS: Record<FlavorKey, Sided> = {
  res_sale: {
    buyer: {
      searching: 'Home search',
      awaiting_offer: 'Preparing offer',
      offer_made: 'Offer submitted',
      counter_offer: 'Negotiating',
      under_contract: 'Under contract',
      closing: 'Closing',
      closed: 'Closed',
    },
    seller: {
      searching: 'Listing prep',
      awaiting_offer: 'Active · Listed',
      offer_made: 'Offer received',
      counter_offer: 'Negotiating',
      under_contract: 'Under contract',
      closing: 'Closing',
      closed: 'Sold',
    },
  },
  com_sale: {
    buyer: {
      searching: 'Property search',
      awaiting_offer: 'Preparing LOI',
      offer_made: 'LOI submitted',
      counter_offer: 'Negotiating',
      under_contract: 'Under contract',
      closing: 'Closing',
      closed: 'Closed',
    },
    seller: {
      searching: 'Listing prep',
      awaiting_offer: 'On the market',
      offer_made: 'LOI received',
      counter_offer: 'Negotiating',
      under_contract: 'Under contract',
      closing: 'Closing',
      closed: 'Sold',
    },
  },
  res_lease: {
    buyer: {
      searching: 'Rental search',
      awaiting_offer: 'Preparing application',
      offer_made: 'Application submitted',
      counter_offer: 'Negotiating',
      under_contract: 'Approved',
      closing: 'Lease signing',
      closed: 'Leased',
    },
    seller: {
      searching: 'Listing prep',
      awaiting_offer: 'Listed for rent',
      offer_made: 'Application received',
      counter_offer: 'Negotiating',
      under_contract: 'Tenant approved',
      closing: 'Lease signing',
      closed: 'Leased',
    },
  },
  com_lease: {
    buyer: {
      searching: 'Space search',
      awaiting_offer: 'Preparing proposal',
      offer_made: 'Proposal submitted',
      counter_offer: 'Negotiating',
      under_contract: 'Lease drafting',
      closing: 'Lease signing',
      closed: 'Leased',
    },
    seller: {
      searching: 'Listing prep',
      awaiting_offer: 'On the market',
      offer_made: 'Proposal received',
      counter_offer: 'Negotiating',
      under_contract: 'Lease drafting',
      closing: 'Lease signing',
      closed: 'Leased',
    },
  },
};

// -- "What's happening now" -------------------------------------------------

const PHASE_MESSAGES: Record<FlavorKey, Sided> = {
  res_sale: {
    buyer: {
      searching: 'We are finding and touring homes that fit what you are looking for.',
      awaiting_offer: 'You found a home you love. We are putting your offer together.',
      offer_made: 'Your offer is in. We are waiting to hear back from the seller.',
      counter_offer: 'We are negotiating the terms to get you the best deal.',
      under_contract:
        'Your offer was accepted! Inspection, appraisal, and financing happen during this stretch.',
      closing: 'Almost home. We are finalizing the paperwork and scheduling your closing.',
      closed: 'It is official - congratulations on your new home!',
    },
    seller: {
      searching:
        'We are getting your home ready to list - pricing, photos, prep, and paperwork.',
      awaiting_offer:
        'Your home is active on the market. We are coordinating showings and watching for offers.',
      offer_made:
        'An offer has come in. We are reviewing the terms together and deciding how to respond.',
      counter_offer: 'We are negotiating the terms of an offer to get you the best result.',
      under_contract:
        'You are under contract. Inspection, appraisal, and the buyer’s financing happen during this stretch.',
      closing: 'You are almost there. We are finalizing documents and coordinating the closing.',
      closed: 'Sold and closed. Congratulations on the sale!',
    },
  },
  com_sale: {
    buyer: {
      searching: 'We are finding and touring properties that fit your criteria.',
      awaiting_offer: 'You picked a property. We are putting the letter of intent together.',
      offer_made: 'Your LOI is in. We are waiting to hear back from the seller.',
      counter_offer: 'We are negotiating price and terms with the seller.',
      under_contract:
        'The purchase agreement is signed. Due diligence, financing, and title work happen now.',
      closing: 'We are finalizing the closing documents and lining up funding.',
      closed: 'The purchase is closed. Congratulations on the acquisition.',
    },
    seller: {
      searching:
        'We are preparing the property for market - pricing, the offering package, and marketing.',
      awaiting_offer:
        'The property is on the market. We are fielding inquiries and tours and watching for LOIs.',
      offer_made:
        'An LOI came in. We are reviewing the terms together and deciding how to respond.',
      counter_offer: 'We are negotiating price and terms with the buyer.',
      under_contract:
        'The purchase agreement is signed. The buyer is working through due diligence and financing.',
      closing: 'We are finalizing the closing documents and coordinating the closing.',
      closed: 'Sold and closed. Congratulations on the sale.',
    },
  },
  res_lease: {
    buyer: {
      searching: 'We are finding and touring rentals that fit what you need.',
      awaiting_offer: 'You picked a place. We are getting your rental application ready.',
      offer_made: 'Your application is in. We are waiting to hear back from the landlord.',
      counter_offer: 'We are working out the lease terms with the landlord.',
      under_contract: 'You are approved. The lease is being prepared for signing.',
      closing: 'We are getting the lease signed and the deposit and move-in details squared away.',
      closed: 'The lease is signed. Welcome to your new place.',
    },
    seller: {
      searching: 'We are getting the rental ready to list - the rent, photos, and the listing.',
      awaiting_offer: 'The rental is listed. We are showing it and screening applicants.',
      offer_made: 'An application came in. We are reviewing it together.',
      counter_offer: 'We are working out the lease terms with the applicant.',
      under_contract: 'You approved a tenant. The lease is being prepared for signing.',
      closing: 'We are getting the lease signed and collecting the deposit and first month’s rent.',
      closed: 'The lease is signed and the rental is leased.',
    },
  },
  com_lease: {
    buyer: {
      searching: 'We are touring spaces that fit your size, location, and budget.',
      awaiting_offer: 'You picked a space. We are preparing the proposal for the landlord.',
      offer_made: 'Your proposal is in. We are waiting on the landlord’s response.',
      counter_offer: 'We are negotiating rent, term, and concessions with the landlord.',
      under_contract: 'The terms are agreed. The lease document is being drafted and reviewed.',
      closing:
        'The lease is ready to sign. The deposit, insurance, and move-in are being lined up.',
      closed: 'The lease is signed. Congratulations on the new space.',
    },
    seller: {
      searching:
        'We are preparing the space for market - the asking rate, marketing materials, and the listing.',
      awaiting_offer:
        'The space is on the market. We are touring prospects and watching for proposals.',
      offer_made:
        'A proposal came in. We are reviewing the terms together and deciding how to respond.',
      counter_offer: 'We are negotiating rent, term, and concessions with the prospective tenant.',
      under_contract: 'The terms are agreed. The lease document is being drafted and reviewed.',
      closing:
        'The lease is ready to sign. The deposit, insurance, and move-in are being lined up.',
      closed: 'The lease is signed and the space is leased.',
    },
  },
};

// -- "What happens next" ----------------------------------------------------

const NEXT_STEP_HINTS: Record<FlavorKey, Sided> = {
  res_sale: {
    buyer: {
      searching: 'Next: pick the home you want to make an offer on.',
      awaiting_offer: 'Next: submit your offer to the seller.',
      offer_made: 'Next: the seller accepts, counters, or declines.',
      counter_offer: 'Next: agree on final terms and go under contract.',
      under_contract: 'Next: complete inspection, appraisal, and financing.',
      closing: 'Next: sign the closing documents and get your keys.',
      closed: '',
    },
    seller: {
      searching: 'Next: finalize pricing and go live on the market.',
      awaiting_offer: 'Next: review offers as they come in.',
      offer_made: 'Next: accept, counter, or decline the offer.',
      counter_offer: 'Next: agree on final terms and go under contract.',
      under_contract: 'Next: the buyer completes inspection and financing.',
      closing: 'Next: sign the closing documents and hand over the keys.',
      closed: '',
    },
  },
  com_sale: {
    buyer: {
      searching: 'Next: pick the property you want to pursue.',
      awaiting_offer: 'Next: send the LOI to the seller.',
      offer_made: 'Next: the seller accepts, counters, or declines.',
      counter_offer: 'Next: agree on terms and sign the purchase agreement.',
      under_contract: 'Next: finish due diligence and line up financing.',
      closing: 'Next: sign the closing documents and fund the purchase.',
      closed: '',
    },
    seller: {
      searching: 'Next: finalize pricing and launch the marketing.',
      awaiting_offer: 'Next: review LOIs as they come in.',
      offer_made: 'Next: accept, counter, or decline the LOI.',
      counter_offer: 'Next: agree on terms and sign the purchase agreement.',
      under_contract: 'Next: the buyer finishes due diligence and financing.',
      closing: 'Next: sign the closing documents and transfer the property.',
      closed: '',
    },
  },
  res_lease: {
    buyer: {
      searching: 'Next: pick the rental you want to apply for.',
      awaiting_offer: 'Next: submit your rental application.',
      offer_made: 'Next: the landlord approves or declines the application.',
      counter_offer: 'Next: agree on the lease terms.',
      under_contract: 'Next: review and sign the lease.',
      closing: 'Next: sign the lease, pay the deposit, and get the keys.',
      closed: '',
    },
    seller: {
      searching: 'Next: set the rent and list the rental.',
      awaiting_offer: 'Next: review applications as they come in.',
      offer_made: 'Next: approve or decline the application.',
      counter_offer: 'Next: agree on the lease terms.',
      under_contract: 'Next: send the lease out for signing.',
      closing: 'Next: collect the signed lease and deposit, then hand over the keys.',
      closed: '',
    },
  },
  com_lease: {
    buyer: {
      searching: 'Next: shortlist the spaces worth a proposal.',
      awaiting_offer: 'Next: send the proposal to the landlord.',
      offer_made: 'Next: the landlord accepts, counters, or declines.',
      counter_offer: 'Next: agree on terms and sign the LOI.',
      under_contract: 'Next: finalize the lease document.',
      closing: 'Next: sign the lease and deliver the deposit and insurance certificate.',
      closed: '',
    },
    seller: {
      searching: 'Next: set the asking rate and launch the marketing.',
      awaiting_offer: 'Next: review proposals as they come in.',
      offer_made: 'Next: accept, counter, or decline the proposal.',
      counter_offer: 'Next: agree on terms and sign the LOI.',
      under_contract: 'Next: finalize the lease document.',
      closing: 'Next: collect the signed lease, deposit, and insurance certificate.',
      closed: '',
    },
  },
};

// -- Milestone lines (deal chat, SMS) ----------------------------------------
// No emojis: these land in chat, email, and text messages.

const CELEBRATIONS: Record<FlavorKey, Sided> = {
  res_sale: {
    buyer: {
      awaiting_offer:
        'You and your agent have agreed on the home. Next step is preparing and submitting your offer.',
      offer_made: 'Offer is in! Your agent has submitted your offer. Fingers crossed.',
      counter_offer: 'Counter-offer phase - your agent is negotiating. Hang tight.',
      under_contract:
        'Congrats - you are under contract! Big step. Your agent will line up inspection and appraisal next.',
      closing: 'You are in the closing phase. Wire instructions and final paperwork are coming.',
      closed: 'Congrats! The house is officially yours. Welcome home.',
    },
    seller: {
      awaiting_offer:
        'Your home is live on the market. Your agent is coordinating showings and watching for offers.',
      offer_made: 'An offer has come in on your home. Your agent will walk you through the terms.',
      counter_offer: 'Counter-offer phase - your agent is negotiating the terms for you.',
      under_contract:
        "Congrats - you are under contract! The buyer's inspection, appraisal, and financing come next.",
      closing: 'You are in the closing phase. Final paperwork is in motion - almost done.',
      closed: 'Congrats! Your sale is closed.',
    },
  },
  com_sale: {
    buyer: {
      awaiting_offer: 'You picked the property. Next step is the letter of intent.',
      offer_made: 'Your LOI has been submitted. Now we wait on the seller.',
      counter_offer: 'Negotiations are underway with the seller.',
      under_contract: 'The purchase agreement is signed. Due diligence starts now.',
      closing: 'You are in the closing phase. Final documents and funding are being lined up.',
      closed: 'The purchase is closed. Congratulations on the acquisition.',
    },
    seller: {
      awaiting_offer:
        'The property is on the market. Your broker is fielding inquiries and watching for LOIs.',
      offer_made: 'An LOI came in on the property. Your broker will walk you through the terms.',
      counter_offer: 'Negotiations are underway with the buyer.',
      under_contract: "The purchase agreement is signed. The buyer's due diligence starts now.",
      closing: 'You are in the closing phase. Final documents are in motion.',
      closed: 'The sale is closed. Congratulations.',
    },
  },
  res_lease: {
    buyer: {
      awaiting_offer: 'You picked a rental. Next step is your application.',
      offer_made: 'Your rental application has been submitted.',
      counter_offer: 'Your agent is working out the lease terms with the landlord.',
      under_contract: 'You are approved. The lease is being prepared.',
      closing: 'Time to sign the lease. Deposit and move-in details are coming.',
      closed: 'The lease is signed. Welcome to your new place.',
    },
    seller: {
      awaiting_offer: 'Your rental is listed. Your agent is showing it and screening applicants.',
      offer_made: 'An application came in on your rental. Your agent will walk you through it.',
      counter_offer: 'Your agent is working out the lease terms with the applicant.',
      under_contract: 'You approved a tenant. The lease is being prepared.',
      closing: 'The lease is going out for signatures.',
      closed: 'The lease is signed. Your rental is leased.',
    },
  },
  com_lease: {
    buyer: {
      awaiting_offer: 'You picked a space. Next step is the proposal to the landlord.',
      offer_made: 'Your proposal has been sent to the landlord.',
      counter_offer: 'Negotiations are underway with the landlord.',
      under_contract: 'Terms are agreed. The lease is being drafted.',
      closing: 'The lease is ready for signatures.',
      closed: 'The lease is signed. Congratulations on the new space.',
    },
    seller: {
      awaiting_offer:
        'The space is on the market. Your broker is touring prospects and watching for proposals.',
      offer_made: 'A proposal came in on the space. Your broker will walk you through the terms.',
      counter_offer: 'Negotiations are underway with the prospective tenant.',
      under_contract: 'Terms are agreed. The lease is being drafted.',
      closing: 'The lease is ready for signatures.',
      closed: 'The lease is signed. The space is leased.',
    },
  },
};

function sided(table: Record<FlavorKey, Sided>, f: DealFlavor): Table {
  const t = dealType(f);
  return table[t.key][t.side];
}

/**
 * Phase label that adapts to the deal. A firm's custom labels apply to the
 * residential-sale pipeline they were written for; commercial and lease deals
 * always use their own wording.
 */
export function phaseLabelFor(
  phase: string | null | undefined,
  f: DealFlavor,
  overrides?: Record<string, string> | null
): string {
  const p = phase || 'searching';
  if (overrides && overrides[p] && dealType(f).standard) return overrides[p];
  return sided(PHASE_LABELS, f)[p] || p.replace(/_/g, ' ');
}

/** Per-phase "what's happening" message that adapts to the deal. */
export function phaseMessageFor(
  phase: string | null | undefined,
  f: DealFlavor,
  overrides?: Record<string, string> | null
): string {
  const p = phase || 'searching';
  if (overrides && overrides[p] && dealType(f).standard) return overrides[p];
  return sided(PHASE_MESSAGES, f)[p] || '';
}

/** Short "what happens next" hint that adapts to the deal. */
export function nextStepHintFor(phase: string | null | undefined, f: DealFlavor): string {
  return sided(NEXT_STEP_HINTS, f)[phase || 'searching'] || '';
}

/** One-line milestone message posted to deal chat and texted on a phase change. */
export function celebrationFor(phase: string, f: DealFlavor): string | null {
  return sided(CELEBRATIONS, f)[phase] || null;
}

/** Email heading for a phase change. */
export function phaseHeadlineFor(phase: string, f: DealFlavor): string {
  const t = dealType(f);
  if (t.standard) {
    const seller = t.side === 'seller';
    const legacy: Record<string, string> = {
      offer_made: seller ? 'Offer received' : 'Offer submitted',
      under_contract: 'Under contract',
      closing: 'Entering closing',
      closed: seller ? 'Sold' : 'Closed',
    };
    if (legacy[phase]) return legacy[phase];
  } else if (['offer_made', 'under_contract', 'closing', 'closed'].includes(phase)) {
    // Milestones read as the event itself: "LOI submitted", "Lease drafting", "Leased".
    return phaseLabelFor(phase, f);
  }
  return 'Now: ' + phaseLabelFor(phase, f);
}

// -- Nouns -------------------------------------------------------------------

export type DealTerms = {
  /** "Purchase", "Listing", "Commercial lease", … */
  typeLabel: string;
  /** "Residential sale", "Commercial lease", … — the flavor without the side. */
  flavorLabel: string;
  /** The principal client's role: Buyer, Seller, Tenant, Landlord. */
  clientRole: string;
  /** The other side of the table. */
  otherRole: string;
  /** Lowercase singular: home, property, rental, space. */
  property: string;
  properties: string;
  Property: string;
  Properties: string;
  /** offer, LOI, application, proposal. */
  offer: string;
  offers: string;
  Offer: string;
  Offers: string;
  /** price | rent */
  price: string;
  /** closing | lease signing */
  closing: string;
  Closing: string;
  /** Label for client_searches.closing_date. */
  closingDateLabel: string;
  /** The deal's chosen property: "Agreed home", "Chosen space", … */
  agreedLabel: string;
  /** Button on the workspace that opens the contract step. */
  contractAction: string;
  /** What the client is doing, for invites: "home search", "lease listing", … */
  journey: string;
};

export function dealTerms(f: DealFlavor): DealTerms {
  const t = dealType(f);
  const seller = t.side === 'seller';
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  let property: string;
  let properties: string;
  let offer: string;
  let offers: string;
  let typeLabel: string;
  let flavorLabel: string;
  let contractAction: string;
  let journey: string;
  switch (t.key) {
    case 'com_sale':
      property = 'property';
      properties = 'properties';
      offer = 'LOI';
      offers = 'LOIs';
      typeLabel = seller ? 'Commercial listing' : 'Commercial purchase';
      flavorLabel = 'Commercial sale';
      contractAction = 'Go under contract';
      journey = seller ? 'property sale' : 'property purchase';
      break;
    case 'res_lease':
      property = 'rental';
      properties = 'rentals';
      offer = 'application';
      offers = 'applications';
      typeLabel = seller ? 'Rental listing' : 'Rental';
      flavorLabel = 'Residential lease';
      contractAction = seller ? 'Approve a tenant' : 'Mark approved';
      journey = seller ? 'rental listing' : 'rental search';
      break;
    case 'com_lease':
      property = 'space';
      properties = 'spaces';
      offer = 'proposal';
      offers = 'proposals';
      typeLabel = seller ? 'Lease listing' : 'Commercial lease';
      flavorLabel = 'Commercial lease';
      contractAction = 'Mark LOI signed';
      journey = seller ? 'lease listing' : 'space search';
      break;
    default:
      property = 'home';
      properties = 'homes';
      offer = 'offer';
      offers = 'offers';
      typeLabel = seller ? 'Listing' : 'Purchase';
      flavorLabel = 'Residential sale';
      contractAction = 'Go under contract';
      journey = seller ? 'home sale' : 'home search';
  }
  const clientRole = t.lease ? (seller ? 'Landlord' : 'Tenant') : seller ? 'Seller' : 'Buyer';
  const otherRole = t.lease ? (seller ? 'Tenant' : 'Landlord') : seller ? 'Buyer' : 'Seller';
  return {
    typeLabel,
    flavorLabel,
    clientRole,
    otherRole,
    property,
    properties,
    Property: cap(property),
    Properties: cap(properties),
    offer,
    offers,
    Offer: offer === 'LOI' ? 'LOI' : cap(offer),
    Offers: offers === 'LOIs' ? 'LOIs' : cap(offers),
    price: t.lease ? 'rent' : 'price',
    closing: t.lease ? 'lease signing' : 'closing',
    Closing: t.lease ? 'Lease signing' : 'Closing',
    closingDateLabel: t.lease ? 'Lease signing' : 'Closing date',
    agreedLabel: t.key === 'res_sale' ? 'Agreed home' : t.lease ? `Chosen ${property}` : 'Agreed property',
    contractAction,
    journey,
  };
}

/** "Residential sale · Buyer", "Commercial lease · Landlord · Office". */
export function dealTypeSummary(
  d: DealTypeLike & { property_type?: string | null }
): string {
  const terms = dealTerms(d);
  return [terms.flavorLabel, terms.clientRole, d.property_type ? propertyTypeLabel(d.property_type) : null]
    .filter(Boolean)
    .join(' · ');
}

/** Party role label that reads right on this deal (buyer → Tenant on a lease). */
export function roleLabelFor(role: string | null | undefined, f?: DealFlavor): string {
  const lease = f !== undefined && dealType(f).lease;
  switch (role) {
    case 'buyer':
      return lease ? 'Tenant' : 'Buyer';
    case 'seller':
      return lease ? 'Landlord' : 'Seller';
    case 'co_realtor':
      return 'Co-realtor';
    case 'title_agent':
      return 'Title agent';
    case 'mortgage_broker':
      return 'Mortgage broker';
    case 'property_manager':
      return 'Property manager';
    case null:
    case undefined:
    case '':
      return 'Party';
    default:
      return role.charAt(0).toUpperCase() + role.slice(1).replace(/_/g, ' ');
  }
}

/** "buyer side" / "tenant side" for a co-realtor's `represents`. */
export function sideLabelFor(represents: string | null | undefined, f?: DealFlavor): string {
  if (represents !== 'buyer' && represents !== 'seller') return '';
  const lease = f !== undefined && dealType(f).lease;
  if (lease) return represents === 'buyer' ? 'tenant side' : 'landlord side';
  return represents + ' side';
}

// -- Property types ---------------------------------------------------------

export const RESIDENTIAL_PROPERTY_TYPES = [
  { id: 'single_family', label: 'Single family' },
  { id: 'condo', label: 'Condo' },
  { id: 'townhouse', label: 'Townhouse' },
  { id: 'multi_family', label: 'Multi-family (2-4 units)' },
  { id: 'land', label: 'Land' },
  { id: 'manufactured', label: 'Manufactured' },
] as const;

export const COMMERCIAL_PROPERTY_TYPES = [
  { id: 'office', label: 'Office' },
  { id: 'retail', label: 'Retail' },
  { id: 'industrial', label: 'Industrial' },
  { id: 'flex', label: 'Flex' },
  { id: 'multifamily', label: 'Multifamily' },
  { id: 'mixed_use', label: 'Mixed use' },
  { id: 'land', label: 'Land' },
  { id: 'medical', label: 'Medical office' },
  { id: 'hospitality', label: 'Hospitality' },
  { id: 'self_storage', label: 'Self storage' },
  { id: 'special_purpose', label: 'Special purpose' },
  { id: 'other', label: 'Other' },
] as const;

export function propertyTypesFor(f: DealFlavor) {
  return dealType(f).commercial ? COMMERCIAL_PROPERTY_TYPES : RESIDENTIAL_PROPERTY_TYPES;
}

export function propertyTypeLabel(id: string | null | undefined): string {
  if (!id) return '';
  const hit =
    COMMERCIAL_PROPERTY_TYPES.find((t) => t.id === id) ||
    RESIDENTIAL_PROPERTY_TYPES.find((t) => t.id === id);
  return hit ? hit.label : id.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
}

// -- Rent ---------------------------------------------------------------------

export type RentBasis = 'month' | 'year' | 'sf_year' | 'sf_month';

export const RENT_BASES: { id: RentBasis; label: string; short: string }[] = [
  { id: 'month', label: 'per month', short: '/mo' },
  { id: 'year', label: 'per year', short: '/yr' },
  { id: 'sf_year', label: 'per SF per year', short: '/SF/yr' },
  { id: 'sf_month', label: 'per SF per month', short: '/SF/mo' },
];

export function isRentBasis(v: unknown): v is RentBasis {
  return v === 'month' || v === 'year' || v === 'sf_year' || v === 'sf_month';
}

/** Residential rent is quoted monthly; commercial per square foot per year. */
export function defaultRentBasis(f: DealFlavor): RentBasis {
  return dealType(f).commercial ? 'sf_year' : 'month';
}

function moneyText(n: number, cents: boolean): string {
  return (
    '$' +
    n.toLocaleString('en-US', {
      minimumFractionDigits: cents ? 2 : 0,
      maximumFractionDigits: cents ? 2 : 0,
    })
  );
}

/** "$2,400/mo", "$28.50/SF/yr". Null when there's no amount. */
export function formatRent(
  amount: number | string | null | undefined,
  basis: string | null | undefined
): string | null {
  if (amount === null || amount === undefined || amount === '') return null;
  const n = Number(amount);
  if (!Number.isFinite(n)) return null;
  const b = RENT_BASES.find((x) => x.id === basis);
  const perSf = basis === 'sf_year' || basis === 'sf_month';
  const cents = perSf && Math.round(n * 100) % 100 !== 0;
  return moneyText(n, cents) + (b ? b.short : '');
}

export const LEASE_TYPES = [
  { id: 'nnn', label: 'NNN (triple net)', short: 'NNN' },
  { id: 'modified_gross', label: 'Modified gross', short: 'Modified gross' },
  { id: 'full_service', label: 'Full service gross', short: 'Full service' },
  { id: 'gross', label: 'Gross', short: 'Gross' },
  { id: 'absolute_net', label: 'Absolute net', short: 'Absolute net' },
  { id: 'ground', label: 'Ground lease', short: 'Ground lease' },
  { id: 'percentage', label: 'Percentage rent', short: 'Percentage' },
] as const;

export function leaseTypeLabel(id: string | null | undefined, short = false): string {
  if (!id) return '';
  const hit = LEASE_TYPES.find((t) => t.id === id);
  return hit ? (short ? hit.short : hit.label) : id;
}

/** "60 months" → "5 years"; 18 → "18 months". */
export function formatTerm(months: number | string | null | undefined): string | null {
  const n = Number(months);
  if (!months || !Number.isFinite(n) || n <= 0) return null;
  if (n % 12 === 0) {
    const y = n / 12;
    return y + (y === 1 ? ' year' : ' years');
  }
  return n + (n === 1 ? ' month' : ' months');
}

/** Base rent for one month at the starting rate. Needs SF for per-SF rates. */
export function monthlyRent(
  rate: number | string | null | undefined,
  basis: string | null | undefined,
  sf?: number | string | null
): number | null {
  if (rate === null || rate === undefined || rate === '') return null;
  const r = Number(rate);
  if (!Number.isFinite(r)) return null;
  const area = sf === null || sf === undefined || sf === '' ? NaN : Number(sf);
  switch (basis) {
    case 'month':
      return r;
    case 'year':
      return r / 12;
    case 'sf_year':
      return Number.isFinite(area) && area > 0 ? (r * area) / 12 : null;
    case 'sf_month':
      return Number.isFinite(area) && area > 0 ? r * area : null;
    default:
      return null;
  }
}

/**
 * Total base rent over the term: annual escalations compound each lease
 * year, and free-rent months are abated at the starting rate. Null when the
 * rate, basis, term (or SF for per-SF rates) is missing.
 */
export function totalLeaseValue(input: {
  rate: number | string | null | undefined;
  basis: string | null | undefined;
  sf?: number | string | null;
  termMonths: number | string | null | undefined;
  escalationPct?: number | string | null;
  freeRentMonths?: number | string | null;
}): number | null {
  const m0 = monthlyRent(input.rate, input.basis, input.sf);
  const term = Number(input.termMonths);
  if (m0 === null || !Number.isFinite(term) || term <= 0) return null;
  const esc = Number(input.escalationPct) / 100;
  const growth = Number.isFinite(esc) ? esc : 0;
  let total = 0;
  for (let i = 0; i < Math.floor(term); i++) {
    total += m0 * Math.pow(1 + growth, Math.floor(i / 12));
  }
  const free = Math.min(Math.max(Number(input.freeRentMonths) || 0, 0), term);
  total -= m0 * free;
  return Math.max(0, Math.round(total));
}

/** Last day of a lease that starts on `start` and runs `termMonths`. */
export function leaseEndFrom(
  start: string | null | undefined,
  termMonths: number | string | null | undefined
): string | null {
  const term = Number(termMonths);
  if (!start || !Number.isFinite(term) || term <= 0) return null;
  const [y, m, d] = String(start).slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return null;
  const monthIndex = m - 1 + Math.floor(term);
  const daysInTarget = new Date(Date.UTC(y, monthIndex + 1, 0)).getUTCDate();
  const end = new Date(Date.UTC(y, monthIndex, Math.min(d, daysInTarget)));
  end.setUTCDate(end.getUTCDate() - 1);
  return end.toISOString().slice(0, 10);
}

// -- Money and property facts -------------------------------------------------

export function moneyOrNull(v: number | string | null | undefined): string | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? moneyText(n, false) : null;
}

type HouseFacts = {
  list_price?: number | string | null;
  bedrooms?: number | null;
  bathrooms?: number | string | null;
  square_feet?: number | null;
  property_type?: string | null;
  units?: number | null;
  cap_rate?: number | string | null;
  noi?: number | string | null;
  occupancy_pct?: number | string | null;
  lease_rate?: number | string | null;
  lease_rate_basis?: string | null;
  lease_type?: string | null;
  building_class?: string | null;
  clear_height_ft?: number | string | null;
  loading_docks?: number | null;
  status?: string | null;
};

/**
 * The short facts line under a property: price (or rent) first, then what a
 * person in this kind of deal cares about. Residential: beds, baths, sq ft.
 * Commercial: type, size, units, cap rate. Leases lead with the asking rent.
 */
export function propertyFacts(
  h: HouseFacts,
  f: DealFlavor,
  opts?: { price?: boolean }
): string[] {
  const t = dealType(f);
  const out: (string | null)[] = [];
  const rent = formatRent(h.lease_rate, h.lease_rate_basis);
  if (opts?.price !== false) {
    if (t.lease) {
      out.push(rent ? rent + (h.lease_type ? ' ' + leaseTypeLabel(h.lease_type, true) : '') : null);
    } else {
      out.push(moneyOrNull(h.list_price));
    }
  }
  if (t.commercial) {
    if (h.property_type) out.push(propertyTypeLabel(h.property_type));
    if (h.building_class) out.push('Class ' + String(h.building_class).replace(/^class\s*/i, ''));
    if (h.square_feet) out.push(Number(h.square_feet).toLocaleString('en-US') + ' SF');
    if (h.units) out.push(h.units + (Number(h.units) === 1 ? ' unit' : ' units'));
    if (!t.lease && h.cap_rate != null && h.cap_rate !== '') out.push(Number(h.cap_rate) + '% cap');
    if (h.clear_height_ft != null && h.clear_height_ft !== '') out.push(Number(h.clear_height_ft) + "' clear");
    if (h.loading_docks) out.push(h.loading_docks + (Number(h.loading_docks) === 1 ? ' dock' : ' docks'));
  } else {
    if (h.bedrooms) out.push(h.bedrooms + ' bd');
    if (h.bathrooms) out.push(h.bathrooms + ' ba');
    if (h.square_feet) out.push(Number(h.square_feet).toLocaleString('en-US') + ' sq ft');
  }
  return out.filter(Boolean) as string[];
}

/**
 * The full fact sheet for a commercial property (label / value rows) - the
 * detail view's companion to the short propertyFacts line. Only facts that
 * are filled in; an empty list on a residential deal.
 */
export function commercialDetailRows(
  h: HouseFacts & {
    zoning?: string | null;
    opex_psf?: number | string | null;
    parking_spaces?: number | null;
    year_built?: number | null;
    lot_acres?: number | string | null;
  },
  f: DealFlavor
): { label: string; value: string }[] {
  const t = dealType(f);
  if (!t.commercial) return [];
  const has = (v: unknown) => v !== null && v !== undefined && v !== '';
  const num = (v: unknown) => Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 });
  const rows: { label: string; value: string }[] = [];
  const add = (label: string, ok: boolean, value: () => string) => {
    if (ok) rows.push({ label, value: value() });
  };
  add('Property type', has(h.property_type), () => propertyTypeLabel(h.property_type));
  add(t.lease ? 'Space' : 'Building size', has(h.square_feet), () => num(h.square_feet) + ' SF');
  add('Units', has(h.units), () => num(h.units));
  add('Building class', has(h.building_class), () => 'Class ' + String(h.building_class).replace(/^class\s*/i, ''));
  add('Year built', has(h.year_built), () => String(h.year_built));
  add('Lot', has(h.lot_acres), () => num(h.lot_acres) + ' acres');
  add('Zoning', has(h.zoning), () => String(h.zoning));
  if (!t.lease) {
    add('NOI', has(h.noi), () => (moneyOrNull(h.noi) || '') + '/yr');
    add('Cap rate', has(h.cap_rate), () => num(h.cap_rate) + '%');
    add('Occupancy', has(h.occupancy_pct), () => num(h.occupancy_pct) + '%');
  } else {
    add('Lease type', has(h.lease_type), () => leaseTypeLabel(h.lease_type));
    add('OpEx / CAM', has(h.opex_psf), () => '$' + num(h.opex_psf) + '/SF/yr');
  }
  add('Parking', has(h.parking_spaces), () => num(h.parking_spaces) + ' spaces');
  add('Clear height', has(h.clear_height_ft), () => num(h.clear_height_ft) + ' ft');
  add('Loading docks', has(h.loading_docks), () => num(h.loading_docks));
  return rows;
}

/** Headline number for a deal in lists: agreed price, or agreed rent on a lease. */
export function dealValueLabel(d: DealTypeLike & {
  agreed_price?: number | string | null;
  closing_amount?: number | string | null;
  lease_rate?: number | string | null;
  lease_rate_basis?: string | null;
}): string | null {
  if (dealType(d).lease) return formatRent(d.lease_rate, d.lease_rate_basis);
  return moneyOrNull(d.agreed_price ?? d.closing_amount ?? null);
}

type DealNumbers = DealTypeLike & {
  buyer_desired_offer?: number | string | null;
  offer_amount?: number | string | null;
  counter_offer_amount?: number | string | null;
  agreed_price?: number | string | null;
  closing_amount?: number | string | null;
  earnest_money?: number | string | null;
  commission_pct?: number | string | null;
  commission_amount?: number | string | null;
  closing_date?: string | null;
  lease_rate?: number | string | null;
  lease_rate_basis?: string | null;
  lease_term_months?: number | string | null;
  lease_start?: string | null;
  lease_end?: string | null;
  lease_type?: string | null;
  leased_sf?: number | string | null;
  security_deposit?: number | string | null;
  ti_allowance_psf?: number | string | null;
  free_rent_months?: number | string | null;
  rent_escalation_pct?: number | string | null;
};

export type NumberRow = { label: string; value: string; key: string };

/**
 * Every number on a deal, labeled and formatted for its flavor, empty ones
 * dropped. `formatDate` renders date-only strings (each app has its own).
 * `sqft` is the chosen property's size, for price per SF on commercial sales.
 */
export function dealNumberRows(
  d: DealNumbers,
  formatDate: (iso: string) => string,
  opts?: { sqft?: number | string | null }
): NumberRow[] {
  const t = dealType(d);
  const rows: (NumberRow | null)[] = [];
  const add = (key: string, label: string, value: string | null | undefined) => {
    if (value) rows.push({ key, label, value });
  };
  const num = (v: unknown) => (v === null || v === undefined || v === '' ? NaN : Number(v));
  const pct = num(d.commission_pct);
  const flat = num(d.commission_amount);

  if (t.lease) {
    const basis = d.lease_rate_basis || defaultRentBasis(d);
    add('offer_amount', 'Proposed rent', Number(d.offer_amount) > 0 ? formatRent(d.offer_amount, basis) : null);
    add('counter_offer_amount', 'Counter', Number(d.counter_offer_amount) > 0 ? formatRent(d.counter_offer_amount, basis) : null);
    add('lease_rate', 'Agreed rent', formatRent(d.lease_rate, basis));
    const sf = d.leased_sf;
    if (basis === 'sf_year' || basis === 'sf_month') {
      const m = monthlyRent(d.lease_rate, basis, sf);
      add('monthly', 'Monthly base rent', m !== null ? moneyText(m, false) : null);
    }
    if (t.commercial) {
      add('lease_type', 'Lease type', leaseTypeLabel(d.lease_type));
      add('leased_sf', 'Space', num(sf) > 0 ? Number(sf).toLocaleString('en-US') + ' SF' : null);
    }
    add('lease_term_months', 'Term', formatTerm(d.lease_term_months));
    add('lease_start', t.commercial ? 'Commencement' : 'Move-in', d.lease_start ? formatDate(d.lease_start) : null);
    const end = d.lease_end || leaseEndFrom(d.lease_start, d.lease_term_months);
    add('lease_end', 'Lease ends', end ? formatDate(end) : null);
    add('rent_escalation_pct', 'Annual increase', num(d.rent_escalation_pct) > 0 ? Number(d.rent_escalation_pct) + '%' : null);
    add('free_rent_months', 'Free rent', num(d.free_rent_months) > 0 ? Number(d.free_rent_months) + (Number(d.free_rent_months) === 1 ? ' month' : ' months') : null);
    if (t.commercial) {
      const ti = num(d.ti_allowance_psf);
      add('ti_allowance_psf', 'TI allowance', ti > 0 ? moneyText(ti, ti % 1 !== 0) + '/SF' : null);
    }
    add('security_deposit', 'Security deposit', moneyOrNull(d.security_deposit));
    const total = totalLeaseValue({
      rate: d.lease_rate,
      basis,
      sf,
      termMonths: d.lease_term_months,
      escalationPct: d.rent_escalation_pct,
      freeRentMonths: d.free_rent_months,
    });
    add('total', 'Total base rent', total !== null ? moneyText(total, false) : null);
    let commission: string | null = null;
    if (Number.isFinite(flat) && flat > 0) commission = moneyText(flat, false);
    else if (Number.isFinite(pct) && pct > 0)
      commission = pct + '%' + (total !== null ? ' (' + moneyText((total * pct) / 100, false) + ')' : '');
    add('commission', 'Commission', commission);
    add('closing_date', 'Lease signing', d.closing_date ? formatDate(d.closing_date) : null);
    return rows.filter(Boolean) as NumberRow[];
  }

  add('buyer_desired_offer', t.commercial ? 'Target price' : "Buyer's target offer", Number(d.buyer_desired_offer) > 0 ? moneyOrNull(d.buyer_desired_offer) : null);
  add('offer_amount', t.commercial ? 'LOI price' : 'Offer', Number(d.offer_amount) > 0 ? moneyOrNull(d.offer_amount) : null);
  add('counter_offer_amount', 'Counter offer', Number(d.counter_offer_amount) > 0 ? moneyOrNull(d.counter_offer_amount) : null);
  add('agreed_price', 'Agreed price', Number(d.agreed_price) > 0 ? moneyOrNull(d.agreed_price) : null);
  add('closing_amount', 'Closing amount', Number(d.closing_amount) > 0 ? moneyOrNull(d.closing_amount) : null);
  if (t.commercial) {
    const price = num(d.closing_amount) > 0 ? num(d.closing_amount) : num(d.agreed_price) > 0 ? num(d.agreed_price) : NaN;
    const sqft = num(opts?.sqft);
    add('price_psf', 'Price per SF', Number.isFinite(price) && sqft > 0 ? moneyText(price / sqft, true) : null);
  }
  add('earnest_money', 'Earnest money', Number(d.earnest_money) > 0 ? moneyOrNull(d.earnest_money) : null);
  let commission: string | null = null;
  if (Number.isFinite(flat) && flat > 0) commission = moneyText(flat, false);
  else if (Number.isFinite(pct) && pct > 0) commission = pct + '%';
  add('commission', 'Commission', commission);
  add('closing_date', 'Closing date', d.closing_date ? formatDate(d.closing_date) : null);
  return rows.filter(Boolean) as NumberRow[];
}

// -- Key-date presets and the contract step ----------------------------------

const DATE_PRESETS: Record<FlavorKey, string[]> = {
  res_sale: [
    'Closing day',
    'Appraisal due',
    'Inspection',
    'Earnest money due',
    'Mortgage commitment',
    'Final walkthrough',
    'Open house',
  ],
  com_sale: [
    'Closing day',
    'Due diligence ends',
    'Earnest money due',
    'Additional deposit due',
    'Financing contingency ends',
    'Title objection deadline',
    'Survey due',
    'Environmental report due',
    'Estoppels due',
    'Property inspection',
  ],
  res_lease: [
    'Lease signing',
    'Move-in',
    'Application due',
    'Security deposit due',
    'Move-in inspection',
    'Lease ends',
    'Renewal notice deadline',
  ],
  com_lease: [
    'Lease signing',
    'Proposal due',
    'LOI signed',
    'Space plan due',
    'Possession',
    'Commencement',
    'Rent commencement',
    'Security deposit due',
    'Insurance certificate due',
    'Lease ends',
    'Renewal option deadline',
  ],
};

/** Common key dates for this kind of deal, plus "Custom". */
export function datePresetsFor(f: DealFlavor): string[] {
  return [...DATE_PRESETS[dealType(f).key], 'Custom'];
}

export type ContractStep = {
  title: string;
  intro: string;
  binding: string;
  depositDue: string;
  depositAmount: string;
  /** Null when this kind of deal has no due-diligence period. */
  diligence: string | null;
  /** Lease commencement / move-in; null on a sale. */
  start: string | null;
  closing: string;
  contractUrl: string;
  submit: string;
  otherSideQuestion: string;
  agentLabel: string;
  partyLabel: string;
  doneToast: string;
  chatLine: string;
};

/** Labels for the "Go under contract" step, per kind of deal. */
export function contractStepFor(f: DealFlavor): ContractStep {
  const t = dealType(f);
  switch (t.key) {
    case 'com_sale':
      return {
        title: 'Going under contract',
        intro:
          'We save these dates, store the purchase agreement, move the phase, and email everyone on the deal.',
        binding: 'Purchase agreement signed',
        depositDue: 'Earnest money due',
        depositAmount: 'Earnest money (USD)',
        diligence: 'Due diligence ends',
        start: null,
        closing: 'Closing day',
        contractUrl: 'Purchase agreement (PDF link or DocuSign)',
        submit: 'Move to Under contract and notify everyone',
        otherSideQuestion: "Who's selling the property?",
        agentLabel: 'Listing broker',
        partyLabel: 'Seller',
        doneToast: 'Under contract - every party was notified.',
        chatLine: 'The purchase agreement is signed. Key dates and the contract are in the deal view.',
      };
    case 'res_lease':
      return {
        title: t.side === 'seller' ? 'Approve a tenant' : 'Application approved',
        intro: 'We save these dates, move the deal to approved, and email everyone on it.',
        binding: 'Application approved',
        depositDue: 'Security deposit due',
        depositAmount: 'Security deposit (USD)',
        diligence: null,
        start: 'Move-in date',
        closing: 'Lease signing',
        contractUrl: 'Lease or application (link)',
        submit: 'Mark approved and notify everyone',
        otherSideQuestion: "Who's the landlord?",
        agentLabel: "Landlord's agent",
        partyLabel: 'Landlord',
        doneToast: 'Approved - every party was notified.',
        chatLine: 'Approved! The lease is next. Key dates are in the deal view.',
      };
    case 'com_lease':
      return {
        title: 'LOI signed',
        intro: 'We save these dates, move the deal to lease drafting, and email everyone on it.',
        binding: 'LOI signed',
        depositDue: 'Security deposit due',
        depositAmount: 'Security deposit (USD)',
        diligence: null,
        start: 'Commencement date',
        closing: 'Lease signing (target)',
        contractUrl: 'LOI or lease draft (link)',
        submit: 'Move to Lease drafting and notify everyone',
        otherSideQuestion: "Who's the landlord?",
        agentLabel: "Landlord's broker",
        partyLabel: 'Landlord',
        doneToast: 'LOI signed - every party was notified.',
        chatLine: 'The LOI is signed and the lease is being drafted. Key dates are in the deal view.',
      };
    default:
      return {
        title: 'Going under contract',
        intro:
          "We'll save these dates, store the contract, move the phase, and email every party on the deal automatically.",
        binding: 'Binding agreement',
        depositDue: 'Earnest money due',
        depositAmount: 'Earnest amount (USD)',
        diligence: 'Due diligence ends',
        start: null,
        closing: 'Closing day',
        contractUrl: 'Contract URL (PDF link or DocuSign)',
        submit: 'Move to Under Contract & notify everyone',
        otherSideQuestion: "Who's selling this house?",
        agentLabel: 'Listing agent',
        partyLabel: 'Seller',
        doneToast: 'Under contract - every party was notified.',
        chatLine: 'Congrats - we are UNDER CONTRACT! Key dates and contract are in the deal view.',
      };
  }
}

// -- Document folders ---------------------------------------------------------

const DOCUMENT_FOLDERS: Record<FlavorKey, string[]> = {
  res_sale: ['Contracts', 'Disclosures', 'Inspection', 'Appraisal', 'Lender', 'Title', 'Closing', 'General'],
  com_sale: ['Contracts', 'Due diligence', 'Financials', 'Inspection', 'Appraisal', 'Lender', 'Title', 'Closing', 'General'],
  res_lease: ['Lease', 'Application', 'Inspection', 'Insurance', 'General'],
  com_lease: ['Lease', 'LOI', 'Financials', 'Plans', 'Insurance', 'General'],
};

/** Every folder any deal can file into (plus a seller's "Listing" uploads). */
export const DOCUMENT_FOLDERS_ALL: string[] = Array.from(
  new Set([...Object.values(DOCUMENT_FOLDERS).flat(), 'Listing'])
);

/** The folders offered when filing a document on this kind of deal. */
export function documentFoldersFor(f: DealFlavor): string[] {
  return DOCUMENT_FOLDERS[dealType(f).key];
}

// -- Listing + offer statuses ---------------------------------------------------

export const LISTING_STATUSES = [
  { id: 'coming_soon', label: 'Coming soon' },
  { id: 'active', label: 'Active' },
  { id: 'under_contract', label: 'Under contract' },
  { id: 'pending', label: 'Pending' },
  { id: 'sold', label: 'Sold' },
  { id: 'withdrawn', label: 'Withdrawn' },
] as const;

export const LEASE_LISTING_STATUSES = [
  { id: 'coming_soon', label: 'Coming soon' },
  { id: 'active', label: 'Available' },
  { id: 'under_contract', label: 'Lease pending' },
  { id: 'leased', label: 'Leased' },
  { id: 'withdrawn', label: 'Withdrawn' },
] as const;

export function listingStatusesFor(f: DealFlavor) {
  return dealType(f).lease ? LEASE_LISTING_STATUSES : LISTING_STATUSES;
}

/**
 * Our status id for whatever is stored — including MLS spellings like
 * "Active Under Contract" or "Closed" that arrive from a feed.
 */
export function normalizeListingStatus(
  s: string | null | undefined,
  f?: DealFlavor
): string | null {
  if (!s) return null;
  const k = String(s).trim().toLowerCase().replace(/[\s-]+/g, '_');
  switch (k) {
    case 'active_under_contract':
      return 'under_contract';
    case 'closed':
      return f !== undefined && dealType(f).lease ? 'leased' : 'sold';
    case 'hold':
    case 'canceled':
    case 'cancelled':
    case 'expired':
      return 'withdrawn';
    default:
      return k;
  }
}

export function listingStatusLabel(s: string | null | undefined, f?: DealFlavor): string {
  const id = normalizeListingStatus(s, f);
  const own = f !== undefined ? listingStatusesFor(f).find((x) => x.id === id) : undefined;
  if (own) return own.label;
  if (id === 'leased') return 'Leased';
  return LISTING_STATUSES.find((x) => x.id === id)?.label || 'Active';
}

export const OFFER_STATUSES = [
  { id: 'received', label: 'Received' },
  { id: 'countered', label: 'Countered' },
  { id: 'accepted', label: 'Accepted' },
  { id: 'rejected', label: 'Rejected' },
  { id: 'withdrawn', label: 'Withdrawn' },
] as const;

export function offerStatusLabel(s: string | null | undefined): string {
  return OFFER_STATUSES.find((x) => x.id === s)?.label || 'Received';
}

/**
 * Which property fields make sense for this kind of deal (and commercial
 * property type): beds and baths on a home, rent on a lease, NOI and cap
 * rate on an investment sale, clear height on a warehouse... One plan for
 * the web form and the phone form.
 */
export function houseFieldPlan(f: DealFlavor, propertyType: string | null | undefined) {
  const t = dealType(f);
  const pt = propertyType || '';
  const c = t.commercial;
  return {
    beds: !c,
    listPrice: !t.lease,
    rent: t.lease,
    leaseType: t.lease && c,
    opex: t.lease && c,
    units: c && ['multifamily', 'mixed_use', 'hospitality', 'self_storage'].includes(pt),
    buildingClass: c && ['office', 'medical', 'retail', 'mixed_use'].includes(pt),
    zoning: c && (!pt || ['land', 'industrial', 'flex', 'mixed_use', 'retail', 'special_purpose', 'other'].includes(pt)),
    industrial: c && ['industrial', 'flex'].includes(pt),
    parking: c && ['office', 'retail', 'medical', 'mixed_use', 'hospitality', 'flex'].includes(pt),
    income: c && !t.lease && pt !== 'land',
    yearLot: c,
    sqftLabel: c ? (t.lease ? 'Space (SF)' : 'Building size (SF)') : 'Sq ft',
  };
}

/**
 * The client's "Homes" tab, named for their deals: Homes, Properties,
 * Rentals or Spaces. Mixed kinds of deals read "Properties"; no deal yet
 * keeps "Homes".
 */
export function propertiesNavLabel(deals: DealFlavor[] | null | undefined): string {
  const labels = Array.from(new Set((deals || []).map((d) => dealTerms(d).Properties)));
  if (labels.length === 0) return 'Homes';
  return labels.length === 1 ? labels[0] : 'Properties';
}

/** Where a deal can start when it arrives mid-stream (attorney intake). */
export function startingStagesFor(f: DealFlavor): { value: 'searching' | 'under_contract' | 'closing'; label: string }[] {
  const t = dealType(f);
  const later =
    t.key === 'res_lease'
      ? ['Already approved', 'Already at lease signing']
      : t.key === 'com_lease'
        ? ['LOI already signed', 'Already at lease signing']
        : ['Already under contract', 'Already closing'];
  return [
    { value: 'searching', label: `${phaseLabelFor('searching', f)} (default)` },
    { value: 'under_contract', label: later[0] },
    { value: 'closing', label: later[1] },
  ];
}


// -- Mobile only: short labels for the 7-across phase stepper ------------------

const PHASE_LABELS_SHORT: Record<FlavorKey, Sided> = {
  res_sale: {
    buyer: {
      searching: 'Search',
      awaiting_offer: 'Offer prep',
      offer_made: 'Offer in',
      counter_offer: 'Negotiating',
      under_contract: 'Contract',
      closing: 'Closing',
      closed: 'Closed',
    },
    seller: {
      searching: 'Prep',
      awaiting_offer: 'Active',
      offer_made: 'Offer in',
      counter_offer: 'Negotiating',
      under_contract: 'Contract',
      closing: 'Closing',
      closed: 'Sold',
    },
  },
  com_sale: {
    buyer: {
      searching: 'Search',
      awaiting_offer: 'LOI prep',
      offer_made: 'LOI in',
      counter_offer: 'Negotiating',
      under_contract: 'Contract',
      closing: 'Closing',
      closed: 'Closed',
    },
    seller: {
      searching: 'Prep',
      awaiting_offer: 'Active',
      offer_made: 'LOI in',
      counter_offer: 'Negotiating',
      under_contract: 'Contract',
      closing: 'Closing',
      closed: 'Sold',
    },
  },
  res_lease: {
    buyer: {
      searching: 'Search',
      awaiting_offer: 'Applying',
      offer_made: 'Applied',
      counter_offer: 'Negotiating',
      under_contract: 'Approved',
      closing: 'Signing',
      closed: 'Leased',
    },
    seller: {
      searching: 'Prep',
      awaiting_offer: 'Listed',
      offer_made: 'Applicant',
      counter_offer: 'Negotiating',
      under_contract: 'Approved',
      closing: 'Signing',
      closed: 'Leased',
    },
  },
  com_lease: {
    buyer: {
      searching: 'Search',
      awaiting_offer: 'Proposal',
      offer_made: 'Sent',
      counter_offer: 'Negotiating',
      under_contract: 'Drafting',
      closing: 'Signing',
      closed: 'Leased',
    },
    seller: {
      searching: 'Prep',
      awaiting_offer: 'Active',
      offer_made: 'Proposal',
      counter_offer: 'Negotiating',
      under_contract: 'Drafting',
      closing: 'Signing',
      closed: 'Leased',
    },
  },
};

/** Compact label variant for steppers. */
export function phaseLabelShortFor(phase: string | null | undefined, f: DealFlavor): string {
  const p = phase || 'searching';
  return sided(PHASE_LABELS_SHORT, f)[p] || p.replace(/_/g, ' ');
}
