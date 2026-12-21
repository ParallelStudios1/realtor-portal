'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/Toast';
import { terminateDealAction } from './dealLifecycleActions';
import { dealTerms, dealType, type DealFlavor } from '@/lib/dealKind';

const REASONS = [
  { id: 'inspection', label: 'Inspection failed' },
  { id: 'financing', label: 'Financing fell through' },
  { id: 'appraisal', label: 'Appraisal came in low' },
  { id: 'title', label: 'Title issue' },
  { id: 'buyer_withdrew', label: 'Buyer withdrew' },
  { id: 'seller_withdrew', label: 'Seller withdrew' },
  { id: 'mutual', label: 'Mutual agreement' },
  { id: 'other', label: 'Other' },
];

// The same reason ids, worded for a lease (no appraisal or title step).
const LEASE_REASONS = [
  { id: 'inspection', label: 'Space or property issue' },
  { id: 'financing', label: 'Application or credit not approved' },
  { id: 'buyer_withdrew', label: 'Tenant withdrew' },
  { id: 'seller_withdrew', label: 'Landlord withdrew' },
  { id: 'mutual', label: 'Mutual agreement' },
  { id: 'other', label: 'Other' },
];

/**
 * "Deal fell through" control. Reverts the deal (and any linked counterpart)
 * back to pre-contract state instead of forcing the realtor to build a whole
 * new deal - the listing goes back on the market, the buyer goes back to
 * searching, and everyone keeps their houses, documents, and parties.
 */
export function TerminateDealControl({
  searchId,
  kind,
  flavor,
}: {
  searchId: string;
  kind: 'buyer' | 'seller' | 'both' | null;
  /** The deal; defaults to a residential sale on the given side. */
  flavor?: DealFlavor;
}) {
  const deal = flavor ?? { kind };
  const lease = dealType(deal).lease;
  const terms = dealTerms(deal);
  const reasons = lease ? LEASE_REASONS : REASONS;
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('inspection');
  const [pending, start] = useTransition();
  const router = useRouter();
  const toast = useToast();

  const isSeller = kind === 'seller';

  const submit = () => {
    const fd = new FormData();
    fd.set('search_id', searchId);
    fd.set('reason', reason);
    start(async () => {
      try {
        const r = await terminateDealAction(fd);
        if (!r || !r.ok) {
          toast.show((r && (r as any).error) || 'Could not terminate.', {
            variant: 'error',
          });
          return;
        }
        toast.show(
          isSeller
            ? 'Deal terminated - your listing is back on the market.'
            : `Deal terminated - back to the ${lease ? terms.property + ' search' : 'search'}.`,
          { variant: 'success' }
        );
        setOpen(false);
        router.refresh();
      } catch (e: any) {
        toast.show(e?.message || 'Could not terminate the deal.', {
          variant: 'error',
        });
      }
    });
  };

  return (
    <section className="overflow-hidden rounded-2xl border border-ink-200/80 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <div className="min-w-0">
          <div className="text-[15px] font-semibold text-ink-900">
            If the deal falls through
          </div>
          <p className="mt-1 text-sm text-ink-500">
            Reverts this deal to before {lease ? 'terms were agreed' : 'it went under contract'} -{' '}
            {isSeller
              ? 'your listing goes back on the market'
              : 'back to searching'}
            . Everyone keeps their {terms.properties}, documents, and parties. No need to
            start a new deal.
          </p>
        </div>
        {!open && (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="btn-secondary shrink-0 text-rose-700 hover:border-rose-300 hover:bg-rose-50"
          >
            Deal fell through
          </button>
        )}
      </div>

      {open && (
        <div className="border-t border-ink-100 bg-ink-50/50 px-5 py-4">
          <label className="block text-sm">
            <span className="label">What happened?</span>
            <select
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="input mt-1"
            >
              {reasons.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
          </label>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={submit}
              disabled={pending}
              className="btn-danger"
            >
              {pending ? 'Reverting…' : 'Terminate & revert deal'}
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="btn-secondary"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
