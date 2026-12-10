'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/Toast';
import {
  LISTING_STATUSES,
  OFFER_STATUSES,
  listingStatusLabel,
  offerStatusLabel,
} from '@/lib/dealKind';
import {
  updateListingAction,
  addOfferAction,
  updateOfferStatusAction,
  deleteOfferAction,
} from './listingActions';
import { Section, Pill } from '@/components/ui';
import { DealActionButton } from '@/components/DealActionButton';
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
};

type Tone = 'neutral' | 'dark' | 'green' | 'amber' | 'red' | 'blue';
const STATUS_TONE: Record<string, Tone> = {
  coming_soon: 'blue',
  active: 'green',
  under_contract: 'amber',
  pending: 'amber',
  sold: 'dark',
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
  houses,
  offers: initialOffers,
}: {
  searchId: string;
  houses: ListingHouse[];
  offers: ListingOffer[];
}) {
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
          <p className="text-sm text-ink-500">Add the property you&rsquo;re selling — it leads this workspace.</p>
          <DealActionButton action="house" className="btn-primary mt-3 px-3.5 py-2 text-sm">
            Add your listing
          </DealActionButton>
        </div>
      ) : (
        <ul className="divide-y divide-ink-100 border-t border-ink-100">
          {houses.map((h) => {
            const offersForHouse = offers.filter((o) => o.house_id === h.id);
            const status = h.listing_status || 'active';
            return (
              <li key={h.id} className="px-5 py-4">
                <div className="flex items-start gap-4">
                  <div className="flex h-16 w-24 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-ink-100 text-ink-300">
                    {h.photo_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={h.photo_url} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <svg aria-hidden viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />
                      </svg>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-sm font-medium text-ink-900">{h.address || 'Listing'}</span>
                      <Pill tone={STATUS_TONE[status] || 'neutral'}>{listingStatusLabel(status)}</Pill>
                      {h.is_under_contract && <Pill>Under contract</Pill>}
                    </div>
                    <div className="mt-0.5 text-xs text-ink-500">
                      {h.list_price != null ? 'Listed at ' + money(h.list_price) : 'No list price yet'}
                      {status === 'sold' && h.sold_price ? ' · Sold for ' + money(h.sold_price) : ''}
                      {offersForHouse.length > 0
                        ? ` · ${offersForHouse.length} offer${offersForHouse.length === 1 ? '' : 's'}`
                        : ''}
                    </div>
                    {h.mls_number && <FmlsListingLine mlsNumber={h.mls_number} updatedAt={h.fmls_updated_at ?? null} />}
                  </div>
                  {h.listing_url && (
                    <a
                      href={h.listing_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="shrink-0 text-xs font-medium text-ink-600 hover:text-ink-900"
                    >
                      Listing ↗
                    </a>
                  )}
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
                      {LISTING_STATUSES.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </label>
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
            Offers received <span className="font-normal text-ink-400">{offers.length}</span>
          </h3>
          <button type="button" onClick={() => setAdding((v) => !v)} className="btn-ghost px-2.5 py-1 text-xs">
            {adding ? 'Cancel' : '+ Log an offer'}
          </button>
        </div>

        {adding && (
          <AddOfferForm
            houses={houses}
            onSubmit={(payload) =>
              start(async () => {
                const r = await addOfferAction(searchId, payload);
                if (!r.ok) return toast.show(r.error || 'Failed', { variant: 'error' });
                setOffers((o) => [r.offer as ListingOffer, ...o]);
                setAdding(false);
                toast.show('Offer logged.', { variant: 'success' });
              })
            }
          />
        )}

        {offers.length === 0 ? (
          !adding && (
            <p className="text-sm text-ink-500">
              When a buyer&rsquo;s agent sends an offer, log it here to compare and respond.
            </p>
          )
        ) : (
          <ul className="divide-y divide-ink-100">
            {offers.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold tabular-nums text-ink-900">{money(o.amount)}</span>
                    <Pill tone={OFFER_TONE[o.status] || 'neutral'}>{offerStatusLabel(o.status)}</Pill>
                  </div>
                  <div className="mt-0.5 text-xs text-ink-500">
                    {o.buyer_name || 'Buyer'}
                    {o.buyer_agent ? ` · agent ${o.buyer_agent}` : ''}
                    {o.financing ? ` · ${o.financing}` : ''}
                    {o.earnest_money != null ? ` · EMD ${money(o.earnest_money)}` : ''}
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
                      if (confirm('Delete this offer?')) removeOffer(o.id);
                    }}
                    className="rounded-md p-1.5 text-ink-400 hover:bg-ink-100 hover:text-rose-600"
                    aria-label="Delete offer"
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
  onSubmit,
}: {
  houses: ListingHouse[];
  onSubmit: (payload: {
    house_id?: string | null;
    buyer_name?: string | null;
    buyer_agent?: string | null;
    amount?: number | null;
    earnest_money?: number | null;
    financing?: string | null;
    notes?: string | null;
  }) => void;
}) {
  const [houseId, setHouseId] = useState(houses[0]?.id || '');
  const [buyer, setBuyer] = useState('');
  const [agent, setAgent] = useState('');
  const [amount, setAmount] = useState('');
  const [emd, setEmd] = useState('');
  const [financing, setFinancing] = useState('conventional');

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
        <label className="block">
          <span className="label">Offer amount</span>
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
          <span className="label">Buyer&apos;s agent</span>
          <input className="input mt-1 py-1.5" value={agent} onChange={(e) => setAgent(e.target.value)} />
        </label>
        <label className="block">
          <span className="label">Financing</span>
          <select className="input mt-1 py-1.5" value={financing} onChange={(e) => setFinancing(e.target.value)}>
            <option value="cash">Cash</option>
            <option value="conventional">Conventional</option>
            <option value="fha">FHA</option>
            <option value="va">VA</option>
            <option value="other">Other</option>
          </select>
        </label>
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
              financing,
            })
          }
          disabled={!amount}
          className="btn-primary px-4 py-2 text-sm"
        >
          Log offer
        </button>
      </div>
    </div>
  );
}
