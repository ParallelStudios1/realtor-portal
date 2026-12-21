'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMemo, useRef, useTransition } from 'react';
import { DEAL_PHASES, dealTerms, dealValueLabel, phaseLabelFor } from '@/lib/dealKind';
import { Avatar, Pill, dealTitle } from '@/components/ui';

type Deal = {
  id: string;
  name: string | null;
  kind: 'buyer' | 'seller' | null;
  transaction_type?: string | null;
  property_class?: string | null;
  lease_rate?: number | null;
  lease_rate_basis?: string | null;
  phase: string;
  updated_at: string;
  created_at: string;
  agreed_price: number | null;
  client: { id: string; full_name: string | null; email: string } | null;
  realtor: { id: string; full_name: string | null; email: string } | null;
  /** Deals hosted by another firm where this user is a participant. */
  _guest?: boolean;
  _hostFirm?: string;
};

// Filter labels are kind-neutral; each row shows its own buyer/seller label.
const FILTERS: Array<{ id: string; label: string }> = [
  { id: 'searching', label: 'Pre-offer' },
  { id: 'awaiting_offer', label: 'Preparing / listed' },
  { id: 'offer_made', label: 'Offer out' },
  { id: 'counter_offer', label: 'Negotiating' },
  { id: 'under_contract', label: 'Under contract' },
  { id: 'closing', label: 'Closing' },
  { id: 'closed', label: 'Closed' },
];

// When the firm also runs leases, the same stages read for both.
const MIXED_FILTERS: Array<{ id: string; label: string }> = [
  { id: 'searching', label: 'Pre-offer' },
  { id: 'awaiting_offer', label: 'Preparing / listed' },
  { id: 'offer_made', label: 'Offer / proposal out' },
  { id: 'counter_offer', label: 'Negotiating' },
  { id: 'under_contract', label: 'Under contract / agreed' },
  { id: 'closing', label: 'Closing / signing' },
  { id: 'closed', label: 'Closed / leased' },
];

export function DealsBoard({
  deals,
  counts,
  total,
  phaseFilter,
  query,
  view,
  hasLeases = false,
}: {
  deals: Deal[];
  counts: Record<string, number>;
  total: number;
  phaseFilter: string;
  query: string;
  view: 'list' | 'board';
  /** The firm runs lease deals too: stage names cover both. */
  hasLeases?: boolean;
}) {
  const filters = hasLeases ? MIXED_FILTERS : FILTERS;
  const router = useRouter();
  const sp = useSearchParams();
  const [pending, start] = useTransition();
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function setParam(key: string, value: string | null) {
    const next = new URLSearchParams(sp?.toString() || '');
    if (value === null || value === '' || value === 'all') next.delete(key);
    else next.set(key, value);
    start(() => router.push('/dashboard/deals?' + next.toString()));
  }

  const grouped = useMemo(() => {
    const g: Record<string, Deal[]> = {};
    for (const p of DEAL_PHASES) g[p] = [];
    for (const d of deals) (g[d.phase || 'searching'] ||= []).push(d);
    return g;
  }, [deals]);

  return (
    <>
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1">
          <Tab label="All" count={total} active={phaseFilter === 'all'} onClick={() => setParam('phase', null)} />
          {filters.map((f) => (
            <Tab
              key={f.id}
              label={f.label}
              count={counts[f.id] || 0}
              active={phaseFilter === f.id}
              onClick={() => setParam('phase', f.id)}
            />
          ))}
        </div>
        <div className="flex items-center gap-2">
          <div className="relative flex-1 lg:flex-none">
            <svg viewBox="0 0 20 20" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <circle cx="9" cy="9" r="6" />
              <path d="M14 14l4 4" strokeLinecap="round" />
            </svg>
            <input
              type="search"
              defaultValue={query}
              placeholder="Search deals"
              aria-label="Search deals"
              className="input w-full py-2 pl-9 lg:w-56"
              onChange={(e) => {
                const v = e.target.value.trim();
                if (searchTimer.current) clearTimeout(searchTimer.current);
                searchTimer.current = setTimeout(() => setParam('q', v || null), 250);
              }}
            />
          </div>
          <div className="flex rounded-xl border border-ink-200 bg-white p-0.5">
            <ViewBtn active={view === 'list'} onClick={() => setParam('view', 'list')} label="List" />
            <ViewBtn active={view === 'board'} onClick={() => setParam('view', 'board')} label="Board" />
          </div>
        </div>
      </div>

      <div className={pending ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
        {deals.length === 0 ? (
          <div className="surface px-6 py-14 text-center">
            <h3 className="text-base font-semibold text-ink-900">
              {total === 0 ? 'No deals yet' : 'No deals match'}
            </h3>
            <p className="mx-auto mt-1 max-w-sm text-sm text-ink-500">
              {total === 0
                ? 'Start a deal and add the people working on it.'
                : 'Try a different filter or search.'}
            </p>
            <Link href="/dashboard/deals/new" className="btn-primary mt-5">
              Start a deal
            </Link>
          </div>
        ) : view === 'list' ? (
          <div className="surface overflow-hidden">
            <div className="hidden grid-cols-[minmax(0,1fr)_170px_120px_110px] gap-4 border-b border-ink-100 px-5 py-2.5 text-xs font-medium text-ink-500 md:grid">
              <span>Deal</span>
              <span>Stage</span>
              <span className="text-right">{hasLeases ? 'Price / rent' : 'Price'}</span>
              <span className="text-right">Updated</span>
            </div>
            <ul className="divide-y divide-ink-100">
              {deals.map((d) => (
                <li key={d.id}>
                  <Link
                    href={`/dashboard/deals/${d.id}`}
                    className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-5 py-3.5 transition-colors hover:bg-ink-50 md:grid-cols-[minmax(0,1fr)_170px_120px_110px]"
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <Avatar name={dealTitle(d)} size={36} />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium text-ink-900">{dealTitle(d)}</span>
                        <span className="block truncate text-xs text-ink-500">
                          {[
                            dealTerms(d).typeLabel,
                            d.client?.full_name && d.name ? d.name : null,
                            d._guest ? `Guest · ${d._hostFirm || 'another firm'}` : null,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                      </span>
                    </span>
                    <span className="justify-self-end md:justify-self-start">
                      <Pill tone={d.phase === 'closed' ? 'green' : d.phase === 'under_contract' || d.phase === 'closing' ? 'dark' : 'neutral'}>
                        {phaseLabelFor(d.phase, d)}
                      </Pill>
                    </span>
                    <span className="hidden text-right text-sm tabular-nums text-ink-700 md:block">
                      {dealValueLabel(d) || '—'}
                    </span>
                    <span className="hidden text-right text-xs text-ink-500 md:block" suppressHydrationWarning>{timeAgo(d.updated_at)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-3 sm:mx-0 sm:px-0">
            {DEAL_PHASES.map((p) => (
              <div key={p} className="w-[264px] shrink-0 rounded-2xl bg-ink-100/60 p-2.5">
                <div className="mb-2 flex items-center justify-between px-1.5">
                  <span className="text-sm font-medium text-ink-700">
                    {filters.find((f) => f.id === p)?.label}
                  </span>
                  <span className="text-xs text-ink-500">{(grouped[p] || []).length}</span>
                </div>
                <ul className="space-y-2">
                  {(grouped[p] || []).map((d) => (
                    <li key={d.id}>
                      <Link href={`/dashboard/deals/${d.id}`} className="card-interactive block p-3">
                        <div className="flex items-center gap-2.5">
                          <Avatar name={dealTitle(d)} size={28} />
                          <div className="min-w-0">
                            <div className="truncate text-sm font-medium text-ink-900">{dealTitle(d)}</div>
                            <div className="truncate text-xs text-ink-500">
                              {dealTerms(d).typeLabel}
                              {d._guest ? ' · Guest' : ''}
                            </div>
                          </div>
                        </div>
                        <div className="mt-2 flex items-center justify-between text-xs text-ink-500">
                          <span className="tabular-nums">
                            {dealValueLabel(d) || ''}
                          </span>
                          <span suppressHydrationWarning>{timeAgo(d.updated_at)}</span>
                        </div>
                      </Link>
                    </li>
                  ))}
                  {(grouped[p] || []).length === 0 && (
                    <li className="rounded-xl border border-dashed border-ink-200 px-3 py-4 text-center text-xs text-ink-400">
                      Nothing here
                    </li>
                  )}
                </ul>
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}

function Tab({
  label,
  count,
  active,
  onClick,
}: {
  label: string;
  count: number;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={
        'inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-sm transition-colors ' +
        (active ? 'bg-ink-900 font-medium text-white' : 'text-ink-600 hover:bg-white hover:text-ink-900')
      }
    >
      {label}
      <span className={'text-xs ' + (active ? 'text-white/70' : 'text-ink-400')}>{count}</span>
    </button>
  );
}

function ViewBtn({ active, onClick, label }: { active: boolean; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={
        'rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ' +
        (active ? 'bg-ink-900 text-white' : 'text-ink-600 hover:text-ink-900')
      }
    >
      {label}
    </button>
  );
}

function timeAgo(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return m + 'm ago';
  const h = Math.floor(m / 60);
  if (h < 24) return h + 'h ago';
  const d = Math.floor(h / 24);
  if (d < 7) return d + 'd ago';
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
