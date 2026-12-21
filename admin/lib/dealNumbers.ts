import { LEASE_TYPES, isRentBasis } from './dealKind';

/**
 * Validates the editable numbers on a deal (client_searches): prices,
 * commission, contract link, and — on leases — rent and lease terms.
 * Returns only the keys the caller sent, cleaned, or the first problem.
 */

type Rule = { label: string; int?: boolean; min?: number; max?: number };

const NUMBERS: Record<string, Rule> = {
  agreed_price: { label: 'Agreed price', min: 0 },
  closing_amount: { label: 'Closing amount', min: 0 },
  earnest_money: { label: 'Earnest money', min: 0 },
  commission_pct: { label: 'Commission', min: 0, max: 100 },
  commission_amount: { label: 'Commission', min: 0 },
  lease_rate: { label: 'Rent', min: 0 },
  lease_term_months: { label: 'Lease term', int: true, min: 1, max: 1200 },
  leased_sf: { label: 'Square feet', int: true, min: 0 },
  security_deposit: { label: 'Security deposit', min: 0 },
  ti_allowance_psf: { label: 'TI allowance', min: 0 },
  free_rent_months: { label: 'Free rent', min: 0, max: 120 },
  rent_escalation_pct: { label: 'Annual increase', min: 0, max: 100 },
};

const DATES: Record<string, string> = {
  closing_date: 'Date',
  lease_start: 'Start date',
  lease_end: 'End date',
};

export function cleanDealNumbers(
  input: Record<string, any>
): { update: Record<string, any> } | { error: string } {
  const update: Record<string, any> = {};
  for (const [key, rule] of Object.entries(NUMBERS)) {
    if (input[key] === undefined) continue;
    const raw = input[key];
    if (raw === null || raw === '') {
      update[key] = null;
      continue;
    }
    const n = Number(raw);
    if (!Number.isFinite(n)) return { error: `${rule.label} must be a number.` };
    if (rule.int && !Number.isInteger(n)) return { error: `${rule.label} must be a whole number.` };
    if (rule.min !== undefined && n < rule.min)
      return { error: rule.min === 0 ? `${rule.label} can't be negative.` : `${rule.label} must be at least ${rule.min}.` };
    if (rule.max !== undefined && n > rule.max) return { error: `${rule.label} must be ${rule.max} or less.` };
    update[key] = n;
  }
  for (const [key, label] of Object.entries(DATES)) {
    if (input[key] === undefined) continue;
    const raw = input[key];
    if (raw === null || raw === '') {
      update[key] = null;
      continue;
    }
    const v = String(raw).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v + 'T00:00:00Z')))
      return { error: `${label} must be a valid date.` };
    update[key] = v;
  }
  if (update.lease_start && update.lease_end && update.lease_end < update.lease_start)
    return { error: 'The lease end date is before the start date.' };
  if (input.lease_rate_basis !== undefined) {
    const b = input.lease_rate_basis;
    if (b === null || b === '') update.lease_rate_basis = null;
    else if (isRentBasis(b)) update.lease_rate_basis = b;
    else return { error: 'Pick how the rent is quoted.' };
  }
  if (input.lease_type !== undefined) {
    const t = input.lease_type;
    if (t === null || t === '') update.lease_type = null;
    else if (LEASE_TYPES.some((x) => x.id === t)) update.lease_type = t;
    else return { error: 'Pick a lease type from the list.' };
  }
  if (input.contract_url !== undefined) {
    const u = input.contract_url === null ? '' : String(input.contract_url).trim();
    update.contract_url = u || null;
  }
  if (input.notes !== undefined) {
    const t = input.notes === null ? '' : String(input.notes).trim();
    update.notes = t || null;
  }
  return { update };
}
