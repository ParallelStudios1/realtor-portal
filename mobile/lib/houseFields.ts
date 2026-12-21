import { isRentBasis } from './dealKind';

/**
 * Commercial facts and asking rent on a property (houses row), migration 0076.
 * Mobile mirror of admin/lib/houseFields.ts - keep the two identical, so the
 * phone rejects a bad value with the same plain message as the web.
 */
export type CommercialHouseFields = {
  property_type?: string | null;
  units?: number | null;
  building_class?: string | null;
  zoning?: string | null;
  noi?: number | null;
  cap_rate?: number | null;
  occupancy_pct?: number | null;
  lease_rate?: number | null;
  lease_rate_basis?: string | null;
  lease_type?: string | null;
  opex_psf?: number | null;
  parking_spaces?: number | null;
  clear_height_ft?: number | null;
  loading_docks?: number | null;
};

type NumRule = { label: string; int?: boolean; min?: number; max?: number };

const NUMBERS: Record<string, NumRule> = {
  units: { label: 'Units', int: true, min: 0 },
  noi: { label: 'NOI' },
  cap_rate: { label: 'Cap rate', min: 0, max: 100 },
  occupancy_pct: { label: 'Occupancy', min: 0, max: 100 },
  lease_rate: { label: 'Asking rent', min: 0 },
  opex_psf: { label: 'Operating expenses', min: 0 },
  parking_spaces: { label: 'Parking spaces', int: true, min: 0 },
  clear_height_ft: { label: 'Clear height', min: 0 },
  loading_docks: { label: 'Loading docks', int: true, min: 0 },
};

const TEXTS = ['property_type', 'building_class', 'zoning', 'lease_type'] as const;

/** Only the keys the caller sent, cleaned; or the first problem found. */
export function cleanCommercialHouseFields(
  input: Record<string, any>
): { fields: Record<string, any> } | { error: string } {
  const fields: Record<string, any> = {};
  for (const key of TEXTS) {
    if (input[key] === undefined) continue;
    const v = input[key] === null ? '' : String(input[key]).trim();
    fields[key] = v ? v.slice(0, 80) : null;
  }
  for (const [key, rule] of Object.entries(NUMBERS)) {
    if (input[key] === undefined) continue;
    const raw = input[key];
    if (raw === null || raw === '') {
      fields[key] = null;
      continue;
    }
    const n = Number(raw);
    if (!Number.isFinite(n)) return { error: `${rule.label} must be a number.` };
    if (rule.int && !Number.isInteger(n)) return { error: `${rule.label} must be a whole number.` };
    if (rule.min !== undefined && n < rule.min) return { error: `${rule.label} can't be negative.` };
    if (rule.max !== undefined && n > rule.max) return { error: `${rule.label} must be ${rule.max} or less.` };
    fields[key] = n;
  }
  if (input.lease_rate_basis !== undefined) {
    const b = input.lease_rate_basis;
    if (b === null || b === '') fields.lease_rate_basis = null;
    else if (isRentBasis(b)) fields.lease_rate_basis = b;
    else return { error: 'Pick how the rent is quoted.' };
  }
  return { fields };
}
