import type { ResoProperty, FmlsHousePayload } from './types';
import { normalizeListingStatus } from '../dealKind';

/** Compose a display address from RESO parts, falling back to UnparsedAddress. */
export function resoAddress(p: ResoProperty): string {
  if (p.UnparsedAddress?.trim()) return p.UnparsedAddress.trim();
  const street = [p.StreetNumber, p.StreetName, p.StreetSuffix]
    .filter(Boolean)
    .join(' ');
  const unit = p.UnitNumber ? ` #${p.UnitNumber}` : '';
  const cityState = [p.City, p.StateOrProvince].filter(Boolean).join(', ');
  return [street + unit, cityState, p.PostalCode].filter(Boolean).join(', ');
}

function bathrooms(p: ResoProperty): number | null {
  // Prefer full + half*0.5 (matches how agents say "2.5 baths");
  // fall back to the integer total.
  if (p.BathroomsFull != null) {
    return p.BathroomsFull + (p.BathroomsHalf ?? 0) * 0.5;
  }
  return p.BathroomsTotalInteger ?? null;
}

function firstPhoto(p: ResoProperty): string | null {
  const media = (p.Media ?? [])
    .filter((m) => m.MediaURL)
    .sort((a, b) => (a.Order ?? 99) - (b.Order ?? 99));
  return media[0]?.MediaURL ?? null;
}

// Year built / lot / taxes / HOA now have their own columns (0069); notes
// carry only the listing's public remarks — the human description.

/** Our property type id from the RESO type + subtype, when it's recognizable. */
export function resoPropertyType(p: ResoProperty): { id: string | null; commercial: boolean } {
  const type = (p.PropertyType || '').toLowerCase();
  const sub = (p.PropertySubType || '').toLowerCase();
  const commercial = /commercial|business|industrial/.test(type);
  const has = (...words: string[]) => words.some((w) => sub.includes(w));
  if (commercial) {
    if (has('office')) return { id: has('medical') ? 'medical' : 'office', commercial };
    if (has('medical')) return { id: 'medical', commercial };
    if (has('retail', 'restaurant', 'shopping')) return { id: 'retail', commercial };
    if (has('flex')) return { id: 'flex', commercial };
    if (has('industrial', 'warehouse', 'manufactur', 'distribution')) return { id: 'industrial', commercial };
    if (has('multi', 'apartment')) return { id: 'multifamily', commercial };
    if (has('mixed')) return { id: 'mixed_use', commercial };
    if (has('hotel', 'motel', 'hospitality')) return { id: 'hospitality', commercial };
    if (has('storage')) return { id: 'self_storage', commercial };
    if (has('land', 'lot', 'acreage')) return { id: 'land', commercial };
    if (has('church', 'school', 'special')) return { id: 'special_purpose', commercial };
    return { id: sub ? 'other' : null, commercial };
  }
  if (type.includes('land') || type.includes('farm')) return { id: 'land', commercial: false };
  if (has('condo')) return { id: 'condo', commercial: false };
  if (has('town')) return { id: 'townhouse', commercial: false };
  if (has('duplex', 'triplex', 'quadruplex', 'multi')) return { id: 'multi_family', commercial: false };
  if (has('manufactured', 'mobile')) return { id: 'manufactured', commercial: false };
  if (has('single family', 'detached')) return { id: 'single_family', commercial: false };
  if (type.includes('income')) return { id: 'multi_family', commercial: false };
  return { id: null, commercial: false };
}

/**
 * RESO Property → the exact payload the house form / addHouseAction accepts.
 * Pure function: same input, same output, no I/O — so it's trivially testable
 * without touching FMLS.
 */
export function mapResoToHouse(p: ResoProperty): FmlsHousePayload {
  const listedAt = (p.OnMarketDate || p.ListingContractDate || '').slice(0, 10);
  // FMLS dialect, confirmed against their live test feed: price often arrives
  // in FMLS_CurrentPrice with ListPrice blank, and square footage in
  // BuildingAreaTotal (0 = unknown) with LivingArea blank.
  const price = p.ListPrice ?? p.FMLS_CurrentPrice ?? null;
  const sqft = p.LivingArea ?? (p.BuildingAreaTotal || null);
  const ptype = resoPropertyType(p);
  // A lease listing's "price" is its rent. Residential rent is monthly; a
  // commercial rate's basis is only taken when FMLS states the frequency —
  // otherwise the agent confirms it in the form (it defaults to $/SF/yr).
  const isLease = /lease|rental/i.test(p.PropertyType || '');
  const freq = (p.LeaseAmountFrequency || '').toLowerCase();
  const rent = isLease ? p.LeaseAmount ?? price : null;
  const rentBasis: FmlsHousePayload['lease_rate_basis'] = !isLease
    ? null
    : freq.startsWith('month')
      ? 'month'
      : freq.startsWith('annual') || freq.startsWith('year')
        ? 'year'
        : ptype.commercial
          ? null
          : 'month';
  return {
    mls_number: p.ListingId ?? '',
    address: resoAddress(p),
    list_price: isLease ? null : price,
    bedrooms: p.BedroomsTotal ?? null,
    bathrooms: bathrooms(p),
    square_feet: sqft,
    photo_url: firstPhoto(p),
    listing_url: null,
    listing_status: normalizeListingStatus(p.StandardStatus, {
      kind: 'seller',
      transaction_type: isLease ? 'lease' : 'sale',
    }),
    listed_at: listedAt || null,
    seller_realtor_name: p.ListAgentFullName ?? null,
    seller_realtor_email: p.ListAgentEmail ?? null,
    seller_realtor_firm: p.ListOfficeName ?? null,
    year_built: p.YearBuilt ?? null,
    lot_acres: p.LotSizeAcres ?? null,
    annual_taxes: p.TaxAnnualAmount ?? null,
    hoa_fee: p.AssociationFee ?? null,
    hoa_frequency: p.AssociationFeeFrequency ?? null,
    notes: p.PublicRemarks?.trim() || null,
    property_type: ptype.id,
    lease_rate: rent,
    lease_rate_basis: rentBasis,
    is_lease: isLease,
    is_commercial: ptype.commercial,
  };
}
