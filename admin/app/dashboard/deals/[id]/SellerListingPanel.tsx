'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/Toast';
import {
  OFFER_STATUSES,
  RENT_BASES,
  dealTerms,
  dealType,
  defaultRentBasis,
  formatRent,
  formatTerm,
  listingStatusLabel,
  listingStatusesFor,
  normalizeListingStatus,
  offerStatusLabel,
  propertyFacts,
  type DealFlavor,
} from '@/lib/dealKind';
import {
  updateListingAction,
  addOfferAction,
  updateOfferStatusAction,
  deleteOfferAction,
} from './listingActions';
import { Section, Pill } from '@/components/ui';
import { DealActionButton, openEditHouse } from '@/components/DealActionButton';
import { FmlsListingLine, FmlsDisclaimer } from '@/components/FmlsDisclaimer';

export type ListingHouse = {
  id: string;
  address: string | null;
  list_price: number | null;
  photo_url: string | null;
  listing_status: string | null;
  mls_number: string | null;
  listed_at: string | null;
  sold_price: number | null;
  fmls_updated_at?: string | null;
  listing_url?: string | null;
  is_under_contract?: boolean | null;
  // Facts for the summary line (residential and commercial) and asking rent.
  bedrooms?: number | null;
  bathrooms?: number | null;
  square_feet?: number | null;
  property_type?: string | null;
  units?: number | null;
  cap_rate?: number | null;
  building_class?: string | null;
  clear_height_ft?: number | null;
  loading_docks?: number | null;
  lease_rate?: number | null;
  lease_rate_basis?: string | null;
  lease_type?: string | null;
};

export type ListingOffer = {
  id: string;
  house_id: string | null;
  buyer_name: string | null;
  buyer_agent: string | null;
  amount: number | null;
  earnest_money: number | null;
  financing: string | null;
  status: string;
  offer_date: string | null;
  notes: string | null;
  /** Lease proposals/applications: how `amount` is quoted, and the term. */
  rate_basis?: string | null;
  term_months?: number | null;
};

type Tone = 'neutral' | 'dark' | 'green' | 'amber' | 'red' | 'blue';
const STATUS_TONE: Record<string, Tone> = {
  coming_soon: 'blue',
  active: 'green',
  under_contract: 'amber',
  pending: 'amber',
  sold: 'dark',
  leased: 'dark',
  withdrawn: 'neutral',
};

const OFFER_TONE: Record<string, Tone> = {
  received: 'blue',
  countered: 'amber',
  accepted: 'green',
  rejected: 'red',
  withdrawn: 'neutral',
};

function money(n: number | null | undefined) {
  return n == null ? '-' : '$' + Number(n).toLocaleString();
}

export function SellerListingPanel({
  searchId,
  flavor = null,
  houses,
  offers: initialOffers,
}: {
  searchId: string;
  /** The deal: a landlord's listing reads as a rental or space for lease. */
  flavor?: DealFlavor;
  houses: ListingHouse[];
  offers: ListingOffer[];
}) {
  const t = dealType(flavor);
  const terms = dealTerms(flavor);
  const statuses = listingStatusesFor(flavor);
  const offerAmount = (o: ListingOffer) =>
    t.lease ? formatRent(o.amount, o.rate_basis || defaultRentBasis(flavor)) || '-' : money(o.amount);
  const router = useRouter();
  const toast = useToast();
  const [, start] = useTransition();
  const [offers, setOffers] = useState<ListingOffer[]>(initialOffers);
  const [adding, setAdding] = useState(false);

  const setListingField = (
    houseId: string,
    patch: Parameters<typeof updateListingAction>[2]
  ) => {
    start(async () => {
      const r = await updateListingAction(searchId, houseId, patch);
      if (!r.ok) return toast.show(r.error || 'Failed', { variant: 'error' });
      router.refresh();
    });
  };

  const changeOfferStatus = (offerId: string, status: string) => {
    setOffers((o) => o.map((x) => (x.id === offerId ? { ...x, status } : x)));
    start(async () => {
      const r = await updateOfferStatusAction(searchId, offerId, status);
      if (!r.ok) {
        toast.show(r.error || 'Failed', { variant: 'error' });
        router.refresh();
      }
    });
  };

  const removeOffer = (offerId: string) => {
    setOffers((o) => o.filter((x) => x.id !== offerId));
    start(async () => {
      await deleteOfferAction(searchId, offerId);
    });
  };

  return (
    <Section
      id="houses"
      title={houses.length > 1 ? 'Listings' : 'Listing'}
      action={<DealActionButton action="house">+ Add listing</DealActionButton>}
      flush
    >
      {houses.length === 0 ? (
        <div className="px-5 pb-6 pt-1 text-center">
          <p className="text-sm text-ink-500">
            Add the {t.lease ? terms.property + ' you’re leasing' : 'property you’re selling'} — it leads this workspace.
          </p>
          <DealActionButton action="house" className="btn-primary mt-3 px-3.5 py-2 text-sm">
            Add your listing
          </DealActionButton>
        </div>
      ) : (
        <ul className="divide-y divide-ink-100 border-t border-ink-100">
          {houses.map((h) => {
            const offersForHouse = offers.filter((o) => o.house_id === h.id);
            const status = normalizeListingStatus(h.listing_status, flavor) || 'active';
            // Price (or asking rent) leads; the rest of the facts follow.
            const facts = propertyFacts(h, flavor, { price: false });
            const asking = t.lease ? propertyFacts(h, flavor)[0] : null;
            return (
              <li key={h.id} className="px-5 py-4">
                <div className="flex items-start gap-4">
                  <div className="flex h-16 w-24 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-ink-100 text-ink-300">
                    {h.photo_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={h.photo_url} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <svg aria-hidden viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                        {t.commercial ? (
                          <path d="M4 21V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v16M15 10h4a1 1 0 0 1 1 1v10M3 21h18M8 8h3M8 12h3M8 16h3" />
                        ) : (
                          <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />
                        )}
                      </svg>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-sm font-medium text-ink-900">{h.address || 'Listing'}</span>
                      <Pill tone={STATUS_TONE[status] || 'neutral'}>{listingStatusLabel(status, flavor)}</Pill>
                      {h.is_under_contract && !t.lease && <Pill>Under contract</Pill>}
                    </div>
                    <div className="mt-0.5 text-xs text-ink-500">
                      {t.lease
                        ? h.lease_rate != null && asking
                          ? 'Asking ' + asking
                          : 'No asking rent yet'
                        : h.list_price != null
                          ? 'Listed at ' + money(h.list_price)
                          : 'No list price yet'}
                      {facts.length > 0 ? ' · ' + facts.join(' · ') : ''}
                      {status === 'sold' && h.sold_price ? ' · Sold for ' + money(h.sold_price) : ''}
                      {offersForHouse.length > 0
                        ? ` · ${offersForHouse.length} ${offersForHouse.length === 1 ? terms.offer : terms.offers}`
                        : ''}
                    </div>
                    {h.mls_number && <FmlsListingLine mlsNumber={h.mls_number} updatedAt={h.fmls_updated_at ?? null} />}
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1.5">
                    {h.listing_url && (
                      <a
                        href={h.listing_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-medium text-ink-600 hover:text-ink-900"
                      >
                        Listing ↗
                      </a>
                    )}
                    <button type="button" onClick={() => openEditHouse(h.id)} className="btn-ghost px-2 py-1 text-xs">
                      Edit
                    </button>
                  </div>
                </div>

                {/* Inline listing controls */}
                <div className="mt-3 grid gap-2 sm:grid-cols-3">
                  <label className="block">
                    <span className="label">Status</span>
                    <select
                      className="input mt-1 py-1.5"
                      value={status}
                      onChange={(e) => setListingField(h.id, { listing_status: e.target.value })}
                    >
                      {!statuses.some((x) => x.id === status) && (
                        <option value={status}>{listingStatusLabel(status, flavor)}</option>
                      )}
                      {statuses.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  {t.lease ? (
                    <label className="block">
                      <span className="label">
                        Asking rent{' '}
                        <span className="font-normal text-ink-400">
                          {RENT_BASES.find((b) => b.id === (h.lease_rate_basis || defaultRentBasis(flavor)))?.short}
                        </span>
                      </span>
                      <input
                        type="number"
                        step="0.01"
                        defaultValue={h.lease_rate ?? ''}
                        onBlur={(e) => {
                          const v = e.target.value ? Number(e.target.value) : null;
                          if (v === (h.lease_rate ?? null)) return;
                          setListingField(h.id, {
                            lease_rate: v,
                            lease_rate_basis: h.lease_rate_basis || defaultRentBasis(flavor),
                          });
                        }}
                        className="input mt-1 py-1.5"
                        placeholder="0"
                      />
                    </label>
                  ) : (
                    <label className="block">
                      <span className="label">List price</span>
                      <input
                        type="number"
                        inputMode="numeric"
                        defaultValue={h.list_price ?? ''}
                        onBlur={(e) =>
                          setListingField(h.id, {
                            list_price: e.target.value ? Number(e.target.value) : null,
                          })
                        }
                        className="input mt-1 py-1.5"
                        placeholder="0"
                      />
                    </label>
                  )}
                  <label className="block">
                    <span className="label">MLS #</span>
                    <input
                      type="text"
                      defaultValue={h.mls_number ?? ''}
                      onBlur={(e) => setListingField(h.id, { mls_number: e.target.value.trim() || null })}
                      className="input mt-1 py-1.5"
                      placeholder="e.g. 7412233"
                    />
                  </label>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {/* Offers received */}
      <div className="border-t border-ink-100 px-5 py-4">
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-ink-900">
            {terms.Offers} received <span className="font-normal text-ink-400">{offers.length}</span>
          </h3>
          <button type="button" onClick={() => setAdding((v) => !v)} className="btn-ghost px-2.5 py-1 text-xs">
            {adding ? 'Cancel' : `+ Log ${terms.offer === 'application' ? 'an' : 'a'} ${terms.offer === 'LOI' ? 'LOI' : terms.offer}`}
          </button>
        </div>

        {adding && (
          <AddOfferForm
            houses={houses}
            flavor={flavor}
            onSubmit={(payload) =>
              start(async () => {
                const r = await addOfferAction(searchId, payload);
                if (!r.ok) return toast.show(r.error || 'Failed', { variant: 'error' });
                setOffers((o) => [r.offer as ListingOffer, ...o]);
                setAdding(false);
                toast.show(terms.Offer + ' logged.', { variant: 'success' });
              })
            }
          />
        )}

        {offers.length === 0 ? (
          !adding && (
            <p className="text-sm text-ink-500">
              {t.lease
                ? `When a ${t.commercial ? 'proposal' : 'rental application'} comes in, log it here to compare and respond.`
                : `When a buyer’s agent sends ${t.commercial ? 'an LOI' : 'an offer'}, log it here to compare and respond.`}
            </p>
          )
        ) : (
          <ul className="divide-y divide-ink-100">
            {offers.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold tabular-nums text-ink-900">{offerAmount(o)}</span>
                    <Pill tone={OFFER_TONE[o.status] || 'neutral'}>{offerStatusLabel(o.status)}</Pill>
                  </div>
                  <div className="mt-0.5 text-xs text-ink-500">
                    {o.buyer_name || terms.otherRole}
                    {o.buyer_agent ? ` · agent ${o.buyer_agent}` : ''}
                    {t.lease && o.term_months ? ` · ${formatTerm(o.term_months)}` : ''}
                    {!t.lease && o.financing ? ` · ${o.financing}` : ''}
                    {o.earnest_money != null ? ` · ${t.lease ? 'Deposit' : 'EMD'} ${money(o.earnest_money)}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <select
                    value={o.status}
                    onChange={(e) => changeOfferStatus(o.id, e.target.value)}
                    className="input w-auto py-1 text-xs"
                    aria-label="Offer status"
                  >
                    {OFFER_STATUSES.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      if (confirm(`Delete this ${terms.offer}?`)) removeOffer(o.id);
                    }}
                    className="rounded-md p-1.5 text-ink-400 hover:bg-ink-100 hover:text-rose-600"
                    aria-label={'Delete ' + terms.offer}
                  >
                    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m2 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
                    </svg>
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
      {houses.some((h) => h.mls_number) && <FmlsDisclaimer />}
    </Section>
  );
}

function AddOfferForm({
  houses,
  flavor,
  onSubmit,
}: {
  houses: ListingHouse[];
  flavor: DealFlavor;
  onSubmit: (payload: {
    house_id?: string | null;
    buyer_name?: string | null;
    buyer_agent?: string | null;
    amount?: number | null;
    earnest_money?: number | null;
    financing?: string | null;
    notes?: string | null;
    rate_basis?: string | null;
    term_months?: number | null;
  }) => void;
}) {
  const t = dealType(flavor);
  const terms = dealTerms(flavor);
  const [houseId, setHouseId] = useState(houses[0]?.id || '');
  const [buyer, setBuyer] = useState('');
  const [agent, setAgent] = useState('');
  const [amount, setAmount] = useState('');
  const [emd, setEmd] = useState('');
  const [financing, setFinancing] = useState('conventional');
  const [basis, setBasis] = useState<string>(
    houses.find((h) => h.id === houseId)?.lease_rate_basis || defaultRentBasis(flavor)
  );
  const [term, setTerm] = useState('');

  return (
    <div className="mb-3 space-y-3 rounded-xl border border-ink-200 bg-ink-50/50 p-3">
      <div className="grid gap-2 sm:grid-cols-2">
        {houses.length > 1 && (
          <label className="block sm:col-span-2">
            <span className="label">Listing</span>
            <select className="input mt-1 py-1.5" value={houseId} onChange={(e) => setHouseId(e.target.value)}>
              {houses.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.address}
                </option>
              ))}
            </select>
          </label>
        )}
        {t.lease ? (
          <>
            <label className="block">
              <span className="label">Proposed rent</span>
              <input type="number" step="0.01" className="input mt-1 py-1.5" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" />
            </label>
            <label className="block">
              <span className="label">Quoted</span>
              <select className="input mt-1 py-1.5" value={basis} onChange={(e) => setBasis(e.target.value)}>
                {RENT_BASES.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="label">Term (months)</span>
              <input type="number" className="input mt-1 py-1.5" value={term} onChange={(e) => setTerm(e.target.value)} placeholder={t.commercial ? '60' : '12'} />
            </label>
            <label className="block">
              <span className="label">Deposit offered</span>
              <input type="number" className="input mt-1 py-1.5" value={emd} onChange={(e) => setEmd(e.target.value)} placeholder="0" />
            </label>
            <label className="block">
              <span className="label">{t.commercial ? 'Tenant (company)' : 'Applicant'}</span>
              <input className="input mt-1 py-1.5" value={buyer} onChange={(e) => setBuyer(e.target.value)} />
            </label>
            <label className="block">
              <span className="label">Tenant&apos;s {t.commercial ? 'broker' : 'agent'}</span>
              <input className="input mt-1 py-1.5" value={agent} onChange={(e) => setAgent(e.target.value)} />
            </label>
          </>
        ) : (
          <>
            <label className="block">
              <span className="label">{t.commercial ? 'LOI price' : 'Offer amount'}</span>
              <input type="number" className="input mt-1 py-1.5" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" />
            </label>
            <label className="block">
              <span className="label">Earnest money</span>
              <input type="number" className="input mt-1 py-1.5" value={emd} onChange={(e) => setEmd(e.target.value)} placeholder="0" />
            </label>
            <label className="block">
              <span className="label">Buyer name</span>
              <input className="input mt-1 py-1.5" value={buyer} onChange={(e) => setBuyer(e.target.value)} />
            </label>
            <label className="block">
              <span className="label">Buyer&apos;s {t.commercial ? 'broker' : 'agent'}</span>
              <input className="input mt-1 py-1.5" value={agent} onChange={(e) => setAgent(e.target.value)} />
            </label>
            <label className="block">
              <span className="label">Financing</span>
              <select className="input mt-1 py-1.5" value={financing} onChange={(e) => setFinancing(e.target.value)}>
                <option value="cash">Cash</option>
                <option value="conventional">{t.commercial ? 'Bank loan' : 'Conventional'}</option>
                {t.commercial ? (
                  <>
                    <option value="sba">SBA</option>
                    <option value="seller_financing">Seller financing</option>
                    <option value="1031_exchange">1031 exchange</option>
                  </>
                ) : (
                  <>
                    <option value="fha">FHA</option>
                    <option value="va">VA</option>
                  </>
                )}
                <option value="other">Other</option>
              </select>
            </label>
          </>
        )}
      </div>
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() =>
            onSubmit({
              house_id: houseId || null,
              buyer_name: buyer.trim() || null,
              buyer_agent: agent.trim() || null,
              amount: amount ? Number(amount) : null,
              earnest_money: emd ? Number(emd) : null,
              financing: t.lease ? null : financing,
              rate_basis: t.lease ? basis : null,
              term_months: t.lease && term ? Number(term) : null,
            })
          }
          disabled={!amount}
          className="btn-primary px-4 py-2 text-sm"
        >
          Log {terms.offer === 'LOI' ? 'LOI' : terms.offer}
        </button>
      </div>
    </div>
  );
}
