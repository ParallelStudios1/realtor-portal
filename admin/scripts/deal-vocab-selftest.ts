/**
 * Verifies the deal vocabulary (lib/dealKind) and the phase rules
 * (lib/phaseRules) for every kind of deal: residential and commercial, sale
 * and lease, both sides.
 *
 * Run: npx esbuild scripts/deal-vocab-selftest.ts --bundle --format=esm \
 *        --platform=node --outfile=/tmp/deal-vocab-selftest.mjs && node /tmp/deal-vocab-selftest.mjs
 */
import {
  DEAL_PHASES,
  celebrationFor,
  commercialDetailRows,
  contractStepFor,
  datePresetsFor,
  dealNumberRows,
  dealTerms,
  dealType,
  dealValueLabel,
  documentFoldersFor,
  formatRent,
  formatTerm,
  houseFieldPlan,
  leaseEndFrom,
  listingStatusLabel,
  monthlyRent,
  nextStepHintFor,
  normalizeDealType,
  normalizeListingStatus,
  phaseHeadlineFor,
  phaseLabelFor,
  phaseMessageFor,
  propertiesNavLabel,
  propertyFacts,
  roleLabelFor,
  startingStagesFor,
  totalLeaseValue,
} from '../lib/dealKind';
import { phaseChangeError, phaseChangeUpdates } from '../lib/phaseRules';
import { cleanDealNumbers } from '../lib/dealNumbers';
import { cleanCommercialHouseFields } from '../lib/houseFields';
import { changedNumberLabels } from '../lib/dealUpdates';

let failures = 0;
function check(label: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) {
    failures++;
    console.error(`FAIL  ${label}\n      expected ${JSON.stringify(expected)}\n      got      ${JSON.stringify(actual)}`);
  } else console.log(`ok    ${label}`);
}

const flavors = [
  { kind: 'buyer', transaction_type: 'sale', property_class: 'residential' },
  { kind: 'seller', transaction_type: 'sale', property_class: 'residential' },
  { kind: 'buyer', transaction_type: 'sale', property_class: 'commercial' },
  { kind: 'seller', transaction_type: 'sale', property_class: 'commercial' },
  { kind: 'buyer', transaction_type: 'lease', property_class: 'residential' },
  { kind: 'seller', transaction_type: 'lease', property_class: 'residential' },
  { kind: 'buyer', transaction_type: 'lease', property_class: 'commercial' },
  { kind: 'seller', transaction_type: 'lease', property_class: 'commercial' },
];

// Every flavor has wording for every phase — no raw enum names leak out.
for (const f of flavors) {
  const name = `${f.property_class} ${f.transaction_type} ${f.kind}`;
  const labels = DEAL_PHASES.map((p) => phaseLabelFor(p, f));
  check(`${name}: 7 distinct-enough labels, none raw`, labels.every((l) => !l.includes('_') && l.length > 2), true);
  check(`${name}: every phase has a message`, DEAL_PHASES.every((p) => phaseMessageFor(p, f).length > 10), true);
  check(`${name}: hints until closed`, DEAL_PHASES.filter((p) => p !== 'closed').every((p) => nextStepHintFor(p, f).startsWith('Next:')), true);
  check(`${name}: celebrations for milestones`, ['awaiting_offer', 'offer_made', 'counter_offer', 'under_contract', 'closing', 'closed'].every((p) => (celebrationFor(p, f) || '').length > 10), true);
  check(`${name}: no emoji in any copy`, /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(JSON.stringify([labels, DEAL_PHASES.map((p) => [phaseMessageFor(p, f), nextStepHintFor(p, f), celebrationFor(p, f)])])), false);
  check(`${name}: date presets end with Custom`, datePresetsFor(f).slice(-1)[0], 'Custom');
  check(`${name}: document folders end with General`, documentFoldersFor(f).slice(-1)[0], 'General');
  check(`${name}: contract step labels`, Boolean(contractStepFor(f).binding && contractStepFor(f).closing && contractStepFor(f).submit), true);
}

// Residential sales read exactly as they always have.
const resBuyer = { kind: 'buyer' };
check('legacy kind string = residential buyer', phaseLabelFor('searching', 'buyer'), 'Home search');
check('legacy seller labels unchanged', DEAL_PHASES.map((p) => phaseLabelFor(p, 'seller')), ['Listing prep', 'Active · Listed', 'Offer received', 'Negotiating', 'Under contract', 'Closing', 'Sold']);
check('legacy buyer labels unchanged', DEAL_PHASES.map((p) => phaseLabelFor(p, resBuyer)), ['Home search', 'Preparing offer', 'Offer submitted', 'Negotiating', 'Under contract', 'Closing', 'Closed']);
check('legacy celebrations unchanged', celebrationFor('closed', 'buyer'), 'Congrats! The house is officially yours. Welcome home.');
check('legacy email headlines unchanged', [phaseHeadlineFor('offer_made', 'seller'), phaseHeadlineFor('closed', 'seller'), phaseHeadlineFor('closing', 'buyer'), phaseHeadlineFor('searching', 'buyer')], ['Offer received', 'Sold', 'Entering closing', 'Now: Home search']);
check('legacy contract step unchanged', contractStepFor('buyer').chatLine, 'Congrats - we are UNDER CONTRACT! Key dates and contract are in the deal view.');
check('firm overrides apply to residential sales', phaseLabelFor('searching', 'buyer', { searching: 'House hunting' }), 'House hunting');
check('firm overrides skip leases', phaseLabelFor('searching', { kind: 'buyer', transaction_type: 'lease', property_class: 'commercial' }, { searching: 'House hunting' }), 'Space search');

// New wording.
const comLeaseTenant = flavors[6];
const comLeaseLandlord = flavors[7];
const resLeaseTenant = flavors[4];
const comSaleBuyer = flavors[2];
check('commercial lease tenant phases', DEAL_PHASES.map((p) => phaseLabelFor(p, comLeaseTenant)), ['Space search', 'Preparing proposal', 'Proposal submitted', 'Negotiating', 'Lease drafting', 'Lease signing', 'Leased']);
check('residential lease landlord phases', DEAL_PHASES.map((p) => phaseLabelFor(p, flavors[5])), ['Listing prep', 'Listed for rent', 'Application received', 'Negotiating', 'Tenant approved', 'Lease signing', 'Leased']);
check('commercial sale buyer offer is an LOI', [phaseLabelFor('offer_made', comSaleBuyer), dealTerms(comSaleBuyer).offer], ['LOI submitted', 'LOI']);
check('lease headline is the event', [phaseHeadlineFor('closed', comLeaseTenant), phaseHeadlineFor('under_contract', resLeaseTenant)], ['Leased', 'Approved']);
check('terms: tenant/landlord', [dealTerms(comLeaseTenant).clientRole, dealTerms(comLeaseTenant).otherRole, dealTerms(comLeaseLandlord).clientRole], ['Tenant', 'Landlord', 'Landlord']);
check('terms: nouns', [dealTerms(resBuyer).property, dealTerms(comSaleBuyer).property, dealTerms(resLeaseTenant).property, dealTerms(comLeaseTenant).property], ['home', 'property', 'rental', 'space']);
check('type labels', flavors.map((f) => dealTerms(f).typeLabel), ['Purchase', 'Listing', 'Commercial purchase', 'Commercial listing', 'Rental', 'Rental listing', 'Commercial lease', 'Lease listing']);
check('roles read tenant/landlord on a lease', [roleLabelFor('buyer', comLeaseTenant), roleLabelFor('seller', comLeaseTenant), roleLabelFor('buyer', resBuyer), roleLabelFor('property_manager'), roleLabelFor('co_realtor')], ['Tenant', 'Landlord', 'Buyer', 'Property manager', 'Co-realtor']);
check('dealType defaults', dealType(null), { side: 'buyer', lease: false, commercial: false, key: 'res_sale', standard: true });

// Normalizing input.
check('normalize: junk becomes residential buyer sale', normalizeDealType({ kind: 'both', transaction_type: 'rent', property_class: 'x', property_type: 'office' }), { kind: 'buyer', transaction_type: 'sale', property_class: 'residential', property_type: null });
check('normalize: commercial lease office', normalizeDealType({ kind: 'seller', transaction_type: 'lease', property_class: 'commercial', property_type: 'office' }), { kind: 'seller', transaction_type: 'lease', property_class: 'commercial', property_type: 'office' });
check('normalize: residential type kept on residential', normalizeDealType({ property_class: 'residential', property_type: 'condo' }).property_type, 'condo');
check('normalize: commercial type dropped on residential', normalizeDealType({ property_class: 'residential', property_type: 'office' }).property_type, null);

// Rent math.
check('rent formats', [formatRent(2400, 'month'), formatRent(28.5, 'sf_year'), formatRent(28, 'sf_year'), formatRent(36000, 'year'), formatRent(null, 'month')], ['$2,400/mo', '$28.50/SF/yr', '$28/SF/yr', '$36,000/yr', null]);
check('monthly rent from $/SF/yr', monthlyRent(30, 'sf_year', 4000), 10000);
check('monthly rent needs SF for per-SF rates', monthlyRent(30, 'sf_year', null), null);
check('12-month flat lease', totalLeaseValue({ rate: 2000, basis: 'month', termMonths: 12 }), 24000);
check('5-year NNN with 3% bumps', totalLeaseValue({ rate: 30, basis: 'sf_year', sf: 4000, termMonths: 60, escalationPct: 3 }), Math.round(120000 * (1 + 1.03 + 1.03 ** 2 + 1.03 ** 3 + 1.03 ** 4)));
check('free rent abates months at the starting rate', totalLeaseValue({ rate: 2000, basis: 'month', termMonths: 12, freeRentMonths: 2 }), 20000);
check('no term, no total', totalLeaseValue({ rate: 2000, basis: 'month', termMonths: null }), null);
check('term formats', [formatTerm(60), formatTerm(12), formatTerm(18), formatTerm(1), formatTerm(null)], ['5 years', '1 year', '18 months', '1 month', null]);
check('lease end from start + term', [leaseEndFrom('2027-01-01', 60), leaseEndFrom('2027-03-15', 12), leaseEndFrom('2027-01-31', 1), leaseEndFrom(null, 12)], ['2031-12-31', '2028-03-14', '2027-02-27', null]);

// Numbers card.
const fmt = (iso: string) => iso;
const leaseRows = dealNumberRows(
  { ...comLeaseTenant, lease_rate: 30, lease_rate_basis: 'sf_year', leased_sf: 4000, lease_term_months: 60, lease_start: '2027-01-01', rent_escalation_pct: 3, commission_pct: 6, lease_type: 'nnn', offer_amount: 28, security_deposit: 20000 },
  fmt
);
check('lease rows in order', leaseRows.map((r) => r.key), ['offer_amount', 'lease_rate', 'monthly', 'lease_type', 'leased_sf', 'lease_term_months', 'lease_start', 'lease_end', 'rent_escalation_pct', 'security_deposit', 'total', 'commission']);
check('lease row values', [leaseRows[1].value, leaseRows[2].value, leaseRows[3].value, leaseRows[7].value], ['$30/SF/yr', '$10,000', 'NNN (triple net)', '2031-12-31']);
const saleRows = dealNumberRows({ ...comSaleBuyer, agreed_price: 2400000, earnest_money: 50000, commission_pct: 3 }, fmt, { sqft: 12000 });
check('commercial sale shows price per SF', saleRows.map((r) => [r.key, r.value]), [['agreed_price', '$2,400,000'], ['price_psf', '$200.00'], ['earnest_money', '$50,000'], ['commission', '3%']]);
check('residential sale rows unchanged in spirit', dealNumberRows({ kind: 'buyer', buyer_desired_offer: 400000, offer_amount: 410000, closing_date: '2027-02-01' }, fmt).map((r) => r.label), ["Buyer's target offer", 'Offer', 'Closing date']);
check('deal value label', [dealValueLabel({ agreed_price: 500000 }), dealValueLabel({ ...resLeaseTenant, lease_rate: 2400, lease_rate_basis: 'month' }), dealValueLabel({})], ['$500,000', '$2,400/mo', null]);

// Property facts.
check('commercial facts', propertyFacts({ list_price: 3200000, property_type: 'industrial', square_feet: 48000, clear_height_ft: 32, loading_docks: 6, cap_rate: 6.5 }, comSaleBuyer), ['$3,200,000', 'Industrial', '48,000 SF', '6.5% cap', "32' clear", '6 docks']);
check('lease space facts', propertyFacts({ lease_rate: 28.5, lease_rate_basis: 'sf_year', lease_type: 'nnn', property_type: 'office', square_feet: 4500 }, comLeaseTenant), ['$28.50/SF/yr NNN', 'Office', '4,500 SF']);
check('residential facts unchanged', propertyFacts({ list_price: 485000, bedrooms: 4, bathrooms: 2.5, square_feet: 2640 }, resBuyer), ['$485,000', '4 bd', '2.5 ba', '2,640 sq ft']);
check('facts without price', propertyFacts({ list_price: 485000, bedrooms: 4 }, resBuyer, { price: false }), ['4 bd']);

// Listing statuses.
check('MLS spellings normalize', [normalizeListingStatus('Active Under Contract'), normalizeListingStatus('Closed', comLeaseLandlord), normalizeListingStatus('Closed'), normalizeListingStatus('Hold')], ['under_contract', 'leased', 'sold', 'withdrawn']);
check('lease listing labels', [listingStatusLabel('active', comLeaseLandlord), listingStatusLabel('leased', comLeaseLandlord), listingStatusLabel('Active'), listingStatusLabel('Pending')], ['Available', 'Leased', 'Active', 'Pending']);

// Phase rules: sales keep their exact rules and messages.
const saleDeal = { kind: 'buyer', phase: 'under_contract', closing_amount: null };
check('sale closing needs date + amount', phaseChangeError(saleDeal, 'closing', { closing_date: '2027-02-01' }), 'A closing amount is required to move to Closing.');
check('sale closing ok', phaseChangeError(saleDeal, 'closing', { closing_date: '2027-02-01', closing_amount: 500000 }), null);
check('sale offer needs house', phaseChangeError({ kind: 'buyer', phase: 'searching' }, 'offer_made', { offer_amount: 1 }), 'Pick which house the offer is on to move to Offer made.');
check('same phase never blocked', phaseChangeError(saleDeal, 'under_contract', {}), null);
const leaseDeal = { ...comLeaseTenant, phase: 'under_contract', lease_rate: null, lease_rate_basis: null };
check('lease signing needs a date', phaseChangeError(leaseDeal, 'closing', { lease_rate: 30 }), 'A lease signing date is required to move to Lease signing.');
check('lease signing needs the rent', phaseChangeError(leaseDeal, 'closing', { closing_date: '2027-02-01' }), 'The agreed rent is required to move to Lease signing.');
check('lease signing ok with rent on the deal', phaseChangeError({ ...leaseDeal, lease_rate: 30 }, 'closing', { closing_date: '2027-02-01' }), null);
check('leased needs the rent', phaseChangeError(leaseDeal, 'closed', {}), 'The agreed rent is required to mark the deal Leased.');
check('lease under contract goes through its flow', phaseChangeError(leaseDeal, 'under_contract', {}) , null);
check('lease contract step redirect', phaseChangeError({ ...leaseDeal, phase: 'counter_offer' }, 'under_contract', {}), 'Use "Mark LOI signed" to move into Lease drafting - it captures the space, dates, and the landlord.');
check('lease updates carry rent + default basis', phaseChangeUpdates(leaseDeal, 'closing', { closing_date: '2027-02-01', lease_rate: 30, lease_start: '2027-03-01' }), { phase: 'closing', closing_date: '2027-02-01', lease_rate: 30, lease_start: '2027-03-01', lease_rate_basis: 'sf_year' });
check('lease updates keep an existing basis', phaseChangeUpdates({ ...leaseDeal, lease_rate_basis: 'month' }, 'offer_made', { offer_amount: 9000, offer_house_id: 'h1' }), { phase: 'offer_made', offer_amount: 9000, offer_house_id: 'h1' });
check('sale updates ignore lease fields', phaseChangeUpdates(saleDeal, 'closing', { closing_date: '2027-02-01', closing_amount: 5, lease_rate: 9 }), { phase: 'closing', closing_amount: 5, closing_date: '2027-02-01' });

// Shared helpers the web and phone forms both use.
check('field plan: home has beds + price, no rent', [houseFieldPlan('buyer', null).beds, houseFieldPlan('buyer', null).listPrice, houseFieldPlan('buyer', null).rent], [true, true, false]);
check('field plan: office lease has rent, lease type, opex, class, parking', (() => { const p = houseFieldPlan(comLeaseTenant, 'office'); return [p.beds, p.listPrice, p.rent, p.leaseType, p.opex, p.buildingClass, p.parking, p.income, p.sqftLabel]; })(), [false, false, true, true, true, true, true, false, 'Space (SF)']);
check('field plan: industrial sale has clear height + income', (() => { const p = houseFieldPlan(comSaleBuyer, 'industrial'); return [p.industrial, p.income, p.zoning, p.units, p.sqftLabel]; })(), [true, true, true, false, 'Building size (SF)']);
check('field plan: land sale has no income', houseFieldPlan(comSaleBuyer, 'land').income, false);
check('field plan: residential rental has rent but no lease type', (() => { const p = houseFieldPlan(resLeaseTenant, null); return [p.beds, p.rent, p.leaseType]; })(), [true, true, false]);
check('starting stages: sale', startingStagesFor('buyer').map((o) => o.label), ['Home search (default)', 'Already under contract', 'Already closing']);
check('starting stages: commercial lease', startingStagesFor(comLeaseTenant).map((o) => o.label), ['Space search (default)', 'LOI already signed', 'Already at lease signing']);
check('starting stages: residential lease', startingStagesFor(resLeaseTenant).map((o) => o.value), ['searching', 'under_contract', 'closing']);
check('detail rows: none on a home', commercialDetailRows({ bedrooms: 3, square_feet: 1800 }, 'buyer'), []);
check(
  'detail rows: commercial sale',
  commercialDetailRows({ property_type: 'industrial', square_feet: 24000, noi: 412000, cap_rate: 6.75, occupancy_pct: 94, clear_height_ft: 32, loading_docks: 4, zoning: 'M-1', year_built: 1998, lot_acres: 2.4 }, comSaleBuyer),
  [
    { label: 'Building size', value: '24,000 SF' },
    { label: 'Year built', value: '1998' },
    { label: 'Lot', value: '2.4 acres' },
    { label: 'Zoning', value: 'M-1' },
    { label: 'NOI', value: '$412,000/yr' },
    { label: 'Cap rate', value: '6.75%' },
    { label: 'Occupancy', value: '94%' },
    { label: 'Clear height', value: '32 ft' },
    { label: 'Loading docks', value: '4' },
  ]
);
check(
  'detail rows: commercial lease shows lease type + opex, not NOI',
  commercialDetailRows({ property_type: 'office', square_feet: 4500, building_class: 'A', lease_type: 'nnn', opex_psf: 9.75, noi: 1, parking_spaces: 12 }, comLeaseTenant),
  [
    { label: 'Space', value: '4,500 SF' },
    { label: 'Building class', value: 'Class A' },
    { label: 'Lease type', value: 'NNN (triple net)' },
    { label: 'OpEx / CAM', value: '$9.75/SF/yr' },
    { label: 'Parking', value: '12 spaces' },
  ]
);
check('nav label: no deals', propertiesNavLabel([]), 'Homes');
check('nav label: home buyer', propertiesNavLabel(['buyer']), 'Homes');
check('nav label: commercial lease', propertiesNavLabel([comLeaseTenant]), dealTerms(comLeaseTenant).Properties);
check('nav label: mixed deals', propertiesNavLabel(['buyer', comLeaseTenant]), 'Properties');

// Commercial sales: the same rules as a home sale, in their own words.
const comSaleDeal = { ...comSaleBuyer, phase: 'searching', closing_amount: null };
check('commercial sale LOI needs a price', phaseChangeError(comSaleDeal, 'offer_made', {}), 'The LOI price is required to move to LOI submitted.');
check('commercial sale LOI needs a property', phaseChangeError(comSaleDeal, 'offer_made', { offer_amount: 4250000 }), 'Pick which property the LOI is on to move to LOI submitted.');
check('commercial sale contract step redirect', phaseChangeError(comSaleDeal, 'under_contract', {}), 'Use "' + dealTerms(comSaleBuyer).contractAction + '" to move into ' + phaseLabelFor('under_contract', comSaleBuyer) + ' - it captures the property, dates, and the seller.');
check('commercial sale closing needs date + amount', phaseChangeError({ ...comSaleDeal, phase: 'under_contract' }, 'closing', { closing_date: '2027-02-01' }), 'A closing amount is required to move to ' + phaseLabelFor('closing', comSaleBuyer) + '.');
check('commercial sale closing ok', phaseChangeError({ ...comSaleDeal, phase: 'under_contract' }, 'closing', { closing_date: '2027-02-01', closing_amount: 4100000 }), null);

// The timeline names what changed, in plain words.
const leaseRef = { id: 'd', firm_id: 'f', ...comLeaseTenant };
check('changed labels: only real changes, plain names', changedNumberLabels(leaseRef, { lease_rate: 28.5, lease_rate_basis: 'sf_year', lease_term_months: 60, lease_start: '2027-05-01', notes: 'a' }, { lease_rate: 28.5, lease_rate_basis: 'sf_year', lease_term_months: 84, lease_start: '2027-06-01', notes: 'b', security_deposit: 15000 }), ['Term', 'Commencement', 'Security deposit']);
check('changed labels: nothing changed', changedNumberLabels(leaseRef, { lease_rate: '28.50', lease_start: '2027-05-01T00:00:00' }, { lease_rate: 28.5, lease_start: '2027-05-01' }), []);
check('changed labels: sale wording', changedNumberLabels({ id: 'd', firm_id: 'f', kind: 'buyer' }, {}, { agreed_price: 485000, closing_date: '2027-02-12', contract_url: 'https://x', commission_pct: 3, commission_amount: 100 }), ['Agreed price', 'Closing day', 'Contract link', 'Commission']);
check('changed labels: notes stay internal', changedNumberLabels(leaseRef, {}, { notes: 'private' }), []);

// Validators.
check('numbers: negative rejected', cleanDealNumbers({ agreed_price: -1 }), { error: "Agreed price can't be negative." });
check('numbers: bad basis rejected', cleanDealNumbers({ lease_rate_basis: 'weekly' }), { error: 'Pick how the rent is quoted.' });
check('numbers: end before start rejected', cleanDealNumbers({ lease_start: '2027-02-01', lease_end: '2027-01-01' }), { error: 'The lease end date is before the start date.' });
check('numbers: term must be whole', cleanDealNumbers({ lease_term_months: 12.5 }), { error: 'Lease term must be a whole number.' });
check('numbers: clean pass-through', cleanDealNumbers({ lease_rate: '30', lease_rate_basis: 'sf_year', lease_type: 'nnn', notes: '  hi ', contract_url: '' }), { update: { lease_rate: 30, lease_rate_basis: 'sf_year', lease_type: 'nnn', contract_url: null, notes: 'hi' } });
check('house fields: cap rate range', cleanCommercialHouseFields({ cap_rate: 140 }), { error: 'Cap rate must be 100 or less.' });
check('house fields: only sent keys', cleanCommercialHouseFields({ units: '24', zoning: ' C-2 ' }), { fields: { zoning: 'C-2', units: 24 } });

console.log(failures === 0 ? '\nDeal vocabulary verified.' : `\n${failures} check(s) FAILED.`);
process.exit(failures === 0 ? 0 : 1);
