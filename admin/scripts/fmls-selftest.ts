/**
 * Verifies the REAL FMLS mapper (not a mirror) against the fixture listing.
 *
 * Run: npx esbuild scripts/fmls-selftest.ts --bundle --format=esm \
 *        --outfile=/tmp/fmls-selftest.mjs && node /tmp/fmls-selftest.mjs
 */
import { mapResoToHouse, resoAddress } from '../lib/fmls/map';
import { FIXTURE_LISTING } from '../lib/fmls/fixture';

let failures = 0;
function check(label: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) {
    failures++;
    console.error(`FAIL  ${label}\n      expected ${JSON.stringify(expected)}\n      got      ${JSON.stringify(actual)}`);
  } else console.log(`ok    ${label}`);
}

const h = mapResoToHouse(FIXTURE_LISTING);

check('mls number', h.mls_number, '7412345');
check('address composed from parts', h.address, '2847 Riverbrook Trail, Marietta, GA, 30062');
check('list price', h.list_price, 485000);
check('bedrooms', h.bedrooms, 4);
check('bathrooms full+half', h.bathrooms, 2.5);
check('square feet', h.square_feet, 2640);
check('status normalized to our id', h.listing_status, 'active');
check('sale listing is not a lease', [h.is_lease, h.lease_rate, h.lease_rate_basis], [false, null, null]);
check('listed date', h.listed_at, '2026-08-14');
check('listing agent', h.seller_realtor_name, 'Dana Whitfield');
check('listing office', h.seller_realtor_firm, 'Example Realty Partners');
check('first photo', h.photo_url, 'https://realtorportal.parallelstudios.co/logo.png');
check('year built column', h.year_built, 2004);
check('lot acres column', h.lot_acres, 0.31);
check('annual taxes column', h.annual_taxes, 4612);
check('hoa fee + frequency', [h.hoa_fee, h.hoa_frequency], [650, 'Annually']);
check('notes are the public remarks', h.notes?.includes('Riverbrook community'), true);

// UnparsedAddress wins when present
check(
  'unparsed address preferred',
  resoAddress({ UnparsedAddress: '1 Peachtree St NE, Atlanta, GA 30303', City: 'X' }),
  '1 Peachtree St NE, Atlanta, GA 30303'
);
// Missing bath parts fall back to the integer total
check(
  'bath fallback to integer total',
  mapResoToHouse({ BathroomsTotalInteger: 3 }).bathrooms,
  3
);
// Sparse listing never crashes and yields nulls
const sparse = mapResoToHouse({ ListingId: '7000001' });
check('sparse listing safe', [sparse.address, sparse.list_price, sparse.notes], ['', null, null]);

// FMLS dialect (verified against their live test feed):
// price in FMLS_CurrentPrice when ListPrice blank, sqft in BuildingAreaTotal.
const fmlsish = mapResoToHouse({
  ListingId: '5893300',
  FMLS_CurrentPrice: 1000000,
  BuildingAreaTotal: 1224,
});
check('FMLS_CurrentPrice fallback', fmlsish.list_price, 1000000);
check('BuildingAreaTotal fallback', fmlsish.square_feet, 1224);
check('BuildingAreaTotal 0 means unknown', mapResoToHouse({ BuildingAreaTotal: 0 }).square_feet, null);
check('ListPrice wins when present', mapResoToHouse({ ListPrice: 5, FMLS_CurrentPrice: 9 }).list_price, 5);

// Commercial and lease listings (migration 0076).
const resLease = mapResoToHouse({ ListingId: '7000002', PropertyType: 'Residential Lease', PropertySubType: 'Townhouse', ListPrice: 2400, StandardStatus: 'Closed' });
check('residential lease: price is monthly rent', [resLease.list_price, resLease.lease_rate, resLease.lease_rate_basis], [null, 2400, 'month']);
check('residential lease: type + closed means leased', [resLease.property_type, resLease.listing_status, resLease.is_lease], ['townhouse', 'leased', true]);
const comLease = mapResoToHouse({ ListingId: '7000003', PropertyType: 'Commercial Lease', PropertySubType: 'Office', ListPrice: 28.5, BuildingAreaTotal: 4500 });
check('commercial lease: rate kept, basis left to the agent', [comLease.lease_rate, comLease.lease_rate_basis, comLease.list_price], [28.5, null, null]);
check('commercial lease: office, commercial', [comLease.property_type, comLease.is_commercial, comLease.square_feet], ['office', true, 4500]);
const comLeaseMonthly = mapResoToHouse({ PropertyType: 'Commercial Lease', PropertySubType: 'Retail', LeaseAmount: 6000, LeaseAmountFrequency: 'Monthly' });
check('commercial lease with stated frequency', [comLeaseMonthly.lease_rate, comLeaseMonthly.lease_rate_basis, comLeaseMonthly.property_type], [6000, 'month', 'retail']);
const comSale = mapResoToHouse({ PropertyType: 'Commercial Sale', PropertySubType: 'Warehouse', ListPrice: 3200000, StandardStatus: 'Active Under Contract' });
check('commercial sale: warehouse is industrial', [comSale.property_type, comSale.list_price, comSale.listing_status], ['industrial', 3200000, 'under_contract']);
check('sale closed means sold', mapResoToHouse({ StandardStatus: 'Closed' }).listing_status, 'sold');

console.log(failures === 0 ? '\nFMLS mapper verified.' : `\n${failures} check(s) FAILED.`);
process.exit(failures === 0 ? 0 : 1);
