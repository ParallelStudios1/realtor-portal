'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { createPortal } from 'react-dom';
import {
  addHouseAction,
  addImportantDateAction,
  addParticipantAction,
  createNewDealAction,
  editHouseAction,
  goUnderContractAction,
  linkDocusignAction,
  massAddPartiesAction,
  massInviteAction,
  quickMessageAction,
  removeParticipantAction,
  sendPrivatePartyMessageAction,
  updateParticipantAction,
  searchFirmPeopleAction,
  sendAlertAction,
  setAttorneyAction,
  updateDealFinancialsAction,
  updateDealTypeAction,
  updatePhaseAction,
  type PartyRole,
} from './actions';
import { useToast } from '@/components/Toast';
import { getSupabaseBrowserClient } from '@/lib/supabaseBrowser';
import { defaultPartyPermissions } from '@/lib/partyPermissions';
import {
  COMMERCIAL_PROPERTY_TYPES,
  LEASE_TYPES,
  RENT_BASES,
  RESIDENTIAL_PROPERTY_TYPES,
  contractStepFor,
  datePresetsFor,
  dealTerms,
  dealType,
  defaultRentBasis,
  formatRent,
  leaseEndFrom,
  phaseLabelFor,
  roleLabelFor,
  sideLabelFor,
  totalLeaseValue,
  type DealFlavor,
} from '@/lib/dealKind';
import { DealTypePicker, type DealTypeValue } from '@/components/DealTypePicker';

type Teammate = { id: string; full_name: string | null; email: string | null };

type Action =
  | 'phase'
  | 'house'
  | 'date'
  | 'docusign'
  | 'attorney'
  | 'message'
  | 'alert'
  | 'financials'
  | 'participant'
  | 'mass_invite'
  | 'under_contract'
  | 'new_deal'
  | 'deal_type';

const PHASES = [
  { id: 'searching', label: 'Searching' },
  { id: 'awaiting_offer', label: 'Awaiting offer' },
  { id: 'offer_made', label: 'Offer made' },
  { id: 'counter_offer', label: 'Counter offer' },
  { id: 'under_contract', label: 'Under contract' },
  { id: 'closing', label: 'Closing' },
  { id: 'closed', label: 'Closed' },
] as const;

/** Lease terms and the extra numbers a deal carries (migration 0076). */
export type DealNumbersInput = {
  offer_amount?: number | null;
  counter_offer_amount?: number | null;
  agreed_price: number | null;
  closing_amount: number | null;
  earnest_money: number | null;
  commission_pct: number | null;
  commission_amount?: number | null;
  contract_url: string | null;
  notes: string | null;
  closing_date?: string | null;
  lease_rate?: number | null;
  lease_rate_basis?: string | null;
  lease_term_months?: number | null;
  lease_start?: string | null;
  lease_end?: string | null;
  lease_type?: string | null;
  leased_sf?: number | null;
  security_deposit?: number | null;
  ti_allowance_psf?: number | null;
  free_rent_months?: number | null;
  rent_escalation_pct?: number | null;
};

export function ClientDetailActions({
  clientId,
  firmId,
  searchId,
  currentPhase,
  dealKind,
  deal,
  financials,
  teammates,
  houses,
  layout: _layout = 'headless',
}: {
  clientId: string;
  firmId: string;
  searchId: string;
  currentPhase: string;
  /** Renders only the dialogs; buttons on the page open them by dispatching
   *  `rp:deal-action` (see DealActionButton). Kept for older callers. */
  layout?: 'headless';
  // The host deal's own side ('buyer' | 'seller' | 'both'). Used to default
  // the co-realtor "Represents" selector to the OPPOSITE side.
  dealKind?: string | null;
  /** The deal's type: kind + transaction_type + property_class (+ property_type). */
  deal?: {
    kind?: string | null;
    transaction_type?: string | null;
    property_class?: string | null;
    property_type?: string | null;
  } | null;
  financials: DealNumbersInput;
  teammates: Teammate[];
  // The deal's houses - used by the under-contract "which house?" picker,
  // the convergence capture, and Edit. Optional so legacy callers keep working.
  houses?: Array<{ id: string; address: string } & Record<string, any>>;
}) {
  // Older callers pass only dealKind; that reads as a residential sale.
  const flavor: DealFlavor = deal ?? { kind: dealKind ?? null };
  const [open, setOpen] = useState<Action | null>(null);
  // Edit a property: any button dispatches `rp:edit-house` with its id.
  const [editHouseId, setEditHouseId] = useState<string | null>(null);
  const editHouse = editHouseId ? (houses || []).find((h) => h.id === editHouseId) || null : null;
  useEffect(() => {
    const handler = (e: Event) => {
      const id = (e as CustomEvent).detail as string | undefined;
      if (id) setEditHouseId(id);
    };
    window.addEventListener('rp:edit-house', handler);
    return () => window.removeEventListener('rp:edit-house', handler);
  }, []);
  const toast = useToast();
  const router = useRouter();

  function close() {
    setOpen(null);
  }

  // Let other parts of the workspace (e.g. the seller-deal "Add your listing"
  // prompt) open the Add home modal by dispatching a window event.
  useEffect(() => {
    const handler = () => setOpen('house');
    window.addEventListener('rp:open-add-house', handler);
    return () => window.removeEventListener('rp:open-add-house', handler);
  }, []);
  // Any button on the page can open one of these dialogs by name.
  useEffect(() => {
    const handler = (e: Event) => {
      const a = (e as CustomEvent).detail as Action | undefined;
      if (a) setOpen(a);
    };
    window.addEventListener('rp:deal-action', handler);
    return () => window.removeEventListener('rp:deal-action', handler);
  }, []);
  // After a server action mutates, revalidatePath flushes the cache but the
  // visible client tree doesn't re-render unless we tell it to. Call this
  // after every successful mutation so the new participant / house / date /
  // doc / phase shows up immediately.
  function done(msg: string) {
    toast.show(msg, { variant: 'success' });
    close();
    router.refresh();
  }

  return (
    <>
      {open === 'phase' && (
        <PhaseModal
          currentPhase={currentPhase}
          flavor={flavor}
          houses={houses}
          currentClosingAmount={financials.closing_amount}
          currentLeaseRate={financials.lease_rate ?? null}
          currentLeaseBasis={financials.lease_rate_basis ?? null}
          currentLeaseStart={financials.lease_start ?? null}
          currentOffer={financials.offer_amount ?? null}
          currentCounter={financials.counter_offer_amount ?? null}
          onUnderContract={() => setOpen('under_contract')}
          onClose={close}
          onSubmit={async (phase, extras) => {
            const r = await updatePhaseAction(clientId, phase as any, extras as any);
            if (!r.ok) return toast.show(r.error || 'Failed', { variant: 'error' });
            done('Phase updated - everyone on the deal was emailed.');
          }}
        />
      )}

      {open === 'house' && (
        <HouseModal
          firmId={firmId}
          flavor={flavor}
          isListing={dealType(flavor).side === 'seller'}
          onClose={close}
          onSubmit={async (payload) => {
            const r = await addHouseAction(clientId, payload);
            if (!r.ok) return toast.show(r.error || 'Failed', { variant: 'error' });
            done(
              dealType(flavor).side === 'seller'
                ? 'Listing added.'
                : dealTerms(flavor).Property + ' added.'
            );
          }}
        />
      )}

      {editHouse && (
        <HouseModal
          firmId={firmId}
          flavor={flavor}
          isListing={dealType(flavor).side === 'seller'}
          initial={editHouse}
          onClose={() => setEditHouseId(null)}
          onSubmit={async (payload) => {
            const r = await editHouseAction(clientId, editHouse.id, payload);
            if (!r.ok) return toast.show(r.error || 'Failed', { variant: 'error' });
            toast.show('Saved.', { variant: 'success' });
            setEditHouseId(null);
            router.refresh();
          }}
        />
      )}

      {open === 'date' && (
        <DateModal
          flavor={flavor}
          onClose={close}
          onSubmit={async (payload) => {
            const r = await addImportantDateAction(clientId, payload);
            if (!r.ok) return toast.show(r.error || 'Failed', { variant: 'error' });
            done('Date saved.');
          }}
        />
      )}

      {open === 'financials' && (
        <FinancialsModal
          initial={financials}
          flavor={flavor}
          onClose={close}
          onSubmit={async (payload) => {
            const r = await updateDealFinancialsAction(clientId, payload);
            if (!r.ok) return toast.show(r.error || 'Failed', { variant: 'error' });
            done('Deal updated.');
          }}
        />
      )}

      {open === 'docusign' && (
        <DocusignModal
          onClose={close}
          onSubmit={async (url) => {
            const r = await linkDocusignAction(clientId, url);
            if (!r.ok) return toast.show(r.error || 'Failed', { variant: 'error' });
            done('DocuSign link saved.');
          }}
        />
      )}

      {/* Attorney modal removed - attorneys are now added through the
          Add Party flow with role='attorney'. That path sends them a
          magic-link signup that routes to /welcome/attorney. */}

      {open === 'message' && (
        <MessageModal
          title="Send a message"
          submitLabel="Send"
          placeholder="Type a message…"
          onClose={close}
          onSubmit={async (body) => {
            const r = await quickMessageAction(clientId, body);
            if (!r.ok) return toast.show(r.error || 'Failed', { variant: 'error' });
            done('Message sent.');
          }}
        />
      )}

      {open === 'alert' && (
        <MessageModal
          title="Send an alert"
          submitLabel="Send alert"
          placeholder="Urgent update for the client…"
          danger
          onClose={close}
          onSubmit={async (body) => {
            const r = await sendAlertAction(clientId, body);
            if (!r.ok) return toast.show(r.error || 'Failed', { variant: 'error' });
            done('Alert delivered.');
          }}
        />
      )}

      {open === 'participant' && (
        <ParticipantModal
          clientId={clientId}
          dealKind={dealType(flavor).side}
          flavor={flavor}
          houses={houses}
          onClose={close}
          onSubmit={async (payload) => {
            const r = await addParticipantAction(clientId, payload);
            if (!r.ok) return toast.show(r.error || 'Failed', { variant: 'error' });
            // Broadcast the new row so ParticipantList patches itself
            // immediately. Realtime + router.refresh() are still wired up
            // as belt-and-suspenders, but this is the source of truth.
            if ((r as any).participant) {
              window.dispatchEvent(
                new CustomEvent('rp:participant:added', {
                  detail: (r as any).participant,
                })
              );
            }
            // Truthful toast - tells the realtor exactly which channel went
            // out (so they don't believe an email was sent when it wasn't)
            // AND prompts them to add a phone if NOTHING went out.
            const n = (r as any).notify || {};
            const sent: string[] = [];
            const failed: string[] = [];
            if (n.sms?.ok) sent.push('Text sent');
            else if (n.sms?.error) failed.push('Text: ' + n.sms.error);
            if (n.email?.ok) sent.push('Email sent');
            else if (n.email?.error) failed.push('Email: ' + n.email.error);

            // If we had no channel to send via, say so explicitly.
            // (e.g. realtor entered only a name, no phone, no email - the
            // participant is added but they won't hear about it yet.)
            const hadContact = Boolean(payload.email || payload.phone);
            const anySent = sent.length > 0;
            if (!hadContact) {
              // Row was already dispatched above; just toast + close.
              toast.show(
                'Party added - but no phone or email, so no invite was sent. Tap Edit to add one.',
                { variant: 'info' as any }
              );
              close();
              router.refresh();
              return;
            }
            const inviteUrl: string | null = (r as any).invite_url || null;
            if (!anySent && inviteUrl) {
              // Email + SMS didn't go through but we have a magic link
              // ready. Copy it to the clipboard and tell the realtor to
              // paste it into iMessage / WhatsApp / their own email so
              // the recipient still gets it. Works zero-setup.
              try {
                await navigator.clipboard.writeText(inviteUrl);
                toast.show(
                  'Party added. Invite link copied to your clipboard - paste it into a text or email to send it.',
                  { variant: 'success' }
                );
              } catch {
                toast.show(
                  'Party added. Couldn’t auto-copy the invite link - open the Edit pane to grab it.',
                  { variant: 'info' as any }
                );
              }
              close();
              router.refresh();
              return;
            }
            if (!anySent) {
              toast.show(
                'Party added, but invite did not send: ' + failed.join(', '),
                { variant: 'error' }
              );
            } else {
              done('Party added to deal - ' + sent.join(' · ') + '.');
            }
          }}
        />
      )}

      {open === 'mass_invite' && (
        <MassInviteModal
          flavor={flavor}
          onClose={close}
          onSubmitRows={async (rows) => {
            const r = await massAddPartiesAction(clientId, { rows });
            if (!r.ok) return toast.show(r.error || 'Failed', { variant: 'error' });
            done(
              'Added ' +
                (r as any).added +
                ' parties' +
                ((r as any).failed
                  ? ' (' + (r as any).failed + ' failed)'
                  : '') +
                '.'
            );
          }}
        />
      )}

      {open === 'new_deal' && (
        <NewDealModal
          flavor={flavor}
          onClose={close}
          onSubmit={async (payload) => {
            const r = await createNewDealAction(clientId, payload as any);
            if (!r.ok)
              return toast.show(r.error || 'Failed', { variant: 'error' });
            // Jump to the new deal workspace directly.
            if ((r as any).dealId) {
              toast.show('New deal started.', { variant: 'success' });
              close();
              router.push('/dashboard/deals/' + (r as any).dealId);
              return;
            }
            done('New deal started.');
          }}
        />
      )}

      {open === 'under_contract' && (
        <UnderContractModal
          houses={houses}
          flavor={flavor}
          currentDeposit={
            dealType(flavor).lease ? financials.security_deposit ?? null : financials.earnest_money
          }
          currentLeaseStart={financials.lease_start ?? null}
          onClose={close}
          onSubmit={async (payload) => {
            const r = await goUnderContractAction(clientId, payload);
            if (!r.ok) return toast.show(r.error || 'Failed', { variant: 'error' });
            done(contractStepFor(flavor).doneToast);
          }}
        />
      )}

      {open === 'deal_type' && (
        <DealTypeModal
          initial={{
            kind: dealType(flavor).side,
            transaction_type: dealType(flavor).lease ? 'lease' : 'sale',
            property_class: dealType(flavor).commercial ? 'commercial' : 'residential',
            property_type: (deal as any)?.property_type ?? null,
          }}
          onClose={close}
          onSubmit={async (v) => {
            const r = await updateDealTypeAction(clientId, v);
            if (!r.ok) return toast.show(r.error || 'Failed', { variant: 'error' });
            done('Deal type updated.');
          }}
        />
      )}
    </>
  );
}

// -- Action card -----------------------------------------------------------

type Tone =
  | 'blue'
  | 'indigo'
  | 'emerald'
  | 'amber'
  | 'violet'
  | 'orange'
  | 'slate'
  | 'sky'
  | 'rose';

// Flat-ink design: action tiles share ONE calm, neutral look instead of a
// rainbow of per-tile colors. Emphasis comes from a single accent tone (the
// primary/destructive "Go under contract") - everything else is monochrome
// ink, which reads as clean and professional rather than busy.
const ACCENT_TONES: ReadonlySet<Tone> = new Set(['rose']);


// -- Modal shell ----------------------------------------------------------

function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  // Close on Escape - modals were mouse-only before.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  // PORTAL to <body>: rendered in place, `fixed` was being trapped by
  // transformed/filtered ancestors (hover translate cards, backdrop-blur),
  // so the overlay appeared at the card's position - often below the fold -
  // instead of pinned to the viewport.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink-900/40 p-0 backdrop-blur-sm animate-fade-in sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-white shadow-soft-xl sm:rounded-2xl animate-slide-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-ink-100 px-5 py-3.5">
          <h3 className="text-base font-bold tracking-tight text-ink-900">
            {title}
          </h3>
          <button
            onClick={onClose}
            className="-mr-1.5 rounded-lg p-1.5 text-ink-400 transition hover:bg-ink-100 hover:text-ink-700"
            aria-label="Close"
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>,
    document.body
  );
}

function PrimaryButton({
  pending,
  disabled,
  onClick,
  children,
  variant,
}: {
  pending: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
  variant?: 'danger';
}) {
  return (
    <button
      type="button"
      disabled={pending || disabled}
      onClick={onClick}
      className={
        'mt-5 inline-flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold text-white shadow-soft-sm transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 ' +
        (variant === 'danger'
          ? 'bg-rose-600 hover:bg-rose-700'
          : 'bg-ink-900 hover:bg-ink-700')
      }
    >
      {pending && <Spinner />}
      <span>{pending ? 'Working…' : children}</span>
    </button>
  );
}

/** Reusable inline spinner that matches the button text color. */
function Spinner({ className }: { className?: string }) {
  return (
    <svg
      className={'animate-spin h-4 w-4 ' + (className || '')}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      aria-hidden
    >
      <circle cx="12" cy="12" r="9" strokeOpacity="0.25" />
      <path d="M21 12a9 9 0 0 0-9-9" strokeLinecap="round" />
    </svg>
  );
}

function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="block text-sm">
      <span className="block text-[13px] font-medium text-ink-500">{label}</span>
      <div className="mt-1.5">{children}</div>
      {hint && <p className="mt-1 text-[11px] text-ink-400">{hint}</p>}
    </label>
  );
}

const inputCls =
  'w-full rounded-lg border border-ink-300 bg-white px-3 py-2 text-sm shadow-soft-xs transition placeholder:text-ink-400 focus:border-ink-900 focus:outline-none focus:ring-2 focus:ring-ink-900/10';

// -- Specific modals ------------------------------------------------------

function PhaseModal({
  currentPhase,
  flavor,
  houses,
  currentClosingAmount,
  currentLeaseRate,
  currentLeaseBasis,
  currentLeaseStart,
  currentOffer,
  currentCounter,
  onUnderContract,
  onClose,
  onSubmit,
}: {
  currentPhase: string;
  flavor: DealFlavor;
  houses?: Array<{ id: string; address: string }>;
  currentClosingAmount?: number | null;
  currentLeaseRate?: number | null;
  currentLeaseBasis?: string | null;
  currentLeaseStart?: string | null;
  currentOffer?: number | null;
  currentCounter?: number | null;
  onUnderContract: () => void;
  onClose: () => void;
  onSubmit: (
    phase: string,
    extras?: {
      offer_amount?: number | null;
      counter_offer_amount?: number | null;
      closing_amount?: number | null;
      closing_date?: string | null;
      closed_message?: string | null;
      offer_house_id?: string | null;
      lease_rate?: number | null;
      lease_rate_basis?: string | null;
      lease_start?: string | null;
    }
  ) => Promise<void>;
}) {
  const houseList = houses || [];
  const t = dealType(flavor);
  const terms = dealTerms(flavor);
  const isLease = t.lease;
  const [phase, setPhase] = useState(currentPhase);
  // Phase-specific extras. We only read out the field(s) relevant to the
  // chosen phase when we submit - keeping them all in state lets the user
  // freely toggle between phases without losing typed values.
  const [offer, setOffer] = useState('');
  const [offerHouseId, setOfferHouseId] = useState<string>(
    houseList.length === 1 ? houseList[0].id : ''
  );
  const [counter, setCounter] = useState('');
  const [closingDate, setClosingDate] = useState('');
  const [closingAmount, setClosingAmount] = useState('');
  const [closedMsg, setClosedMsg] = useState('');
  // Leases: rent (in the deal's basis), its basis, and the start date.
  const [basis, setBasis] = useState<string>(currentLeaseBasis || defaultRentBasis(flavor));
  const [rent, setRent] = useState('');
  const [leaseStart, setLeaseStart] = useState(currentLeaseStart || '');
  const [pending, start] = useTransition();

  const changed = phase !== currentPhase;
  const isUnderContract = phase === 'under_contract';
  const label = (p: string) => phaseLabelFor(p, flavor);

  // NEVER ask for a number the deal already knows. When making an offer,
  // the chosen property's list price (or asking rent) is the obvious
  // starting point; when closing, the latest agreed number is. Prefill only
  // into EMPTY fields so nothing typed is overwritten.
  const supabasePrefill = getSupabaseBrowserClient();
  useEffect(() => {
    let alive = true;
    (async () => {
      if (phase !== 'offer_made' || !offerHouseId || offer) return;
      const { data } = await supabasePrefill
        .from('houses')
        .select('list_price, lease_rate, lease_rate_basis')
        .eq('id', offerHouseId)
        .maybeSingle();
      if (!alive || !data || offer) return;
      const h = data as any;
      if (isLease) {
        if (h.lease_rate != null) {
          setOffer(String(h.lease_rate));
          if (h.lease_rate_basis) setBasis(h.lease_rate_basis);
        }
      } else if (h.list_price != null) {
        setOffer(String(h.list_price));
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, offerHouseId]);
  useEffect(() => {
    if (phase !== 'closing' && phase !== 'closed') return;
    if (isLease) {
      if (!rent) {
        const known = currentLeaseRate ?? currentCounter ?? currentOffer;
        if (known != null && known > 0) setRent(String(known));
      }
    } else if (!closingAmount && currentClosingAmount != null && currentClosingAmount > 0) {
      setClosingAmount(String(currentClosingAmount));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  function buildExtras() {
    const leaseBits = isLease ? { lease_rate_basis: basis } : {};
    if (phase === 'offer_made')
      return {
        offer_amount: offer ? Number(offer) : null,
        offer_house_id: offerHouseId || null,
        ...leaseBits,
      };
    if (phase === 'counter_offer')
      return { counter_offer_amount: counter ? Number(counter) : null, ...leaseBits };
    if (phase === 'closing')
      return isLease
        ? {
            closing_date: closingDate || null,
            lease_rate: rent ? Number(rent) : null,
            lease_start: leaseStart || null,
            ...leaseBits,
          }
        : {
            closing_date: closingDate || null,
            closing_amount: closingAmount ? Number(closingAmount) : null,
          };
    if (phase === 'closed')
      return isLease
        ? {
            lease_rate: rent ? Number(rent) : null,
            closed_message: closedMsg.trim() || null,
            ...leaseBits,
          }
        : {
            closing_amount: closingAmount ? Number(closingAmount) : null,
            closed_message: closedMsg.trim() || null,
          };
    return undefined;
  }

  // Mirror the server-side required-info rules (lib/phaseRules) so we
  // disable the button before the round-trip. `searching` needs nothing.
  let blocked = false;
  if (changed) {
    if (phase === 'offer_made') blocked = !offer || !offerHouseId;
    else if (phase === 'counter_offer') blocked = !counter;
    else if (phase === 'closing')
      blocked = isLease ? !closingDate || !(rent || (currentLeaseRate ?? 0) > 0) : !closingDate || !closingAmount;
    else if (phase === 'closed')
      blocked = isLease
        ? !rent && !((currentLeaseRate ?? 0) > 0)
        : !closingAmount && (currentClosingAmount == null || currentClosingAmount <= 0);
  }

  const basisSelect = (
    <select className={inputCls} value={basis} onChange={(e) => setBasis(e.target.value)} aria-label="Rent is quoted">
      {RENT_BASES.map((b) => (
        <option key={b.id} value={b.id}>
          {b.label}
        </option>
      ))}
    </select>
  );
  const moneyHint = isLease ? `Rent ${RENT_BASES.find((b) => b.id === basis)?.label || ''}.` : undefined;

  return (
    <Modal title="Update deal phase" onClose={onClose}>
      <div className="space-y-2">
        {PHASES.map((p) => {
          const selected = phase === p.id;
          return (
            <label
              key={p.id}
              className={
                'flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5 text-sm transition ' +
                (selected
                  ? 'border-ink-900 bg-ink-50 ring-1 ring-ink-900'
                  : 'border-ink-200 hover:bg-ink-50')
              }
            >
              <input
                type="radio"
                name="phase"
                className="accent-ink-900"
                value={p.id}
                checked={selected}
                onChange={() => setPhase(p.id)}
              />
              <span className="font-medium text-ink-800">{label(p.id)}</span>
              {p.id === currentPhase && (
                <span className="ml-auto text-xs font-medium text-ink-500">
                  Current
                </span>
              )}
            </label>
          );
        })}
      </div>

      {/* Phase-specific REQUIRED fields. Each target phase surfaces exactly the
          info that phase needs; the server re-validates before writing. */}
      {phase === 'offer_made' && changed && (
        <div className="mt-4 space-y-3 rounded-lg border border-amber-200 bg-amber-50/60 p-3">
          {isLease ? (
            <div className="grid grid-cols-2 gap-3">
              <Field label="Proposed rent - required" hint="Goes on the deal and into the update everyone receives.">
                <input
                  type="number"
                  step="0.01"
                  className={inputCls}
                  value={offer}
                  onChange={(e) => setOffer(e.target.value)}
                  placeholder={t.commercial ? '28.50' : '2400'}
                  autoFocus
                />
              </Field>
              <Field label="Quoted">{basisSelect}</Field>
            </div>
          ) : (
            <Field
              label={(t.commercial ? 'LOI price' : 'Offer amount') + ' (USD) - required'}
              hint="Goes on the deal record and into the update everyone receives."
            >
              <input
                type="number"
                className={inputCls}
                value={offer}
                onChange={(e) => setOffer(e.target.value)}
                placeholder="425000"
                autoFocus
              />
            </Field>
          )}
          <Field
            label={`Which ${terms.property} is the ${terms.offer} for? - required`}
            hint={
              houseList.length === 0
                ? `Add a ${terms.property} to this deal first, then move to ${label('offer_made')}.`
                : `This becomes the deal’s ${terms.agreedLabel.toLowerCase()}.`
            }
          >
            <select
              className={inputCls}
              value={offerHouseId}
              onChange={(e) => setOfferHouseId(e.target.value)}
            >
              <option value="">Select a {terms.property}…</option>
              {houseList.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.address}
                </option>
              ))}
            </select>
          </Field>
        </div>
      )}
      {phase === 'counter_offer' && changed && (
        <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50/60 p-3">
          {isLease ? (
            <div className="grid grid-cols-2 gap-3">
              <Field label="Counter rent - required">
                <input
                  type="number"
                  step="0.01"
                  className={inputCls}
                  value={counter}
                  onChange={(e) => setCounter(e.target.value)}
                  placeholder={t.commercial ? '29.00' : '2450'}
                  autoFocus
                />
              </Field>
              <Field label="Quoted">{basisSelect}</Field>
            </div>
          ) : (
            <Field label="Counter offer amount (USD) - required">
              <input
                type="number"
                className={inputCls}
                value={counter}
                onChange={(e) => setCounter(e.target.value)}
                placeholder="430000"
                autoFocus
              />
            </Field>
          )}
        </div>
      )}
      {isUnderContract && changed && (
        <div className="mt-4 rounded-lg border border-blue-200 bg-blue-50/60 p-3 text-xs">
          <p className="text-[11px] text-blue-900">
            {label('under_contract')} is handled by the full{' '}
            <strong>{terms.contractAction}</strong> flow - it captures the {terms.property}, the key
            dates, the {isLease ? 'lease documents' : 'contract'}, and the {terms.otherRole.toLowerCase()}, then emails everyone.
          </p>
          <button
            type="button"
            onClick={onUnderContract}
            className="mt-3 inline-flex w-full items-center justify-center rounded-lg bg-ink-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-ink-700"
          >
            Open “{terms.contractAction}”
          </button>
        </div>
      )}
      {phase === 'closing' && changed && (
        isLease ? (
          <div className="mt-4 space-y-3 rounded-lg border border-blue-200 bg-blue-50/60 p-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Lease signing date - required" hint="Added to the deal's key dates.">
                <input
                  type="date"
                  className={inputCls}
                  value={closingDate}
                  onChange={(e) => setClosingDate(e.target.value)}
                  autoFocus
                />
              </Field>
              <Field label={(t.commercial ? 'Commencement' : 'Move-in') + ' (optional)'}>
                <input
                  type="date"
                  className={inputCls}
                  value={leaseStart}
                  onChange={(e) => setLeaseStart(e.target.value)}
                />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Agreed rent - required" hint={moneyHint}>
                <input
                  type="number"
                  step="0.01"
                  className={inputCls}
                  value={rent}
                  onChange={(e) => setRent(e.target.value)}
                  placeholder={currentLeaseRate != null ? String(currentLeaseRate) : t.commercial ? '28.50' : '2400'}
                />
              </Field>
              <Field label="Quoted">{basisSelect}</Field>
            </div>
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-2 gap-3 rounded-lg border border-blue-200 bg-blue-50/60 p-3">
            <Field
              label="Closing date - required"
              hint="Added as an Important Date for the deal."
            >
              <input
                type="date"
                className={inputCls}
                value={closingDate}
                onChange={(e) => setClosingDate(e.target.value)}
                autoFocus
              />
            </Field>
            <Field label="Closing amount (USD) - required">
              <input
                type="number"
                className={inputCls}
                value={closingAmount}
                onChange={(e) => setClosingAmount(e.target.value)}
                placeholder="485000"
              />
            </Field>
          </div>
        )
      )}
      {phase === 'closed' && changed && (
        <div className="mt-4 space-y-3 rounded-lg border border-emerald-200 bg-emerald-50/60 p-3">
          {isLease ? (
            <div className="grid grid-cols-2 gap-3">
              <Field
                label="Agreed rent - required"
                hint={
                  currentLeaseRate != null && currentLeaseRate > 0
                    ? 'Leave blank to keep the rent already on the deal.'
                    : moneyHint
                }
              >
                <input
                  type="number"
                  step="0.01"
                  className={inputCls}
                  value={rent}
                  onChange={(e) => setRent(e.target.value)}
                  placeholder={currentLeaseRate != null ? String(currentLeaseRate) : t.commercial ? '28.50' : '2400'}
                />
              </Field>
              <Field label="Quoted">{basisSelect}</Field>
            </div>
          ) : (
            <Field
              label="Final closing amount (USD) - required"
              hint={
                currentClosingAmount != null && currentClosingAmount > 0
                  ? 'Leave blank to keep the amount already on the deal.'
                  : 'The final sale price the deal closed at.'
              }
            >
              <input
                type="number"
                className={inputCls}
                value={closingAmount}
                onChange={(e) => setClosingAmount(e.target.value)}
                placeholder={
                  currentClosingAmount != null && currentClosingAmount > 0
                    ? String(currentClosingAmount)
                    : '485000'
                }
              />
            </Field>
          )}
          <Field
            label={(isLease ? 'Wrap-up message' : 'Closing wrap-up message') + ' (optional)'}
            hint="Sent to everyone on the deal - client, co-realtor, attorney, lender, etc."
          >
            <textarea
              rows={4}
              className={inputCls}
              value={closedMsg}
              onChange={(e) => setClosedMsg(e.target.value)}
              placeholder={
                isLease
                  ? 'Congrats on the new lease! It has been a pleasure…'
                  : "Congrats again on closing 123 Main St! It's been a pleasure…"
              }
            />
          </Field>
        </div>
      )}

      {!isUnderContract && (
        <PrimaryButton
          pending={pending}
          disabled={blocked}
          onClick={() => start(() => onSubmit(phase, buildExtras() as any))}
        >
          {phase === currentPhase ? 'Already on this phase' : 'Save phase'}
        </PrimaryButton>
      )}
    </Modal>
  );
}

/** The fields a property form shows for this kind of deal and property type. */
function houseFieldPlan(flavor: DealFlavor, propertyType: string | null | undefined) {
  const t = dealType(flavor);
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

export type HousePayload = {
  address: string;
  list_price?: number | null;
  listing_url?: string | null;
  photo_url?: string | null;
  notes?: string | null;
  bedrooms?: number | null;
  bathrooms?: number | null;
  square_feet?: number | null;
  mls_number?: string | null;
  listing_status?: string | null;
  listed_at?: string | null;
  seller_realtor_name?: string | null;
  seller_realtor_email?: string | null;
  seller_realtor_firm?: string | null;
  year_built?: number | null;
  lot_acres?: number | null;
  annual_taxes?: number | null;
  hoa_fee?: number | null;
  hoa_frequency?: string | null;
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

const str = (v: unknown) => (v === null || v === undefined ? '' : String(v));
const numOrNull = (v: string) => (v.trim() === '' ? null : Number(v));

export function HouseModal({
  firmId,
  flavor = null,
  isListing = false,
  initial,
  onClose,
  onSubmit,
}: {
  firmId: string;
  /** The deal (kind + transaction_type + property_class). */
  flavor?: DealFlavor;
  /** Seller/landlord deal: this is the client's own listing. */
  isListing?: boolean;
  /** Edit mode: the property's current values. */
  initial?: Record<string, any> | null;
  onClose: () => void;
  onSubmit: (payload: HousePayload) => Promise<void>;
}) {
  const t = dealType(flavor);
  const terms = dealTerms(flavor);
  const editing = !!initial;
  const [address, setAddress] = useState(str(initial?.address));
  const [listPrice, setListPrice] = useState(str(initial?.list_price));
  const [listingUrl, setListingUrl] = useState(str(initial?.listing_url));
  const [photoUrl, setPhotoUrl] = useState(str(initial?.photo_url));
  const [notes, setNotes] = useState(str(initial?.notes));
  const [bedrooms, setBedrooms] = useState(str(initial?.bedrooms));
  const [bathrooms, setBathrooms] = useState(str(initial?.bathrooms));
  const [sqft, setSqft] = useState(str(initial?.square_feet));
  // Commercial facts and asking rent (migration 0076).
  const [propertyType, setPropertyType] = useState(str(initial?.property_type ?? (flavor as any)?.property_type));
  const [units, setUnits] = useState(str(initial?.units));
  const [buildingClass, setBuildingClass] = useState(str(initial?.building_class));
  const [zoning, setZoning] = useState(str(initial?.zoning));
  const [noi, setNoi] = useState(str(initial?.noi));
  const [capRate, setCapRate] = useState(str(initial?.cap_rate));
  const [occupancy, setOccupancy] = useState(str(initial?.occupancy_pct));
  const [rent, setRent] = useState(str(initial?.lease_rate));
  const [rentBasis, setRentBasis] = useState(str(initial?.lease_rate_basis) || defaultRentBasis(flavor));
  const [leaseType, setLeaseType] = useState(str(initial?.lease_type));
  const [opex, setOpex] = useState(str(initial?.opex_psf));
  const [parking, setParking] = useState(str(initial?.parking_spaces));
  const [clearHeight, setClearHeight] = useState(str(initial?.clear_height_ft));
  const [docks, setDocks] = useState(str(initial?.loading_docks));
  const [yearBuilt, setYearBuilt] = useState(str(initial?.year_built));
  const [lotAcres, setLotAcres] = useState(str(initial?.lot_acres));
  const [pending, start] = useTransition();
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  // FMLS autofill: type the listing number once, every field fills itself and
  // the listing-agent facts ride along invisibly into the house record.
  const [fmlsNum, setFmlsNum] = useState('');
  const [fmlsBusy, setFmlsBusy] = useState(false);
  const [fmlsMeta, setFmlsMeta] = useState<{
    mls_number: string;
    listing_status: string | null;
    listed_at: string | null;
    seller_realtor_name: string | null;
    seller_realtor_email: string | null;
    seller_realtor_firm: string | null;
    year_built: number | null;
    lot_acres: number | null;
    annual_taxes: number | null;
    hoa_fee: number | null;
    hoa_frequency: string | null;
  } | null>(null);
  const toast = useToast();
  const supabase = getSupabaseBrowserClient();
  const plan = houseFieldPlan(flavor, propertyType);
  const types = t.commercial ? COMMERCIAL_PROPERTY_TYPES : RESIDENTIAL_PROPERTY_TYPES;

  async function fillFromFmls() {
    if (!fmlsNum.trim()) return;
    setFmlsBusy(true);
    try {
      const r = await fetch(
        '/api/fmls/lookup?mls=' + encodeURIComponent(fmlsNum.trim()),
        { cache: 'no-store' }
      );
      const json = await r.json().catch(() => ({}));
      if (!r.ok || !json?.ok) {
        toast.show(json?.error || 'FMLS lookup failed.', { variant: 'error' });
        return;
      }
      const h = json.house;
      setAddress(h.address || '');
      if (h.list_price != null) setListPrice(String(h.list_price));
      if (h.bedrooms != null) setBedrooms(String(h.bedrooms));
      if (h.bathrooms != null) setBathrooms(String(h.bathrooms));
      if (h.square_feet != null) setSqft(String(h.square_feet));
      if (h.photo_url) setPhotoUrl(h.photo_url);
      if (h.notes) setNotes(h.notes);
      if (h.lease_rate != null) setRent(String(h.lease_rate));
      if (h.lease_rate_basis) setRentBasis(h.lease_rate_basis);
      if (h.property_type && types.some((x) => x.id === h.property_type)) setPropertyType(h.property_type);
      if (h.year_built != null) setYearBuilt(String(h.year_built));
      if (h.lot_acres != null) setLotAcres(String(h.lot_acres));
      setFmlsMeta({
        mls_number: h.mls_number,
        listing_status: h.listing_status ?? null,
        listed_at: h.listed_at ?? null,
        seller_realtor_name: h.seller_realtor_name ?? null,
        seller_realtor_email: h.seller_realtor_email ?? null,
        seller_realtor_firm: h.seller_realtor_firm ?? null,
        year_built: h.year_built ?? null,
        lot_acres: h.lot_acres ?? null,
        annual_taxes: h.annual_taxes ?? null,
        hoa_fee: h.hoa_fee ?? null,
        hoa_frequency: h.hoa_frequency ?? null,
      });
      toast.show(
        `Filled from FMLS# ${h.mls_number}` +
          (json.source === 'mock' ? ' (sample data)' : ''),
        { variant: 'success' }
      );
    } finally {
      setFmlsBusy(false);
    }
  }

  async function uploadPhotoFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    try {
      const path = `${firmId}/houses/${Date.now()}-${file.name}`;
      const { error: upErr } = await supabase.storage
        .from('house-photos')
        .upload(path, file, { upsert: false });
      if (upErr) {
        toast.show('Photo upload failed: ' + upErr.message, { variant: 'error' });
        return;
      }
      const { data: pub } = supabase.storage.from('house-photos').getPublicUrl(path);
      if (pub?.publicUrl) setPhotoUrl(pub.publicUrl);
    } finally {
      setUploadingPhoto(false);
    }
  }

  function buildPayload(): HousePayload {
    // Only the fields this form shows are sent from state; FMLS facts that
    // have no input here ride along from the lookup.
    const visible: HousePayload = {
      address: address.trim(),
      listing_url: listingUrl.trim() || null,
      photo_url: photoUrl.trim() || null,
      notes: notes.trim() || null,
      square_feet: numOrNull(sqft),
    };
    if (plan.listPrice) visible.list_price = numOrNull(listPrice);
    if (plan.beds) {
      visible.bedrooms = numOrNull(bedrooms);
      visible.bathrooms = numOrNull(bathrooms);
    }
    visible.property_type = propertyType || null;
    if (plan.rent) {
      visible.lease_rate = numOrNull(rent);
      visible.lease_rate_basis = rent.trim() ? rentBasis : null;
    }
    if (plan.leaseType) visible.lease_type = leaseType || null;
    if (plan.opex) visible.opex_psf = numOrNull(opex);
    if (plan.units) visible.units = numOrNull(units);
    if (plan.buildingClass) visible.building_class = buildingClass.trim() || null;
    if (plan.zoning) visible.zoning = zoning.trim() || null;
    if (plan.industrial) {
      visible.clear_height_ft = numOrNull(clearHeight);
      visible.loading_docks = numOrNull(docks);
    }
    if (plan.parking) visible.parking_spaces = numOrNull(parking);
    if (plan.income) {
      visible.noi = numOrNull(noi);
      visible.cap_rate = numOrNull(capRate);
      visible.occupancy_pct = numOrNull(occupancy);
    }
    if (plan.yearLot) {
      visible.year_built = numOrNull(yearBuilt);
      visible.lot_acres = numOrNull(lotAcres);
    }
    return { ...(fmlsMeta ?? {}), ...visible };
  }

  const title = editing
    ? 'Edit ' + (isListing ? 'listing' : terms.property)
    : isListing
      ? 'Add your listing'
      : t.key === 'res_sale'
        ? 'Add a home'
        : 'Add a ' + terms.property;

  return (
    <Modal title={title} onClose={onClose}>
      <div className="space-y-4">
        {!editing && (
          <Field
            label="FMLS number"
            hint="Enter the listing number and every field below fills itself"
          >
            <div className="flex gap-2">
              <input
                className={inputCls}
                value={fmlsNum}
                onChange={(e) => setFmlsNum(e.target.value)}
                placeholder="7412345"
                inputMode="numeric"
              />
              <button
                type="button"
                onClick={fillFromFmls}
                disabled={fmlsBusy || !fmlsNum.trim()}
                className="shrink-0 rounded-lg bg-ink-900 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-ink-800 disabled:opacity-50"
              >
                {fmlsBusy ? 'Looking up…' : 'Auto-fill'}
              </button>
            </div>
            {fmlsMeta && (
              <p className="mt-1.5 text-xs text-ink-500">
                FMLS# {fmlsMeta.mls_number}
                {fmlsMeta.listing_status ? ` · ${fmlsMeta.listing_status}` : ''}
                {fmlsMeta.seller_realtor_name
                  ? ` · Listed by ${fmlsMeta.seller_realtor_name}${fmlsMeta.seller_realtor_firm ? `, ${fmlsMeta.seller_realtor_firm}` : ''}`
                  : ''}
                {[
                  fmlsMeta.year_built ? `Built ${fmlsMeta.year_built}` : null,
                  fmlsMeta.lot_acres != null ? `${fmlsMeta.lot_acres} acres` : null,
                  fmlsMeta.annual_taxes != null
                    ? `Taxes $${Number(fmlsMeta.annual_taxes).toLocaleString()}/yr`
                    : null,
                  fmlsMeta.hoa_fee != null
                    ? `HOA $${Number(fmlsMeta.hoa_fee).toLocaleString()}${fmlsMeta.hoa_frequency ? `/${fmlsMeta.hoa_frequency.toLowerCase()}` : ''}`
                    : null,
                ]
                  .filter(Boolean)
                  .map((s) => ` · ${s}`)
                  .join('')}
              </p>
            )}
          </Field>
        )}
        <Field label="Address">
          <input
            className={inputCls}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder={t.commercial && t.lease ? '200 Peachtree St NE, Suite 1400, Atlanta GA' : '123 Main St, Atlanta GA'}
          />
        </Field>
        {t.commercial && (
          <Field label="Property type">
            <select className={inputCls} value={propertyType} onChange={(e) => setPropertyType(e.target.value)}>
              <option value="">Choose a type…</option>
              {types.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.label}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Listing URL" hint="Optional - paste the listing link (Zillow, Redfin, LoopNet, Crexi, the MLS)">
          <input
            className={inputCls}
            value={listingUrl}
            onChange={(e) => setListingUrl(e.target.value)}
            placeholder="https://…"
          />
        </Field>
        <Field label="Photo">
          <div className="flex items-center gap-3">
            {photoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={photoUrl}
                alt="property"
                className="h-16 w-20 rounded-lg object-cover ring-1 ring-ink-200"
              />
            ) : (
              <div className="flex h-16 w-20 items-center justify-center rounded-lg border border-dashed border-ink-300 bg-ink-50 text-[10px] text-ink-400">
                No photo
              </div>
            )}
            <label className="cursor-pointer rounded-lg border border-ink-300 bg-white px-3 py-1.5 text-xs font-semibold shadow-sm transition hover:bg-ink-50">
              {uploadingPhoto ? 'Uploading…' : photoUrl ? 'Replace photo' : 'Upload photo'}
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={uploadPhotoFile}
                disabled={uploadingPhoto}
              />
            </label>
          </div>
          <input
            type="url"
            className={inputCls + ' mt-2 text-xs'}
            value={photoUrl}
            onChange={(e) => setPhotoUrl(e.target.value)}
            placeholder="…or paste a photo URL"
          />
        </Field>
        {plan.beds ? (
          <div className="grid grid-cols-3 gap-2">
            <Field label="Beds">
              <input type="number" className={inputCls} value={bedrooms} onChange={(e) => setBedrooms(e.target.value)} placeholder="3" />
            </Field>
            <Field label="Baths">
              <input type="number" step="0.5" className={inputCls} value={bathrooms} onChange={(e) => setBathrooms(e.target.value)} placeholder="2" />
            </Field>
            <Field label="Sq ft">
              <input type="number" className={inputCls} value={sqft} onChange={(e) => setSqft(e.target.value)} placeholder="1850" />
            </Field>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <Field label={plan.sqftLabel}>
              <input type="number" className={inputCls} value={sqft} onChange={(e) => setSqft(e.target.value)} placeholder={t.lease ? '4500' : '24000'} />
            </Field>
            {plan.units ? (
              <Field label="Units">
                <input type="number" className={inputCls} value={units} onChange={(e) => setUnits(e.target.value)} placeholder="24" />
              </Field>
            ) : plan.buildingClass ? (
              <Field label="Building class">
                <select className={inputCls} value={buildingClass} onChange={(e) => setBuildingClass(e.target.value)}>
                  <option value="">—</option>
                  <option value="A">Class A</option>
                  <option value="B">Class B</option>
                  <option value="C">Class C</option>
                </select>
              </Field>
            ) : (
              <Field label="Zoning">
                <input className={inputCls} value={zoning} onChange={(e) => setZoning(e.target.value)} placeholder="C-2, M-1…" />
              </Field>
            )}
          </div>
        )}
        {plan.units && plan.buildingClass && (
          <Field label="Building class">
            <select className={inputCls} value={buildingClass} onChange={(e) => setBuildingClass(e.target.value)}>
              <option value="">—</option>
              <option value="A">Class A</option>
              <option value="B">Class B</option>
              <option value="C">Class C</option>
            </select>
          </Field>
        )}
        {plan.zoning && (plan.units || plan.buildingClass) && (
          <Field label="Zoning">
            <input className={inputCls} value={zoning} onChange={(e) => setZoning(e.target.value)} placeholder="C-2, M-1…" />
          </Field>
        )}
        {plan.industrial && (
          <div className="grid grid-cols-2 gap-2">
            <Field label="Clear height (ft)">
              <input type="number" step="0.5" className={inputCls} value={clearHeight} onChange={(e) => setClearHeight(e.target.value)} placeholder="32" />
            </Field>
            <Field label="Loading docks">
              <input type="number" className={inputCls} value={docks} onChange={(e) => setDocks(e.target.value)} placeholder="4" />
            </Field>
          </div>
        )}
        {plan.parking && (
          <Field label="Parking spaces">
            <input type="number" className={inputCls} value={parking} onChange={(e) => setParking(e.target.value)} placeholder="120" />
          </Field>
        )}
        {plan.yearLot && (
          <div className="grid grid-cols-2 gap-2">
            <Field label="Year built">
              <input type="number" className={inputCls} value={yearBuilt} onChange={(e) => setYearBuilt(e.target.value)} placeholder="1998" />
            </Field>
            <Field label="Lot (acres)">
              <input type="number" step="0.01" className={inputCls} value={lotAcres} onChange={(e) => setLotAcres(e.target.value)} placeholder="2.4" />
            </Field>
          </div>
        )}
        {plan.listPrice && (
          <Field label={isListing ? 'List price (USD)' : t.commercial ? 'Asking price (USD)' : 'List price (USD)'}>
            <input type="number" className={inputCls} value={listPrice} onChange={(e) => setListPrice(e.target.value)} />
          </Field>
        )}
        {plan.income && (
          <div className="grid grid-cols-3 gap-2">
            <Field label="NOI (USD/yr)">
              <input type="number" className={inputCls} value={noi} onChange={(e) => setNoi(e.target.value)} placeholder="412000" />
            </Field>
            <Field label="Cap rate (%)">
              <input type="number" step="0.01" className={inputCls} value={capRate} onChange={(e) => setCapRate(e.target.value)} placeholder="6.75" />
            </Field>
            <Field label="Occupancy (%)">
              <input type="number" step="0.1" className={inputCls} value={occupancy} onChange={(e) => setOccupancy(e.target.value)} placeholder="94" />
            </Field>
          </div>
        )}
        {plan.rent && (
          <div className="grid grid-cols-2 gap-2">
            <Field label={isListing ? 'Asking rent' : 'Rent'}>
              <input type="number" step="0.01" className={inputCls} value={rent} onChange={(e) => setRent(e.target.value)} placeholder={t.commercial ? '28.50' : '2400'} />
            </Field>
            <Field label="Quoted">
              <select className={inputCls} value={rentBasis} onChange={(e) => setRentBasis(e.target.value)}>
                {RENT_BASES.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        )}
        {(plan.leaseType || plan.opex) && (
          <div className="grid grid-cols-2 gap-2">
            {plan.leaseType && (
              <Field label="Lease type">
                <select className={inputCls} value={leaseType} onChange={(e) => setLeaseType(e.target.value)}>
                  <option value="">—</option>
                  {LEASE_TYPES.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.label}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            {plan.opex && (
              <Field label="OpEx / CAM ($/SF/yr)">
                <input type="number" step="0.01" className={inputCls} value={opex} onChange={(e) => setOpex(e.target.value)} placeholder="9.75" />
              </Field>
            )}
          </div>
        )}
        <Field label="Notes / description">
          <textarea
            className={inputCls}
            rows={4}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={t.commercial ? 'Highlights, tenancy, terms to flag…' : 'Why is this a fit, what to flag, etc.'}
          />
        </Field>
      </div>
      <PrimaryButton
        pending={pending}
        disabled={!address.trim()}
        onClick={() => start(() => onSubmit(buildPayload()))}
      >
        {editing ? 'Save changes' : isListing ? 'Add listing' : t.key === 'res_sale' ? 'Add home' : 'Add ' + terms.property}
      </PrimaryButton>
    </Modal>
  );
}

function DateModal({
  flavor,
  onClose,
  onSubmit,
}: {
  flavor: DealFlavor;
  onClose: () => void;
  onSubmit: (payload: {
    label: string;
    date: string;
    kind?: string;
    event_time?: string | null;
    location?: string | null;
    things_to_bring?: string | null;
  }) => Promise<void>;
}) {
  const presets = datePresetsFor(flavor);
  const [preset, setPreset] = useState(presets[0]);
  const [customLabel, setCustomLabel] = useState('');
  const [date, setDate] = useState('');
  const [eventTime, setEventTime] = useState('');
  const [location, setLocation] = useState('');
  const [bring, setBring] = useState('');
  const [pending, start] = useTransition();
  return (
    <Modal title="Add an important date" onClose={onClose}>
      <div className="space-y-3">
        <Field label="Type">
          <select
            className={inputCls}
            value={preset}
            onChange={(e) => setPreset(e.target.value)}
          >
            {presets.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </Field>
        {preset === 'Custom' && (
          <Field label="Custom label">
            <input
              className={inputCls}
              value={customLabel}
              onChange={(e) => setCustomLabel(e.target.value)}
              placeholder={dealType(flavor).commercial ? 'e.g. Zoning letter due' : 'e.g. HOA approval deadline'}
            />
          </Field>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Date">
            <input
              type="date"
              className={inputCls}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </Field>
          <Field
            label="Time (optional)"
            hint="If you set a time, it shows up in everyone's calendar export."
          >
            <input
              type="time"
              className={inputCls}
              value={eventTime}
              onChange={(e) => setEventTime(e.target.value)}
            />
          </Field>
        </div>
        <Field
          label="Location (optional)"
          hint="Address, room number, Zoom link - anything participants need to find the event."
        >
          <input
            className={inputCls}
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="123 Main St, Title Co., or https://zoom.us/…"
          />
        </Field>
        <Field
          label="Things to bring (optional)"
          hint={dealType(flavor).lease ? 'Especially useful for lease signing and move-in.' : 'Especially useful for closing day.'}
        >
          <textarea
            className={inputCls}
            rows={2}
            value={bring}
            onChange={(e) => setBring(e.target.value)}
            placeholder={
              dealType(flavor).lease
                ? 'Photo ID, the deposit, proof of insurance…'
                : "Driver's license, certified funds, contract copy…"
            }
          />
        </Field>
      </div>
      <PrimaryButton
        pending={pending}
        disabled={!date || (preset === 'Custom' && !customLabel)}
        onClick={() =>
          start(() =>
            onSubmit({
              label: preset === 'Custom' ? customLabel : preset,
              date,
              event_time: eventTime || null,
              location: location.trim() || null,
              things_to_bring: bring.trim() || null,
              kind:
                preset === 'Closing day'
                  ? 'closing'
                  : preset === 'Appraisal due'
                  ? 'appraisal'
                  : preset === 'Inspection'
                  ? 'inspection'
                  : 'custom',
            })
          )
        }
      >
        Save date
      </PrimaryButton>
    </Modal>
  );
}

function DocusignModal({
  onClose,
  onSubmit,
}: {
  onClose: () => void;
  onSubmit: (url: string) => Promise<void>;
}) {
  const [url, setUrl] = useState('');
  const [pending, start] = useTransition();
  return (
    <Modal title="Link a DocuSign envelope" onClose={onClose}>
      <Field label="Envelope URL" hint="Paste from DocuSign - the link will appear at the top of this client's deal">
        <input
          className={inputCls}
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://app.docusign.com/documents/…"
        />
      </Field>
      <PrimaryButton
        pending={pending}
        disabled={!url}
        onClick={() => start(() => onSubmit(url.trim()))}
      >
        Save envelope
      </PrimaryButton>
    </Modal>
  );
}

function AttorneyModal({
  onClose,
  onSubmit,
}: {
  onClose: () => void;
  onSubmit: (payload: {
    name?: string;
    email?: string;
    phone?: string;
  }) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [pending, start] = useTransition();
  return (
    <Modal title="Add attorney" onClose={onClose}>
      <div className="space-y-3">
        <Field label="Name">
          <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Email - required" hint="How they get access to the deal.">
          <input
            type="email"
            className={inputCls}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
        <Field label="Phone (optional)">
          <input className={inputCls} value={phone} onChange={(e) => setPhone(e.target.value)} />
        </Field>
      </div>
      <PrimaryButton
        pending={pending}
        disabled={!email.trim()}
        onClick={() =>
          start(() =>
            onSubmit({
              name: name.trim() || undefined,
              email: email.trim(),
              phone: phone.trim() || undefined,
            })
          )
        }
      >
        Save attorney
      </PrimaryButton>
    </Modal>
  );
}

function MessageModal({
  title,
  submitLabel,
  placeholder,
  danger,
  onClose,
  onSubmit,
}: {
  title: string;
  submitLabel: string;
  placeholder: string;
  danger?: boolean;
  onClose: () => void;
  onSubmit: (body: string) => Promise<void>;
}) {
  const [body, setBody] = useState('');
  const [pending, start] = useTransition();
  return (
    <Modal title={title} onClose={onClose}>
      <Field label={danger ? 'Alert message' : 'Message'}>
        <textarea
          rows={5}
          className={inputCls}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder={placeholder}
        />
      </Field>
      <PrimaryButton
        pending={pending}
        disabled={!body.trim()}
        variant={danger ? 'danger' : undefined}
        onClick={() => start(() => onSubmit(body))}
      >
        {submitLabel}
      </PrimaryButton>
    </Modal>
  );
}

/** Party roles worded for the deal: tenant/landlord on a lease, commercial helpers. */
function partyRolesFor(flavor: DealFlavor): { id: PartyRole; label: string; helper: string }[] {
  const t = dealType(flavor);
  return [
    {
      id: 'buyer',
      label: t.lease ? 'Tenant' : 'Buyer',
      helper: t.lease
        ? 'Another tenant on the lease (a co-tenant, partner, or guarantor)'
        : 'Second buyer (spouse, partner, co-purchaser)',
    },
    {
      id: 'seller',
      label: t.lease ? 'Landlord' : 'Seller',
      helper: t.lease ? 'The owner leasing the property' : 'For listing-side deals',
    },
    { id: 'co_realtor', label: 'Co-realtor', helper: 'Another agent - your firm or a cross-firm co-op agent' },
    { id: 'attorney', label: 'Attorney', helper: t.lease ? 'Lease counsel' : 'Closing / real-estate counsel' },
    {
      id: 'inspector',
      label: 'Inspector',
      helper: t.commercial ? 'Property condition or environmental inspector' : 'Property inspector',
    },
    { id: 'lender', label: 'Lender', helper: t.commercial ? 'Commercial lender' : 'Mortgage lender' },
    { id: 'mortgage_broker', label: 'Mortgage broker', helper: 'Loan broker' },
    { id: 'appraiser', label: 'Appraiser', helper: t.commercial ? 'Commercial appraiser' : 'Home appraiser' },
    { id: 'title_agent', label: 'Title agent', helper: 'Title insurance / escrow' },
    { id: 'property_manager', label: 'Property manager', helper: 'Manages the property for the owner' },
    {
      id: 'other',
      label: 'Other',
      helper: t.commercial ? 'Surveyor, architect, contractor - anyone else on the deal' : 'Anyone else on the deal',
    },
  ];
}

function ParticipantModal({
  clientId,
  dealKind,
  flavor,
  houses,
  onClose,
  onSubmit,
}: {
  clientId: string;
  dealKind?: string | null;
  flavor: DealFlavor;
  houses?: Array<{ id: string; address: string }>;
  onClose: () => void;
  onSubmit: (payload: {
    role: PartyRole;
    name?: string;
    email?: string;
    phone?: string;
    represents?: 'buyer' | 'seller';
    house_id?: string | null;
    can_view_documents?: boolean;
    can_view_financials?: boolean;
    can_view_messages?: boolean;
    can_view_dates?: boolean;
  }) => Promise<void>;
}) {
  const PARTY_ROLES = partyRolesFor(flavor);
  const terms = dealTerms(flavor);
  const lease = dealType(flavor).lease;
  const [houseId, setHouseId] = useState<string>('');
  const [tab, setTab] = useState<'existing' | 'new'>('existing');
  const [role, setRole] = useState<PartyRole>('buyer');
  // SMART DEFAULT for the co-realtor "Represents" side. A cross-firm co-op
  // agent usually represents the OPPOSITE side from the host firm: if our
  // deal is a buyer search, the added co-realtor is seller-side, and vice
  // versa. For a 'both'/unknown deal we leave it unselected.
  const defaultRepresents: '' | 'buyer' | 'seller' =
    dealKind === 'buyer' ? 'seller' : dealKind === 'seller' ? 'buyer' : '';
  const [represents, setRepresents] = useState<'' | 'buyer' | 'seller'>(
    defaultRepresents
  );
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  // Visibility checkboxes - seeded from the role-based defaults for the initial
  // role ('buyer'). Changing the Role <select> resets these to that role's
  // defaults (the realtor can then override any individual checkbox before
  // submitting).
  const initialPerms = defaultPartyPermissions('buyer');
  const [docs, setDocs] = useState(initialPerms.can_view_documents);
  const [fin, setFin] = useState(initialPerms.can_view_financials);
  const [msgs, setMsgs] = useState(initialPerms.can_view_messages);
  const [dates, setDates] = useState(initialPerms.can_view_dates);
  const [pending, start] = useTransition();

  // Apply role-based default visibility whenever the role changes. Simplest
  // correct behavior: reset all four checkboxes to the new role's defaults.
  // The realtor can still toggle individual boxes afterward.
  function changeRole(next: PartyRole) {
    setRole(next);
    const p = defaultPartyPermissions(next);
    setDocs(p.can_view_documents);
    setFin(p.can_view_financials);
    setMsgs(p.can_view_messages);
    setDates(p.can_view_dates);
  }
  const [people, setPeople] = useState<{
    users: Array<{ id: string; full_name: string | null; email: string; role: string }>;
    externals: Array<{
      email: string;
      name: string | null;
      phone: string | null;
      role: string;
      company: string | null;
      source: 'contact' | 'past_deal';
    }>;
  }>({ users: [], externals: [] });
  const [filter, setFilter] = useState('');

  // Lazy-load the firm people on first mount.
  useEffect(() => {
    let cancelled = false;
    searchFirmPeopleAction(clientId).then((r) => {
      if (cancelled || !r.ok) return;
      setPeople({ users: r.users, externals: r.externals });
    });
    return () => {
      cancelled = true;
    };
  }, [clientId]);

  const q = filter.trim().toLowerCase();
  const filteredUsers = people.users.filter(
    (u) =>
      !q ||
      (u.full_name || '').toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q)
  );
  const filteredExternals = people.externals.filter(
    (e) =>
      !q ||
      (e.name || '').toLowerCase().includes(q) ||
      e.email.toLowerCase().includes(q) ||
      (e.company || '').toLowerCase().includes(q)
  );
  const filteredContacts = filteredExternals.filter(
    (e) => e.source === 'contact'
  );
  const filteredPastDeals = filteredExternals.filter(
    (e) => e.source === 'past_deal'
  );

  return (
    <Modal title="Add a party to this deal" onClose={onClose}>
      <div className="mb-3 flex gap-1 rounded-lg bg-ink-100 p-1">
        <button
          type="button"
          onClick={() => setTab('existing')}
          className={
            'flex-1 rounded-md px-3 py-1.5 text-xs font-semibold transition ' +
            (tab === 'existing'
              ? 'bg-white text-ink-900 shadow-soft-sm'
              : 'text-ink-600 hover:text-ink-900')
          }
        >
          Pick from your people
        </button>
        <button
          type="button"
          onClick={() => setTab('new')}
          className={
            'flex-1 rounded-md px-3 py-1.5 text-xs font-semibold transition ' +
            (tab === 'new'
              ? 'bg-white text-ink-900 shadow-soft-sm'
              : 'text-ink-600 hover:text-ink-900')
          }
        >
          Add someone new
        </button>
      </div>

      {tab === 'existing' ? (
        <div className="space-y-3">
          <Field label="Role">
            <select
              className={inputCls}
              value={role}
              onChange={(e) => changeRole(e.target.value as PartyRole)}
            >
              {PARTY_ROLES.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
          </Field>
          {role === 'co_realtor' && (
            <Field
              label="Represents"
              hint="Which side of the deal this co-realtor is on. Cross-firm co-op agents usually represent the opposite side from you."
            >
              <select
                className={inputCls}
                value={represents}
                onChange={(e) =>
                  setRepresents(e.target.value as '' | 'buyer' | 'seller')
                }
              >
                <option value="">Select a side…</option>
                <option value="buyer">{lease ? 'Tenant' : 'Buyer'}&apos;s side</option>
                <option value="seller">{lease ? 'Landlord' : 'Seller'}&apos;s side</option>
              </select>
            </Field>
          )}
          <Field label="Search clients / staff / past parties">
            <input
              className={inputCls}
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Type a name or email…"
              autoFocus
            />
          </Field>
          <div className="max-h-72 overflow-y-auto rounded-lg border border-ink-200 bg-ink-50/50">
            {filteredUsers.length === 0 && filteredExternals.length === 0 ? (
              <p className="p-4 text-center text-xs italic text-ink-500">
                No people found. Switch to "Add someone new" to invite by email.
              </p>
            ) : (
              <>
                {filteredUsers.length > 0 && (
                  <div className="border-b border-ink-200 bg-ink-100/60 px-3 py-1.5 text-xs font-medium text-ink-500">
                    People in your firm
                  </div>
                )}
                {filteredUsers.map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    disabled={pending}
                    onClick={() =>
                      start(() =>
                        onSubmit({
                          role,
                          name: u.full_name || undefined,
                          email: u.email,
                          represents:
                            role === 'co_realtor' && represents
                              ? represents
                              : undefined,
                          can_view_documents: docs,
                          can_view_financials: fin,
                          can_view_messages: msgs,
                          can_view_dates: dates,
                        })
                      )
                    }
                    className="flex w-full items-center justify-between gap-3 border-b border-ink-100 bg-white px-3 py-2 text-left transition hover:bg-ink-50"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold">
                        {u.full_name || u.email}
                      </div>
                      <div className="truncate text-[11px] text-ink-500">
                        {u.email} · {u.role}
                      </div>
                    </div>
                    <span className="rounded-full bg-ink-900 px-2 py-1 text-xs font-medium text-white">
                      Add
                    </span>
                  </button>
                ))}
                {filteredContacts.length > 0 && (
                  <div className="border-b border-ink-200 bg-ink-100/60 px-3 py-1.5 text-xs font-medium text-ink-500">
                    From your contacts
                  </div>
                )}
                {filteredContacts.map((e) => (
                  <button
                    key={'c:' + e.email}
                    type="button"
                    disabled={pending}
                    onClick={() =>
                      start(() =>
                        onSubmit({
                          role,
                          name: e.name || undefined,
                          email: e.email,
                          phone: e.phone || undefined,
                          represents:
                            role === 'co_realtor' && represents
                              ? represents
                              : undefined,
                          can_view_documents: docs,
                          can_view_financials: fin,
                          can_view_messages: msgs,
                          can_view_dates: dates,
                        })
                      )
                    }
                    className="flex w-full items-center justify-between gap-3 border-b border-ink-100 bg-white px-3 py-2 text-left transition hover:bg-ink-50"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold">
                        {e.name || e.email}
                      </div>
                      <div className="truncate text-[11px] text-ink-500">
                        {e.email}
                        {e.company ? ' · ' + e.company : ''}
                        {' · contact (' + (e.role || 'other') + ')'}
                      </div>
                    </div>
                    <span className="rounded-full bg-ink-900 px-2 py-1 text-xs font-medium text-white">
                      Add
                    </span>
                  </button>
                ))}
                {filteredPastDeals.length > 0 && (
                  <div className="border-b border-ink-200 bg-ink-100/60 px-3 py-1.5 text-xs font-medium text-ink-500">
                    Used on past deals
                  </div>
                )}
                {filteredPastDeals.map((e) => (
                  <button
                    key={'p:' + e.email}
                    type="button"
                    disabled={pending}
                    onClick={() =>
                      start(() =>
                        onSubmit({
                          role,
                          name: e.name || undefined,
                          email: e.email,
                          phone: e.phone || undefined,
                          represents:
                            role === 'co_realtor' && represents
                              ? represents
                              : undefined,
                          can_view_documents: docs,
                          can_view_financials: fin,
                          can_view_messages: msgs,
                          can_view_dates: dates,
                        })
                      )
                    }
                    className="flex w-full items-center justify-between gap-3 border-b border-ink-100 bg-white px-3 py-2 text-left transition hover:bg-ink-50"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold">
                        {e.name || e.email}
                      </div>
                      <div className="truncate text-[11px] text-ink-500">
                        {e.email} · previously {e.role}
                      </div>
                    </div>
                    <span className="rounded-full bg-ink-900 px-2 py-1 text-xs font-medium text-white">
                      Add
                    </span>
                  </button>
                ))}
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-3">
        <Field label="Role">
          <select
            className={inputCls}
            value={role}
            onChange={(e) => changeRole(e.target.value as PartyRole)}
          >
            {PARTY_ROLES.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label}
              </option>
            ))}
          </select>
          <p className="mt-1 text-[11px] text-ink-400">
            {PARTY_ROLES.find((r) => r.id === role)?.helper}
          </p>
        </Field>
        {role === 'co_realtor' && (
          <Field
            label="Represents"
            hint="Which side of the deal this co-realtor is on. Cross-firm co-op agents usually represent the opposite side from you."
          >
            <select
              className={inputCls}
              value={represents}
              onChange={(e) =>
                setRepresents(e.target.value as '' | 'buyer' | 'seller')
              }
            >
              <option value="">Select a side…</option>
              <option value="buyer">{lease ? 'Tenant' : 'Buyer'}&apos;s side</option>
              <option value="seller">{lease ? 'Landlord' : 'Seller'}&apos;s side</option>
            </select>
          </Field>
        )}
        <Field label="Name">
          <input
            className={inputCls}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Full name"
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Email - required" hint="How they get access to the deal.">
            <input
              type="email"
              className={inputCls}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
            />
          </Field>
          <Field
            label="Phone (optional)"
            hint="If given, we'll text them transactional deal updates."
          >
            <input
              type="tel"
              className={inputCls}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="(555) 123-4567"
            />
          </Field>
        </div>
        {phone.trim() && (
          <p className="-mt-1 text-[11px] leading-snug text-ink-500">
            By adding a mobile number you confirm this person agreed to receive
            transactional texts about this deal. Msg &amp; data rates may apply;
            reply STOP to opt out. See our{' '}
            <a
              href="/privacy#sms"
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-2"
            >
              SMS terms
            </a>
            .
          </p>
        )}

        {(role === 'seller' ||
          role === 'buyer' ||
          role === 'co_realtor') &&
          (houses?.length || 0) > 0 && (
            <Field
              label={`Which ${terms.property} is this for? (optional)`}
              hint={`Scopes them to one ${terms.property} - their view shows only that ${terms.property}.`}
            >
              <select
                className={inputCls}
                value={houseId}
                onChange={(e) => setHouseId(e.target.value)}
              >
                <option value="">All {terms.properties} on this deal</option>
                {houses!.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.address}
                  </option>
                ))}
              </select>
            </Field>
          )}

        <fieldset className="rounded-lg border border-ink-200 p-3">
          <legend className="px-2 text-[13px] font-medium text-ink-500">
            What this party can see
          </legend>
          <div className="space-y-1.5">
            <CheckRow label="Important dates" checked={dates} onChange={setDates} />
            <CheckRow label="Documents" checked={docs} onChange={setDocs} />
            <CheckRow label="Financials" checked={fin} onChange={setFin} />
            <CheckRow label="Messages" checked={msgs} onChange={setMsgs} />
          </div>
        </fieldset>
        <PrimaryButton
          pending={pending}
          disabled={!email.trim()}
          onClick={() =>
            start(() =>
              onSubmit({
                role,
                name: name.trim() || undefined,
                email: email.trim() || undefined,
                phone: phone.trim() || undefined,
                represents:
                  role === 'co_realtor' && represents ? represents : undefined,
                house_id: houseId || undefined,
                can_view_documents: docs,
                can_view_financials: fin,
                can_view_messages: msgs,
                can_view_dates: dates,
              })
            )
          }
        >
          Add party
        </PrimaryButton>
        </div>
      )}

      {tab === 'existing' && (
        <fieldset className="mt-3 rounded-lg border border-ink-200 p-3">
          <legend className="px-2 text-xs font-medium text-ink-500">
            What this party can see
          </legend>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
            <CheckRow label="Important dates" checked={dates} onChange={setDates} />
            <CheckRow label="Documents" checked={docs} onChange={setDocs} />
            <CheckRow label="Financials" checked={fin} onChange={setFin} />
            <CheckRow label="Messages" checked={msgs} onChange={setMsgs} />
          </div>
        </fieldset>
      )}
    </Modal>
  );
}

function CheckRow({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-2.5 rounded px-1 py-1 text-sm hover:bg-ink-50">
      <input
        type="checkbox"
        className="h-4 w-4 accent-ink-900"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>{label}</span>
    </label>
  );
}

type ParticipantRow = {
  id: string;
  role: string;
  represents?: 'buyer' | 'seller' | null;
  external_name: string | null;
  external_email: string | null;
  external_phone: string | null;
  can_view_documents: boolean;
  can_view_financials: boolean;
  can_view_messages: boolean;
  can_view_dates: boolean;
  search_id?: string;
};

export function ParticipantList({
  clientId,
  participants,
  searchId,
  flavor,
}: {
  clientId: string;
  participants: ParticipantRow[];
  searchId?: string;
  /** The deal, so buyer/seller read as tenant/landlord on a lease. */
  flavor?: DealFlavor;
}) {
  const toast = useToast();
  const router = useRouter();
  const [removing, start] = useTransition();
  // When set, the Edit Party modal is shown for this participant.
  const [editing, setEditing] = useState<ParticipantRow | null>(null);
  // When set, the private DM thread modal is shown for this participant.
  const [messaging, setMessaging] = useState<ParticipantRow | null>(null);
  // Local mirror so we don't have to wait for router.refresh() to roundtrip.
  // Seeded from the server prop, then kept in sync with realtime INSERT /
  // DELETE events on deal_participants. Whichever side ships data first wins.
  const [live, setLive] = useState<ParticipantRow[]>(participants);

  // ADDITIVE merge of the server prop. We never REMOVE a row from `live`
  // by this path - only an explicit Remove click does that. This matters
  // because Next.js can serve stale `participants` during a router.refresh
  // race, and we don't want a just-added row to flash on then disappear.
  //
  // Order: start from local `cur` (keeps any locally-added rows), then
  // overlay the server prop so server-side field updates (role, visibility
  // flags after Edit) win where ids match.
  useEffect(() => {
    setLive((cur) => {
      const byId = new Map<string, ParticipantRow>();
      for (const p of cur) byId.set(p.id, p);
      for (const p of participants) byId.set(p.id, p);
      return Array.from(byId.values());
    });
  }, [participants]);

  /**
   * Pull the latest deal_participants for this search directly from
   * Supabase via the browser client. RLS makes sure we only see rows
   * we're allowed to. Used as the source-of-truth refresh whenever the
   * modal triggers an add - bypasses any Next.js caching by going straight
   * to the database.
   */
  async function refetchParticipants() {
    if (!searchId) return;
    const sb = getSupabaseBrowserClient();
    const { data, error } = await sb
      .from('deal_participants')
      .select(
        'id, role, represents, external_name, external_email, external_phone, can_view_documents, can_view_financials, can_view_messages, can_view_dates'
      )
      .eq('search_id', searchId)
      .order('role');
    if (error || !data) return;
    // Additive merge - same rules as the prop-effect. NEVER drop rows
    // locally; only the Remove button can do that. This prevents a brief
    // appear-then-vanish if the fresh fetch arrives before RLS has caught
    // up to the just-inserted row (rare but I've watched it happen).
    setLive((cur) => {
      const byId = new Map<string, ParticipantRow>();
      for (const p of cur) byId.set(p.id, p);
      for (const p of data as any[]) byId.set(p.id, p);
      return Array.from(byId.values());
    });
  }

  // Realtime subscription. Listens to inserts/updates/deletes for this
  // deal's participants and patches `live` directly. Means a new party
  // shows up the moment the server INSERT commits - no caching games.
  useEffect(() => {
    if (!searchId) return;
    const sb = getSupabaseBrowserClient();
    const channel = sb
      .channel('deal-participants:' + searchId)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'deal_participants',
          filter: 'search_id=eq.' + searchId,
        },
        (payload) => {
          setLive((cur) => {
            const next = payload.new as ParticipantRow;
            if (cur.some((p) => p.id === next.id)) return cur;
            return [...cur, next];
          });
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'DELETE',
          schema: 'public',
          table: 'deal_participants',
          filter: 'search_id=eq.' + searchId,
        },
        (payload) => {
          const gone = (payload.old as any)?.id as string | undefined;
          if (!gone) return;
          setLive((cur) => cur.filter((p) => p.id !== gone));
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'deal_participants',
          filter: 'search_id=eq.' + searchId,
        },
        (payload) => {
          const updated = payload.new as ParticipantRow;
          setLive((cur) =>
            cur.map((p) => (p.id === updated.id ? { ...p, ...updated } : p))
          );
        }
      )
      .subscribe();
    return () => {
      sb.removeChannel(channel);
    };
  }, [searchId]);

  // Window-event hook for instant local updates from the Add Party modal
  // running on the same page. Realtime is great when the change comes from
  // a DIFFERENT browser session, but for the user adding parties themselves
  // the round-trip through Supabase Realtime is slow + can be lost. We have
  // the row in hand the moment the server action returns - patch directly,
  // then re-fetch from the DB as ground truth.
  useEffect(() => {
    const onAdded = (e: Event) => {
      const detail = (e as CustomEvent).detail as ParticipantRow | undefined;
      if (detail && detail.id) {
        setLive((cur) => {
          if (cur.some((p) => p.id === detail.id)) return cur;
          return [...cur, detail];
        });
      }
      // Always re-pull from the DB after the event so the UI catches up
      // even when the action's return shape changes or the event detail
      // is missing fields. Direct browser → Supabase, no Next cache.
      void refetchParticipants();
    };
    window.addEventListener('rp:participant:added', onAdded);
    return () => window.removeEventListener('rp:participant:added', onAdded);
  }, []);

  if (live.length === 0) {
    return null;
  }
  return (
    <ul className="space-y-1">
      {live.map((p) => {
        const name = p.external_name || p.external_email || '-';
        const role = roleLabelFor(p.role, flavor ?? null);
        const sees = [
          p.can_view_documents && 'documents',
          p.can_view_dates && 'dates',
          p.can_view_financials && 'numbers',
          p.can_view_messages && 'messages',
        ].filter(Boolean) as string[];
        return (
          <li key={p.id} className="group flex items-start gap-3 rounded-xl px-1 py-2">
            <span
              aria-hidden
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ink-100 text-xs font-semibold text-ink-700"
            >
              {(name.replace(/@.*/, '').split(/[\s._-]+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join('') || '?').toUpperCase()}
            </span>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium text-ink-900">{name}</div>
              <div className="text-xs text-ink-500">
                {role}
                {p.represents ? ` · ${sideLabelFor(p.represents, flavor ?? null)}` : ''}
              </div>
              <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs">
                {p.external_email && (
                  <a href={'mailto:' + p.external_email} className="truncate text-ink-600 hover:text-ink-900">
                    {p.external_email}
                  </a>
                )}
                {p.external_phone && (
                  <a href={'tel:' + p.external_phone} className="text-ink-600 hover:text-ink-900">
                    {p.external_phone}
                  </a>
                )}
              </div>
              <div className="mt-0.5 text-[11px] text-ink-400">
                {sees.length === 4 ? 'Sees everything' : sees.length ? 'Sees ' + sees.join(', ') : 'Sees the basics only'}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-0.5 opacity-100 transition sm:opacity-60 sm:group-hover:opacity-100">
              <button
                type="button"
                onClick={() => setMessaging(p)}
                className="rounded-lg p-1.5 text-ink-500 transition hover:bg-ink-100 hover:text-ink-900"
                aria-label={'Message ' + name}
                title="Private message"
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
              </button>
              <button
                type="button"
                onClick={() => setEditing(p)}
                className="rounded-lg p-1.5 text-ink-500 transition hover:bg-ink-100 hover:text-ink-900"
                aria-label={'Edit ' + name}
                title="Edit role and access"
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>
              </button>
              <button
                type="button"
                disabled={removing}
                onClick={() => {
                  if (!confirm('Remove ' + name + ' from this deal?')) return;
                  start(async () => {
                    const r = await removeParticipantAction(clientId, p.id);
                    if (!r.ok) return toast.show(r.error || 'Failed', { variant: 'error' });
                    toast.show('Removed.', { variant: 'success' });
                    setLive((cur) => cur.filter((x) => x.id !== p.id));
                    router.refresh();
                  });
                }}
                className="rounded-lg p-1.5 text-ink-500 transition hover:bg-rose-50 hover:text-rose-600"
                aria-label={'Remove ' + name}
                title="Remove from deal"
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
              </button>
            </div>
          </li>
        );
      })}
      {messaging && (
        <PrivatePartyMessageModal
          clientId={clientId}
          participant={messaging}
          onClose={() => setMessaging(null)}
        />
      )}
      {editing && (
        <EditPartyModal
          participant={editing}
          flavor={flavor ?? null}
          onClose={() => setEditing(null)}
          onSave={async (patch) => {
            const r = await updateParticipantAction(clientId, editing.id, patch);
            if (!r.ok) {
              toast.show(r.error || 'Failed', { variant: 'error' });
              return;
            }
            if ((r as any).participant) {
              // Local-state update so the row reflects the new
              // role/visibility immediately, without waiting for refresh.
              setLive((cur) =>
                cur.map((x) =>
                  x.id === (r as any).participant.id
                    ? { ...x, ...(r as any).participant }
                    : x
                )
              );
            }
            toast.show('Updated.', { variant: 'success' });
            setEditing(null);
            router.refresh();
          }}
        />
      )}
    </ul>
  );
}

/**
 * Inline Edit Party modal. Lets the realtor change role + visibility
 * flags + correct the name/email/phone after the fact. Submitted patch
 * only includes fields the realtor changed, so the server action can
 * NULL-out keys safely with an explicit empty string.
 */
function EditPartyModal({
  participant,
  flavor,
  onClose,
  onSave,
}: {
  participant: ParticipantRow;
  flavor: DealFlavor;
  onClose: () => void;
  onSave: (patch: {
    role?: PartyRole;
    name?: string | null;
    email?: string | null;
    phone?: string | null;
    can_view_documents?: boolean;
    can_view_financials?: boolean;
    can_view_messages?: boolean;
    can_view_dates?: boolean;
  }) => Promise<void>;
}) {
  const PARTY_ROLES = partyRolesFor(flavor);
  const [role, setRole] = useState<PartyRole>(participant.role as PartyRole);
  const [name, setName] = useState(participant.external_name || '');
  const [email, setEmail] = useState(participant.external_email || '');
  const [phone, setPhone] = useState(participant.external_phone || '');
  const [docs, setDocs] = useState(participant.can_view_documents);
  const [fin, setFin] = useState(participant.can_view_financials);
  const [msgs, setMsgs] = useState(participant.can_view_messages);
  const [dates, setDates] = useState(participant.can_view_dates);
  const [pending, start] = useTransition();
  return (
    <Modal title="Edit party" onClose={onClose}>
      <div className="space-y-3">
        <Field label="Role">
          <select
            className={inputCls}
            value={role}
            onChange={(e) => setRole(e.target.value as PartyRole)}
          >
            {PARTY_ROLES.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Name">
          <input
            className={inputCls}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Email - required">
            <input
              type="email"
              className={inputCls}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
            />
          </Field>
          <Field label="Phone (optional)">
            <input
              type="tel"
              className={inputCls}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </Field>
        </div>
        <fieldset className="rounded-lg border border-ink-200 p-3">
          <legend className="px-2 text-xs font-medium text-ink-500">
            What this party can see
          </legend>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
            <CheckRow label="Important dates" checked={dates} onChange={setDates} />
            <CheckRow label="Documents" checked={docs} onChange={setDocs} />
            <CheckRow label="Financials" checked={fin} onChange={setFin} />
            <CheckRow label="Messages" checked={msgs} onChange={setMsgs} />
          </div>
        </fieldset>
        <PrimaryButton
          pending={pending}
          disabled={!email.trim()}
          onClick={() =>
            start(() =>
              onSave({
                role,
                name: name.trim() || null,
                email: email.trim() || null,
                phone: phone.trim() || null,
                can_view_documents: docs,
                can_view_financials: fin,
                can_view_messages: msgs,
                can_view_dates: dates,
              })
            )
          }
        >
          Save changes
        </PrimaryButton>
      </div>
    </Modal>
  );
}

/**
 * Private 1:1 DM thread between the realtor and a specific deal party.
 * Shows the running thread between the caller and this party on this
 * deal (RLS scope sender_id=auth.uid() OR recipient_user_id/email match),
 * lets the realtor send another. Notifications fire via SMS + email.
 */
function PrivatePartyMessageModal({
  clientId,
  participant,
  onClose,
}: {
  clientId: string;
  participant: ParticipantRow;
  onClose: () => void;
}) {
  const toast = useToast();
  const router = useRouter();
  const [body, setBody] = useState('');
  const [pending, start] = useTransition();
  const [thread, setThread] = useState<
    Array<{ id: string; body: string; sender_id: string; created_at: string }>
  >([]);
  const me = useMe(); // best-effort current user id (just to label rows)

  // Pull the prior DM thread from Supabase via the browser client. RLS
  // (migration 0029) ensures only sender + recipient see the rows.
  useEffect(() => {
    let cancelled = false;
    const sb = getSupabaseBrowserClient();
    (async () => {
      const { data } = await sb
        .from('messages')
        .select('id, body, sender_id, created_at, recipient_user_id, recipient_email')
        .or(
          [
            participant.external_email
              ? 'recipient_email.eq.' + participant.external_email
              : null,
            // Fallback to user_id when the participant has signed up.
            (participant as any).user_id
              ? 'recipient_user_id.eq.' + (participant as any).user_id
              : null,
          ]
            .filter(Boolean)
            .join(',')
        )
        .order('created_at', { ascending: true })
        .limit(50);
      if (!cancelled && data) setThread(data as any);
    })();
    return () => {
      cancelled = true;
    };
  }, [participant.id, participant.external_email]);

  const displayName =
    participant.external_name ||
    participant.external_email ||
    participant.external_phone ||
    'this party';
  return (
    <Modal title={`Message ${displayName}`} onClose={onClose}>
      <p className="mb-3 text-xs text-ink-500">
        Private - only you and {displayName} can see this thread. We&apos;ll
        also text + email them so they actually catch the message.
      </p>
      <div className="mb-3 max-h-56 overflow-y-auto rounded-lg border border-ink-200 bg-ink-50/40 p-2">
        {thread.length === 0 ? (
          <p className="px-2 py-3 text-center text-xs italic text-ink-500">
            No messages yet. Start the conversation.
          </p>
        ) : (
          <ul className="space-y-1.5">
            {thread.map((m) => {
              const mine = me?.userId && m.sender_id === me.userId;
              return (
                <li
                  key={m.id}
                  className={
                    'rounded px-2 py-1.5 text-xs ' +
                    (mine
                      ? 'ml-6 bg-ink-900 text-white'
                      : 'mr-6 bg-white text-ink-900 border border-ink-200')
                  }
                >
                  <p className="whitespace-pre-wrap">{m.body}</p>
                  <p
                    className={
                      'mt-1 text-[10px] ' +
                      (mine ? 'text-white/70' : 'text-ink-500')
                    }
                  >
                    {new Date(m.created_at).toLocaleString(undefined, {
                      month: 'short',
                      day: 'numeric',
                      hour: 'numeric',
                      minute: '2-digit',
                    })}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <textarea
        className={inputCls + ' min-h-[80px]'}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder="Type your message…"
      />
      <div className="mt-3 flex justify-end gap-2">
        <button type="button" onClick={onClose} className="btn-secondary text-xs">
          Close
        </button>
        <PrimaryButton
          pending={pending}
          disabled={!body.trim()}
          onClick={() =>
            start(async () => {
              const r = await sendPrivatePartyMessageAction(
                clientId,
                participant.id,
                body.trim()
              );
              if (!r.ok) {
                toast.show(r.error || 'Failed', { variant: 'error' });
                return;
              }
              toast.show('Sent - they were texted + emailed.', {
                variant: 'success',
              });
              // Append optimistically to the thread.
              setThread((cur) => [
                ...cur,
                {
                  id: (r as any).messageId || 'tmp',
                  body: body.trim(),
                  sender_id: me?.userId || '',
                  created_at: new Date().toISOString(),
                },
              ]);
              setBody('');
              router.refresh();
            })
          }
        >
          Send
        </PrimaryButton>
      </div>
    </Modal>
  );
}

/** Tiny "who am I" hook just for the thread bubble alignment. */
function useMe(): { userId: string } | null {
  const [me, setMe] = useState<{ userId: string } | null>(null);
  useEffect(() => {
    let cancelled = false;
    const sb = getSupabaseBrowserClient();
    (async () => {
      const {
        data: { user },
      } = await sb.auth.getUser();
      if (!cancelled && user) setMe({ userId: user.id });
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  return me;
}

function Chip({ children }: { children: React.ReactNode }) {
  return (
    <span className="rounded bg-ink-100 px-1.5 py-0.5 font-medium">
      {children}
    </span>
  );
}

function NewDealModal({
  flavor,
  onClose,
  onSubmit,
}: {
  flavor: DealFlavor;
  onClose: () => void;
  onSubmit: (p: DealTypeValue & { name?: string }) => Promise<void>;
}) {
  // Start from this deal's property and transaction type; the side flips,
  // since the usual "another deal" is the other half of a move (a seller
  // who's also buying, a landlord who's also leasing elsewhere).
  const t = dealType(flavor);
  const [type, setType] = useState<DealTypeValue>({
    kind: t.side === 'seller' ? 'buyer' : 'seller',
    transaction_type: t.lease ? 'lease' : 'sale',
    property_class: t.commercial ? 'commercial' : 'residential',
    property_type: null,
  });
  const [name, setName] = useState('');
  const [pending, start] = useTransition();
  return (
    <Modal title="Start another deal" onClose={onClose}>
      <p className="mb-3 text-xs text-ink-500">
        Use this when the same client has multiple deals - a buyer who's also
        selling, a tenant expanding into a second space, or a return client.
      </p>
      <DealTypePicker value={type} onChange={setType} />
      <div className="mt-3">
        <Field label="Name (optional)" hint="e.g. '2nd home - Marietta' or 'Suite 300 expansion'. Defaults to the client name.">
          <input
            className={inputCls}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
      </div>
      <PrimaryButton
        pending={pending}
        onClick={() => start(() => onSubmit({ ...type, name: name.trim() || undefined }))}
      >
        Start deal
      </PrimaryButton>
    </Modal>
  );
}

/** Change what kind of deal this is after it started. */
function DealTypeModal({
  initial,
  onClose,
  onSubmit,
}: {
  initial: DealTypeValue;
  onClose: () => void;
  onSubmit: (v: DealTypeValue) => Promise<void>;
}) {
  const [type, setType] = useState<DealTypeValue>(initial);
  const [pending, start] = useTransition();
  const changed =
    type.kind !== initial.kind ||
    type.transaction_type !== initial.transaction_type ||
    type.property_class !== initial.property_class ||
    (type.property_type || null) !== (initial.property_type || null);
  return (
    <Modal title="Deal type" onClose={onClose}>
      <p className="mb-3 text-xs text-ink-500">
        Phase names, the numbers you track, key dates, and what everyone on the
        deal reads all follow the deal type. Nothing already entered is lost.
      </p>
      <DealTypePicker value={type} onChange={setType} />
      <PrimaryButton pending={pending} disabled={!changed} onClick={() => start(() => onSubmit(type))}>
        Save deal type
      </PrimaryButton>
    </Modal>
  );
}

function UnderContractModal({
  onClose,
  onSubmit,
  houses,
  flavor,
  currentDeposit,
  currentLeaseStart,
}: {
  onClose: () => void;
  onSubmit: (p: {
    binding_date?: string | null;
    earnest_money_due?: string | null;
    earnest_money_amount?: number | null;
    due_diligence_end?: string | null;
    closing_date?: string | null;
    lease_start?: string | null;
    contract_url?: string | null;
    message?: string;
    offer_house_id?: string | null;
    seller_name?: string | null;
    seller_email?: string | null;
    seller_realtor_name?: string | null;
    seller_realtor_email?: string | null;
    seller_realtor_firm?: string | null;
  }) => Promise<void>;
  houses?: Array<{ id: string; address: string }>;
  flavor: DealFlavor;
  currentDeposit?: number | null;
  currentLeaseStart?: string | null;
}) {
  const t = dealType(flavor);
  const terms = dealTerms(flavor);
  const step = contractStepFor(flavor);
  const [binding, setBinding] = useState('');
  const [earnest, setEarnest] = useState('');
  const [earnestAmt, setEarnestAmt] = useState(currentDeposit != null ? String(currentDeposit) : '');
  const [diligence, setDiligence] = useState('');
  const [leaseStart, setLeaseStart] = useState(currentLeaseStart ? String(currentLeaseStart).slice(0, 10) : '');
  const [closing, setClosing] = useState('');
  const [contract, setContract] = useState('');
  const [msg, setMsg] = useState('');
  // Convergence capture (buyer/tenant deals): which property, and who's on
  // the other side.
  const houseList = houses || [];
  const isBuyer = t.side !== 'seller';
  const [houseId, setHouseId] = useState<string>(
    houseList.length === 1 ? houseList[0].id : ''
  );
  const [sellerName, setSellerName] = useState('');
  const [sellerEmail, setSellerEmail] = useState('');
  const [agentName, setAgentName] = useState('');
  const [agentEmail, setAgentEmail] = useState('');
  const [agentFirm, setAgentFirm] = useState('');
  const [pending, start] = useTransition();
  // Only show the "who's on the other side?" capture for buyer/tenant deals
  // that actually have candidate properties to choose from.
  const showCapture = isBuyer && houseList.length > 0;

  // The property record often already knows who's on the other side (typed
  // in earlier, or auto-filled from FMLS: listing agent name/email/office and
  // owner). Never make the agent retype it — prefill any EMPTY fields the
  // moment a property is chosen.
  const supabaseUc = getSupabaseBrowserClient();
  useEffect(() => {
    let alive = true;
    (async () => {
      if (!houseId) return;
      const { data } = await supabaseUc
        .from('houses')
        .select(
          'seller_name, seller_email, seller_realtor_name, seller_realtor_email, seller_realtor_firm'
        )
        .eq('id', houseId)
        .maybeSingle();
      if (!alive || !data) return;
      const d = data as any;
      if (d.seller_name && !sellerName) setSellerName(d.seller_name);
      if (d.seller_email && !sellerEmail) setSellerEmail(d.seller_email);
      if (d.seller_realtor_name && !agentName) setAgentName(d.seller_realtor_name);
      if (d.seller_realtor_email && !agentEmail) setAgentEmail(d.seller_realtor_email);
      if (d.seller_realtor_firm && !agentFirm) setAgentFirm(d.seller_realtor_firm);
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [houseId]);
  return (
    <Modal title={step.title} onClose={onClose}>
      <p className="mb-3 text-xs text-ink-500">{step.intro}</p>
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label={step.binding}>
            <input type="date" className={inputCls} value={binding} onChange={(e) => setBinding(e.target.value)} />
          </Field>
          <Field label={step.depositDue}>
            <input type="date" className={inputCls} value={earnest} onChange={(e) => setEarnest(e.target.value)} />
          </Field>
          <Field label={step.depositAmount}>
            <input type="number" className={inputCls} value={earnestAmt} onChange={(e) => setEarnestAmt(e.target.value)} placeholder={t.lease ? (t.commercial ? '15000' : '2400') : '5000'} />
          </Field>
          {step.diligence && (
            <Field label={step.diligence}>
              <input type="date" className={inputCls} value={diligence} onChange={(e) => setDiligence(e.target.value)} />
            </Field>
          )}
          {step.start && (
            <Field label={step.start}>
              <input type="date" className={inputCls} value={leaseStart} onChange={(e) => setLeaseStart(e.target.value)} />
            </Field>
          )}
          <Field label={step.closing}>
            <input type="date" className={inputCls} value={closing} onChange={(e) => setClosing(e.target.value)} />
          </Field>
        </div>
        <Field label={step.contractUrl} hint="Anyone on the deal can click through to it from their email.">
          <input type="url" className={inputCls} value={contract} onChange={(e) => setContract(e.target.value)} />
        </Field>

        {/* Convergence capture - buyer/tenant deals only. Optional / skippable. */}
        {showCapture && (
          <div className="rounded-lg border border-ink-200 bg-ink-50/60 p-3">
            <Field
              label={`Which ${terms.property}?`}
              hint={`Pick the ${terms.property} this is for - it gets marked ${t.lease ? 'as the chosen ' + terms.property : 'under contract'}.`}
            >
              <select
                className={inputCls}
                value={houseId}
                onChange={(e) => setHouseId(e.target.value)}
              >
                <option value="">(choose later)</option>
                {houseList.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.address}
                  </option>
                ))}
              </select>
            </Field>
            {houseId && (
              <div className="mt-3 space-y-3">
                <p className="text-[13px] font-medium text-ink-500">
                  {step.otherSideQuestion} (optional)
                </p>
                <div className="grid grid-cols-2 gap-3">
                  <Field label={step.agentLabel + ' name'}>
                    <input
                      className={inputCls}
                      value={agentName}
                      onChange={(e) => setAgentName(e.target.value)}
                      placeholder="Jane Agent"
                    />
                  </Field>
                  <Field label={step.agentLabel + ' email'}>
                    <input
                      type="email"
                      className={inputCls}
                      value={agentEmail}
                      onChange={(e) => setAgentEmail(e.target.value)}
                      placeholder="jane@firm.com"
                    />
                  </Field>
                  <Field label={step.agentLabel + ' firm'}>
                    <input
                      className={inputCls}
                      value={agentFirm}
                      onChange={(e) => setAgentFirm(e.target.value)}
                      placeholder="Acme Realty"
                    />
                  </Field>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Field label={step.partyLabel + ' name'}>
                    <input
                      className={inputCls}
                      value={sellerName}
                      onChange={(e) => setSellerName(e.target.value)}
                      placeholder={t.lease ? 'Owner or company' : 'Sam Seller'}
                    />
                  </Field>
                  <Field label={step.partyLabel + ' email'}>
                    <input
                      type="email"
                      className={inputCls}
                      value={sellerEmail}
                      onChange={(e) => setSellerEmail(e.target.value)}
                      placeholder="owner@email.com"
                    />
                  </Field>
                </div>
                <p className="text-[11px] text-ink-400">
                  We&apos;ll invite the {step.agentLabel.toLowerCase()} (and {step.partyLabel.toLowerCase()}, if given) to
                  this one {terms.property} only - they never see your client&apos;s other {terms.properties}.
                </p>
              </div>
            )}
          </div>
        )}

        <Field label="Note to everyone (optional)">
          <textarea rows={3} className={inputCls} value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="A line that appears in the email to all parties." />
        </Field>
      </div>
      <PrimaryButton
        pending={pending}
        onClick={() =>
          start(() =>
            onSubmit({
              binding_date: binding || null,
              earnest_money_due: earnest || null,
              earnest_money_amount: earnestAmt ? Number(earnestAmt) : null,
              due_diligence_end: step.diligence ? diligence || null : null,
              lease_start: step.start ? leaseStart || null : null,
              closing_date: closing || null,
              contract_url: contract.trim() || null,
              message: msg.trim() || undefined,
              offer_house_id: showCapture && houseId ? houseId : null,
              seller_name:
                showCapture && houseId ? sellerName.trim() || null : null,
              seller_email:
                showCapture && houseId ? sellerEmail.trim() || null : null,
              seller_realtor_name:
                showCapture && houseId ? agentName.trim() || null : null,
              seller_realtor_email:
                showCapture && houseId ? agentEmail.trim() || null : null,
              seller_realtor_firm:
                showCapture && houseId ? agentFirm.trim() || null : null,
            })
          )
        }
      >
        {step.submit}
      </PrimaryButton>
    </Modal>
  );
}

type MassRow = { id: string; email: string; name: string; role: PartyRole };

function MassInviteModal({
  flavor,
  onClose,
  onSubmitRows,
}: {
  flavor: DealFlavor;
  onClose: () => void;
  onSubmitRows: (
    rows: Array<{ role: PartyRole; email: string; name?: string }>
  ) => Promise<void>;
}) {
  const PARTY_ROLES = partyRolesFor(flavor);
  const [rows, setRows] = useState<MassRow[]>([
    { id: crypto.randomUUID(), email: '', name: '', role: 'buyer' },
  ]);
  const [pending, start] = useTransition();

  function addRow() {
    setRows((r) => [
      ...r,
      { id: crypto.randomUUID(), email: '', name: '', role: 'buyer' },
    ]);
  }
  function removeRow(id: string) {
    setRows((r) => (r.length === 1 ? r : r.filter((x) => x.id !== id)));
  }
  function update(id: string, patch: Partial<MassRow>) {
    setRows((r) => r.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  }

  // Bulk paste - if someone pastes a list of emails into ANY email field,
  // explode it into multiple rows so they don't have to add+paste each.
  function handlePaste(id: string, text: string) {
    const found = text
      .split(/[\s,;]+/)
      .map((s) => s.trim())
      .filter((s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s));
    if (found.length <= 1) return false;
    setRows((r) => {
      const target = r.find((x) => x.id === id);
      const role = target?.role || 'buyer';
      const rest = r.filter((x) => x.id !== id || x.email.trim() !== '');
      const additions = found.map((email) => ({
        id: crypto.randomUUID(),
        email,
        name: '',
        role,
      }));
      return [...rest.filter((x) => x.id !== id), ...additions];
    });
    return true;
  }

  const valid = rows.filter(
    (r) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.email) || r.name.trim()
  );

  return (
    <Modal title="Add many parties at once" onClose={onClose}>
      <p className="mb-3 text-xs text-ink-500">
        One row per person. Each can have its own role. Paste a list of emails
        into any email field and we'll expand it for you.
      </p>
      <div className="max-h-[60vh] space-y-2 overflow-y-auto">
        {rows.map((r) => (
          <div
            key={r.id}
            className="grid grid-cols-12 items-center gap-1.5 rounded-lg border border-ink-200 bg-white p-2"
          >
            <input
              className={inputCls + ' col-span-5 text-xs'}
              placeholder="email@example.com"
              value={r.email}
              onChange={(e) => update(r.id, { email: e.target.value })}
              onPaste={(e) => {
                const text = e.clipboardData.getData('text');
                if (handlePaste(r.id, text)) e.preventDefault();
              }}
            />
            <input
              className={inputCls + ' col-span-4 text-xs'}
              placeholder="Name (optional)"
              value={r.name}
              onChange={(e) => update(r.id, { name: e.target.value })}
            />
            <select
              className={inputCls + ' col-span-2 text-xs px-2'}
              value={r.role}
              onChange={(e) =>
                update(r.id, { role: e.target.value as PartyRole })
              }
            >
              {PARTY_ROLES.map((pr) => (
                <option key={pr.id} value={pr.id}>
                  {pr.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => removeRow(r.id)}
              disabled={rows.length === 1}
              className="col-span-1 inline-flex items-center justify-center rounded p-1 text-ink-400 transition hover:bg-ink-100 hover:text-rose-600 disabled:opacity-30"
              aria-label="Remove row"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="h-3.5 w-3.5" aria-hidden>
                <path d="M18 6 6 18M6 6l12 12" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          </div>
        ))}
      </div>
      <button
        type="button"
        onClick={addRow}
        className="mt-3 w-full rounded-lg border border-dashed border-ink-300 px-3 py-2 text-xs font-semibold text-ink-600 transition hover:border-ink-500 hover:bg-ink-50"
      >
        + Add another row
      </button>
      <PrimaryButton
        pending={pending}
        disabled={valid.length === 0}
        onClick={() =>
          start(() =>
            onSubmitRows(
              valid.map((r) => ({
                role: r.role,
                email: r.email.trim() || undefined as any,
                name: r.name.trim() || undefined,
              }))
            )
          )
        }
      >
        Add {valid.length || 0} {valid.length === 1 ? 'party' : 'parties'}
      </PrimaryButton>
    </Modal>
  );
}

function FinancialsModal({
  initial,
  flavor,
  onClose,
  onSubmit,
}: {
  initial: DealNumbersInput;
  flavor: DealFlavor;
  onClose: () => void;
  onSubmit: (payload: Record<string, any>) => Promise<void>;
}) {
  const t = dealType(flavor);
  const s = (v: unknown) => (v === null || v === undefined ? '' : String(v));
  const [agreed, setAgreed] = useState(s(initial.agreed_price));
  const [closing, setClosing] = useState(s(initial.closing_amount));
  const [earnest, setEarnest] = useState(s(initial.earnest_money));
  const [commission, setCommission] = useState(s(initial.commission_pct));
  const [commissionFlat, setCommissionFlat] = useState(s(initial.commission_amount));
  const [closingDate, setClosingDate] = useState(s(initial.closing_date).slice(0, 10));
  const [contractUrl, setContractUrl] = useState(initial.contract_url || '');
  const [notes, setNotes] = useState(initial.notes || '');
  // Lease terms.
  const [rent, setRent] = useState(s(initial.lease_rate));
  const [basis, setBasis] = useState(initial.lease_rate_basis || defaultRentBasis(flavor));
  const [term, setTerm] = useState(s(initial.lease_term_months));
  const [leaseStart, setLeaseStart] = useState(s(initial.lease_start).slice(0, 10));
  const [leaseEnd, setLeaseEnd] = useState(s(initial.lease_end).slice(0, 10));
  const [leaseType, setLeaseType] = useState(initial.lease_type || '');
  const [leasedSf, setLeasedSf] = useState(s(initial.leased_sf));
  const [deposit, setDeposit] = useState(s(initial.security_deposit));
  const [ti, setTi] = useState(s(initial.ti_allowance_psf));
  const [freeRent, setFreeRent] = useState(s(initial.free_rent_months));
  const [escalation, setEscalation] = useState(s(initial.rent_escalation_pct));
  const [pending, start] = useTransition();
  const num = (v: string) => (v.trim() === '' ? null : Number(v));

  // The end date follows from start + term unless someone typed their own.
  const computedEnd = leaseEndFrom(leaseStart || null, num(term));
  const total = totalLeaseValue({
    rate: num(rent),
    basis,
    sf: num(leasedSf),
    termMonths: num(term),
    escalationPct: num(escalation),
    freeRentMonths: num(freeRent),
  });

  if (t.lease) {
    return (
      <Modal title="Lease terms" onClose={onClose}>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Agreed rent">
              <input type="number" step="0.01" className={inputCls} value={rent} onChange={(e) => setRent(e.target.value)} placeholder={t.commercial ? '28.50' : '2400'} />
            </Field>
            <Field label="Quoted">
              <select className={inputCls} value={basis} onChange={(e) => setBasis(e.target.value)}>
                {RENT_BASES.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))}
              </select>
            </Field>
            {t.commercial && (
              <>
                <Field label="Lease type">
                  <select className={inputCls} value={leaseType} onChange={(e) => setLeaseType(e.target.value)}>
                    <option value="">—</option>
                    {LEASE_TYPES.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.label}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Space (SF)">
                  <input type="number" className={inputCls} value={leasedSf} onChange={(e) => setLeasedSf(e.target.value)} placeholder="4500" />
                </Field>
              </>
            )}
            <Field label="Term (months)">
              <input type="number" className={inputCls} value={term} onChange={(e) => setTerm(e.target.value)} placeholder={t.commercial ? '60' : '12'} />
            </Field>
            <Field label={t.commercial ? 'Commencement' : 'Move-in'}>
              <input type="date" className={inputCls} value={leaseStart} onChange={(e) => setLeaseStart(e.target.value)} />
            </Field>
            <Field label="Lease ends" hint={!leaseEnd && computedEnd ? 'Leave blank to use ' + computedEnd + '.' : undefined}>
              <input type="date" className={inputCls} value={leaseEnd} onChange={(e) => setLeaseEnd(e.target.value)} />
            </Field>
            <Field label="Lease signing">
              <input type="date" className={inputCls} value={closingDate} onChange={(e) => setClosingDate(e.target.value)} />
            </Field>
            <Field label="Annual increase (%)">
              <input type="number" step="0.1" className={inputCls} value={escalation} onChange={(e) => setEscalation(e.target.value)} placeholder={t.commercial ? '3' : '0'} />
            </Field>
            <Field label="Free rent (months)">
              <input type="number" step="0.5" className={inputCls} value={freeRent} onChange={(e) => setFreeRent(e.target.value)} placeholder="0" />
            </Field>
            {t.commercial && (
              <Field label="TI allowance ($/SF)">
                <input type="number" step="0.01" className={inputCls} value={ti} onChange={(e) => setTi(e.target.value)} placeholder="40" />
              </Field>
            )}
            <Field label="Security deposit (USD)">
              <input type="number" className={inputCls} value={deposit} onChange={(e) => setDeposit(e.target.value)} />
            </Field>
            <Field label="Commission (%)" hint={total !== null ? 'Of total base rent.' : undefined}>
              <input type="number" step="0.01" className={inputCls} value={commission} onChange={(e) => setCommission(e.target.value)} placeholder={t.commercial ? '6' : ''} />
            </Field>
            <Field label="Or flat fee (USD)">
              <input type="number" className={inputCls} value={commissionFlat} onChange={(e) => setCommissionFlat(e.target.value)} />
            </Field>
          </div>
          {total !== null && (
            <div className="flex items-baseline justify-between rounded-lg bg-ink-50 px-3 py-2 text-sm">
              <span className="text-ink-500">Total base rent over the term</span>
              <span className="font-semibold tabular-nums text-ink-900">{formatRent(total, null)}</span>
            </div>
          )}
          <Field label="Lease link" hint="Signed lease, LOI, or DocuSign envelope">
            <input type="url" className={inputCls} value={contractUrl} onChange={(e) => setContractUrl(e.target.value)} />
          </Field>
          <Field label="Internal notes" hint="Visible only to your firm - clients can't see this">
            <textarea rows={3} className={inputCls} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>
        </div>
        <PrimaryButton
          pending={pending}
          onClick={() =>
            start(() =>
              onSubmit({
                lease_rate: num(rent),
                lease_rate_basis: basis,
                lease_term_months: num(term),
                lease_start: leaseStart || null,
                lease_end: leaseEnd || null,
                lease_type: t.commercial ? leaseType || null : undefined,
                leased_sf: t.commercial ? num(leasedSf) : undefined,
                security_deposit: num(deposit),
                ti_allowance_psf: t.commercial ? num(ti) : undefined,
                free_rent_months: num(freeRent),
                rent_escalation_pct: num(escalation),
                commission_pct: num(commission),
                commission_amount: num(commissionFlat),
                closing_date: closingDate || null,
                contract_url: contractUrl.trim() || null,
                notes: notes.trim() || null,
              })
            )
          }
        >
          Save lease terms
        </PrimaryButton>
      </Modal>
    );
  }

  return (
    <Modal title="Financials & contract" onClose={onClose}>
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Agreed price">
            <input type="number" className={inputCls} value={agreed} onChange={(e) => setAgreed(e.target.value)} placeholder="485000" />
          </Field>
          <Field label="Closing">
            <input type="number" className={inputCls} value={closing} onChange={(e) => setClosing(e.target.value)} />
          </Field>
          <Field label="Earnest money">
            <input type="number" className={inputCls} value={earnest} onChange={(e) => setEarnest(e.target.value)} />
          </Field>
          <Field label="Commission %">
            <input type="number" step="0.01" className={inputCls} value={commission} onChange={(e) => setCommission(e.target.value)} placeholder="2.5" />
          </Field>
          <Field label="Or flat fee (USD)" hint="Instead of a percentage.">
            <input type="number" className={inputCls} value={commissionFlat} onChange={(e) => setCommissionFlat(e.target.value)} />
          </Field>
        </div>
        <Field label="Contract URL" hint="Link to signed PDF or DocuSign envelope">
          <input type="url" className={inputCls} value={contractUrl} onChange={(e) => setContractUrl(e.target.value)} />
        </Field>
        <Field label="Internal notes" hint="Visible only to your firm - clients can't see this">
          <textarea rows={3} className={inputCls} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
      </div>
      <PrimaryButton
        pending={pending}
        onClick={() =>
          start(() =>
            onSubmit({
              agreed_price: num(agreed),
              closing_amount: num(closing),
              earnest_money: num(earnest),
              commission_pct: num(commission),
              commission_amount: num(commissionFlat),
              contract_url: contractUrl.trim() || null,
              notes: notes.trim() || null,
            })
          )
        }
      >
        Save deal details
      </PrimaryButton>
    </Modal>
  );
}
