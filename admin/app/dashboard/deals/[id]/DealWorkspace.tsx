'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useToast } from '@/components/Toast';
import { FmlsListingLine, FmlsDisclaimer } from '@/components/FmlsDisclaimer';
import {
  ClientDetailActions,
  ParticipantList,
} from '../../clients/[id]/ClientDetailActions';
import { DocumentRow } from '../../clients/[id]/DocumentRow';
import { assignDealRealtorAction } from '../../firm/actions';
import {
  scheduleShowingAction,
  rescheduleShowingAction,
  updateShowingStatusAction,
  setAgreedHouseAction,
  deleteImportantDateAction,
  type ShowingAttendee,
} from '../../clients/[id]/actions';
import { DeadlineReminderEditor } from '@/components/DeadlineReminderEditor';
import { CalendarView, type CalEvent } from '@/components/CalendarView';
import { ShowingFeedbackPanel } from './ShowingFeedbackPanel';
import { formatDateOnly } from '@/lib/dates';
import { LocalDateTime } from '@/components/LocalDateTime';
import { EsignPanel } from './EsignPanel';
import { TerminateDealControl } from './TerminateDealControl';
import { DealChat } from '@/components/DealChat';
import { SubphaseEditor } from './SubphaseEditor';
import { SellerListingPanel, type ListingOffer } from './SellerListingPanel';
import {
  DEAL_PHASES,
  documentFoldersFor,
  dealNumberRows,
  dealTerms,
  dealType,
  defaultRentBasis,
  formatRent,
  phaseLabelFor,
  propertyFacts,
  propertyTypeLabel,
  roleLabelFor,
  type DealFlavor,
} from '@/lib/dealKind';
import { DealActionButton, openDealAction, openEditHouse } from '@/components/DealActionButton';
import { Section, Pill, Avatar, PhaseTrack, money, dealTitle } from '@/components/ui';
import type { DealChatMessage } from './chatActions';

/**
 * The deal workspace — where the team running a deal does everything.
 *
 * Layout rule: every action lives on the card it changes. "+ Add" on Homes
 * adds a house, "Edit" on Numbers edits the numbers, the phase card changes
 * the phase. No separate grid of action tiles that repeats what the cards
 * already show. The dialogs themselves are unchanged (ClientDetailActions in
 * headless mode).
 */
export function DealWorkspace(props: {
  clientId: string;
  isGuestFirm?: boolean;
  me: {
    firmId: string | null;
    userId: string;
    fullName: string | null;
    role?: string;
    canAssignRealtor?: boolean;
  };
  deal: any;
  phases: { id: string; label: string }[];
  phaseIdx: number;
  allDeals: any[];
  houses: any[];
  tours: any[];
  dates: any[];
  documents: any[];
  participants: any[];
  activity: any[];
  teammates: Array<{
    id: string;
    full_name: string | null;
    email: string;
    role?: string;
  }>;
  recentMessages: any[];
  dealChatMessages?: DealChatMessage[];
  showings?: any[];
  envelopes?: any[];
  buyerInterest?: {
    showingCount: number;
    tourRequestCount: number;
    linkedBuyerCount: number;
    underContractBuyerCount: number;
  } | null;
  agreedHome?: {
    id: string;
    address: string | null;
    photo_url: string | null;
    agreedAt: string | null;
    agreedByName: string | null;
    agreedByRole: 'client' | 'realtor' | 'other' | null;
  } | null;
  proposedHome?: {
    id: string;
    address: string | null;
    proposedByName: string | null;
    desiredOffer?: number | null;
  } | null;
  listingOffers?: ListingOffer[];
  dealAdmin?: { id: string; name: string | null } | null;
  calendarUrl?: string | null;
}) {
  const {
    clientId,
    isGuestFirm,
    me,
    deal,
    allDeals,
    houses,
    tours,
    dates,
    documents,
    participants,
    activity,
    teammates,
    recentMessages,
    dealChatMessages,
    showings,
    buyerInterest,
    agreedHome,
    proposedHome,
    listingOffers,
    dealAdmin,
  } = props;

  const [docFolder, setDocFolder] = useState<string>('all');
  const [assigning, setAssigning] = useState(false);
  const [savingAssignment, startAssignment] = useTransition();
  const [showingModal, setShowingModal] = useState<
    { mode: 'new' } | { mode: 'edit'; showing: any } | null
  >(null);
  const [, startShowingMutation] = useTransition();
  const [savingAgreedHome, startAgreedHome] = useTransition();
  const [showAllActivity, setShowAllActivity] = useState(false);
  const router = useRouter();
  const toast = useToast();

  const isSeller = deal.kind === 'seller';
  const t = dealType(deal);
  const terms = dealTerms(deal);
  const principal = deal.client;
  // The principal's label: "Client" on a purchase (as always), otherwise
  // their side of the table — Seller, Tenant, Landlord.
  const principalRole = isSeller || t.lease ? terms.clientRole : 'Client';
  const brand = (deal as any)?.firm?.brand_color || '#0F172A';
  const phaseIndex = DEAL_PHASES.indexOf((deal.phase || 'searching') as any);
  const beforeContract = phaseIndex >= 0 && phaseIndex < DEAL_PHASES.indexOf('under_contract');

  function setAgreedHouse(houseId: string) {
    startAgreedHome(async () => {
      const r = await setAgreedHouseAction(clientId, houseId);
      if (!r.ok) {
        toast.show(r.error || 'Failed', { variant: 'error' });
        return;
      }
      toast.show(terms.agreedLabel + ' set — the client was notified.', { variant: 'success' });
      router.refresh();
    });
  }

  // Confirm a client's proposed home through the deal-id API so it works on
  // every deal, including ones with no principal client.
  function confirmProposedHouse(houseId: string) {
    startAgreedHome(async () => {
      try {
        const res = await fetch(`/api/deals/${deal.id}/agree-house`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ house_id: houseId }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || !json?.ok) throw new Error(json?.error || `Failed (${res.status})`);
        toast.show(terms.Property + ' confirmed — deal moved to ' + phaseLabelFor('awaiting_offer', deal) + '.', { variant: 'success' });
        router.refresh();
      } catch (err: any) {
        toast.show(err?.message || 'Could not confirm the ' + terms.property + '.', { variant: 'error' });
      }
    });
  }

  const upcomingShowings = (showings || []) as any[];

  const calEvents: CalEvent[] = [
    ...((dates || []) as any[])
      .filter((d) => d.date)
      .map((d) => ({
        dateStr: String(d.date).slice(0, 10),
        label: d.label || 'Important date',
        kind: 'date' as const,
        time: d.event_time || null,
      })),
    ...((tours || []) as any[])
      .map((t) => {
        const w = t.requested_at || t.preferred_when;
        const dt = w ? new Date(w) : null;
        if (!dt || Number.isNaN(dt.getTime())) return null;
        return {
          dateStr: `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`,
          label: `Tour: ${t.house?.address || terms.property}`,
          kind: 'tour' as const,
          time: dt.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }),
          at: dt.toISOString(),
        };
      })
      .filter(Boolean) as CalEvent[],
  ];

  const folders = Array.from(new Set((documents || []).map((d: any) => d.folder || 'General')));
  const visibleDocs =
    docFolder === 'all'
      ? documents
      : documents.filter((d: any) => (d.folder || 'General') === docFolder);

  const signerCandidates = [
    principal
      ? {
          key: 'client:' + (principal.id || clientId),
          name: principal.full_name || principal.email || 'Client',
          role: principalRole,
        }
      : null,
    deal.realtor
      ? {
          key: 'realtor:' + deal.realtor.id,
          name: deal.realtor.full_name || deal.realtor.email || 'Realtor',
          role: 'Realtor',
        }
      : null,
    deal.attorney_name ? { key: 'attorney', name: deal.attorney_name, role: 'Attorney' } : null,
    ...(participants || []).map((p: any) => ({
      key: 'participant:' + p.id,
      name: p.external_name || p.external_email || 'Participant',
      role: roleLabelFor(p.role, deal),
    })),
  ].filter(Boolean) as { key: string; name: string; role: string }[];

  // Agreed home first, then the rest.
  const orderedHouses = [...(houses as any[])].sort((a, b) =>
    a.id === agreedHome?.id ? -1 : b.id === agreedHome?.id ? 1 : 0
  );
  const title = dealTitle(deal);
  const metaBits = [
    terms.typeLabel,
    deal.property_type ? propertyTypeLabel(deal.property_type) : null,
    principal?.full_name && deal.name ? deal.name : null,
  ].filter(Boolean) as string[];
  const agreedHouse = agreedHome ? (houses as any[]).find((h) => h.id === agreedHome.id) : null;
  const numberRows = dealNumberRows(deal, (iso) => formatDateOnly(iso), {
    sqft: agreedHouse?.square_feet ?? null,
  });
  const shownActivity = showAllActivity ? activity : activity.slice(0, 6);

  return (
    <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
      {isGuestFirm && (
        <div className="mb-4 rounded-xl border border-ink-200 bg-white px-4 py-3 text-sm text-ink-600">
          <span className="font-medium text-ink-900">You&rsquo;re a guest on this deal.</span> It&rsquo;s
          run by another firm, so everything here is covered by their plan.
        </div>
      )}

      {/* Breadcrumb + other deals with this client */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 text-sm">
        <Link href="/dashboard/deals" className="inline-flex items-center gap-1 text-ink-500 hover:text-ink-900">
          <span aria-hidden>←</span> Deals
        </Link>
        {allDeals.length > 1 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-ink-400">Other deals with {principal?.full_name?.split(' ')[0] || 'this client'}:</span>
            {allDeals
              .filter((d) => d.id !== deal.id)
              .slice(0, 4)
              .map((d) => (
                <Link
                  key={d.id}
                  href={`/dashboard/deals/${d.id}`}
                  className="rounded-full border border-ink-200 bg-white px-2.5 py-1 text-xs font-medium text-ink-700 hover:border-ink-300"
                >
                  {(d.name || dealTerms(d).typeLabel).slice(0, 24)}
                </Link>
              ))}
          </div>
        )}
      </div>

      {/* Title */}
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3.5">
          <Avatar name={title} size={48} color={brand} />
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-semibold tracking-tight text-ink-900">{title}</h1>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-sm text-ink-500">
              <span>{metaBits.join(' · ')}</span>
              {principal?.email && (
                <>
                  <span aria-hidden>·</span>
                  <a href={'mailto:' + principal.email} className="hover:text-ink-900">
                    {principal.email}
                  </a>
                </>
              )}
              <span aria-hidden>·</span>
              <span>
                Started <LocalDateTime value={deal.created_at} dateOptions={{ month: 'short', day: 'numeric', year: 'numeric' }} />
              </span>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {deal.docusign_envelope_url && (
            <a href={deal.docusign_envelope_url} target="_blank" rel="noopener noreferrer" className="btn-secondary px-3 py-2 text-sm">
              Open DocuSign
            </a>
          )}
          <Link href={`/deal/${deal.id}?as=client`} target="_blank" rel="noopener noreferrer" className="btn-secondary px-3 py-2 text-sm">
            Client view
          </Link>
          <MoreMenu
            items={[
              ...(principal ? [{ label: 'New deal for this client', onClick: () => openDealAction('new_deal') }] : []),
              { label: 'Change deal type', onClick: () => openDealAction('deal_type') },
              { label: 'Send an urgent alert', onClick: () => openDealAction('alert') },
              { label: 'Upload documents', href: `/dashboard/deals/${deal.id}/upload` },
            ]}
          />
        </div>
      </header>

      {/* Phase */}
      <section className="surface mt-5 p-5">
        <PhaseTrack phase={deal.phase} flavor={deal} accent={brand} />
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-ink-100 pt-4">
          <SubphaseEditor clientId={clientId} initial={(deal as any).subphase ?? null} />
          <div className="flex items-center gap-2">
            <DealActionButton action="phase" className="btn-secondary px-3 py-1.5 text-sm">
              Change phase
            </DealActionButton>
            {beforeContract && (
              <DealActionButton action="under_contract" className="btn-primary px-3 py-1.5 text-sm">
                {terms.contractAction}
              </DealActionButton>
            )}
          </div>
        </div>
        {(me.canAssignRealtor && !isGuestFirm) || dealAdmin?.name ? (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-ink-100 pt-4 text-sm">
            <div className="text-ink-500">
              {deal.realtor ? (
                <>
                  Assigned to <span className="font-medium text-ink-900">{deal.realtor.full_name || deal.realtor.email}</span>
                </>
              ) : me.canAssignRealtor && !isGuestFirm ? (
                <span className="text-amber-700">No one assigned yet</span>
              ) : null}
              {dealAdmin?.name && (
                <span className="ml-2 text-ink-400">· Deal admin {dealAdmin.name}</span>
              )}
            </div>
            {me.canAssignRealtor && !isGuestFirm && (
              assigning ? (
                <div className="flex items-center gap-2">
                  <select
                    defaultValue={deal.realtor_id || ''}
                    disabled={savingAssignment}
                    onChange={(e) => {
                      const v = e.target.value || null;
                      startAssignment(async () => {
                        const r = await assignDealRealtorAction({ search_id: deal.id, realtor_id: v });
                        if (!r.ok) {
                          toast.show(r.error || 'Failed', { variant: 'error' });
                          return;
                        }
                        toast.show('Deal reassigned.', { variant: 'success' });
                        setAssigning(false);
                        router.refresh();
                      });
                    }}
                    className="input w-auto py-1.5"
                  >
                    <option value="">Unassigned</option>
                    {teammates
                      .filter((t) => ['realtor', 'firm_admin', 'owner', 'manager', 'attorney'].includes(t.role || ''))
                      .map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.full_name || t.email}
                        </option>
                      ))}
                  </select>
                  <button type="button" onClick={() => setAssigning(false)} className="btn-ghost px-2 py-1 text-sm">
                    Cancel
                  </button>
                </div>
              ) : (
                <button type="button" onClick={() => setAssigning(true)} className="btn-ghost px-2.5 py-1 text-sm">
                  {deal.realtor_id ? 'Reassign' : 'Assign'}
                </button>
              )
            )}
          </div>
        ) : null}
      </section>

      {/* The client picked a home — confirm it */}
      {proposedHome && (
        <section className="mt-5 flex flex-col gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 text-sm text-amber-900">
            <span className="font-semibold">{proposedHome.proposedByName || 'The client'}</span> picked{' '}
            <span className="font-semibold">{proposedHome.address || 'a ' + terms.property}</span>. Confirm to lock it in and move to{' '}
            {phaseLabelFor('awaiting_offer', deal)}.
            {proposedHome.desiredOffer != null && proposedHome.desiredOffer > 0 && (
              <div className="mt-1 font-medium">
                They&rsquo;d like to offer{' '}
                {t.lease
                  ? formatRent(proposedHome.desiredOffer, deal.lease_rate_basis || defaultRentBasis(deal))
                  : money(proposedHome.desiredOffer)}
                .
              </div>
            )}
          </div>
          <button
            type="button"
            disabled={savingAgreedHome}
            onClick={() => confirmProposedHouse(proposedHome.id)}
            className="btn-primary shrink-0"
          >
            {savingAgreedHome ? 'Confirming…' : 'Confirm this ' + terms.property}
          </button>
        </section>
      )}

      {/* All dialogs (phase, house, dates, numbers, people…) live here. */}
      <ClientDetailActions
        layout="headless"
        clientId={clientId}
        firmId={me.firmId!}
        searchId={deal.id}
        currentPhase={deal.phase}
        dealKind={deal.kind ?? null}
        deal={{
          kind: deal.kind ?? null,
          transaction_type: deal.transaction_type ?? null,
          property_class: deal.property_class ?? null,
          property_type: deal.property_type ?? null,
        }}
        financials={{
          offer_amount: deal.offer_amount ?? null,
          counter_offer_amount: deal.counter_offer_amount ?? null,
          agreed_price: deal.agreed_price ?? null,
          closing_amount: deal.closing_amount ?? null,
          earnest_money: deal.earnest_money ?? null,
          commission_pct: deal.commission_pct ?? null,
          commission_amount: deal.commission_amount ?? null,
          contract_url: deal.contract_url ?? null,
          notes: deal.notes ?? null,
          closing_date: deal.closing_date ?? null,
          lease_rate: deal.lease_rate ?? null,
          lease_rate_basis: deal.lease_rate_basis ?? null,
          lease_term_months: deal.lease_term_months ?? null,
          lease_start: deal.lease_start ?? null,
          lease_end: deal.lease_end ?? null,
          lease_type: deal.lease_type ?? null,
          leased_sf: deal.leased_sf ?? null,
          security_deposit: deal.security_deposit ?? null,
          ti_allowance_psf: deal.ti_allowance_psf ?? null,
          free_rent_months: deal.free_rent_months ?? null,
          rent_escalation_pct: deal.rent_escalation_pct ?? null,
        }}
        teammates={teammates as any}
        houses={houses as any}
      />

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {isSeller && buyerInterest && <BuyerInterestPanel data={buyerInterest} lease={t.lease} />}

          {isSeller && (
            <SellerListingPanel
              searchId={deal.id}
              flavor={deal}
              houses={houses as any[]}
              offers={(listingOffers || []) as ListingOffer[]}
            />
          )}

          {!isSeller && (
            <Section
              id="houses"
              title={terms.Properties}
              count={houses.length}
              action={<DealActionButton action="house">+ Add {terms.property}</DealActionButton>}
              flush
            >
              {houses.length === 0 ? (
                <div className="px-5 pb-6 pt-2 text-center">
                  <p className="text-sm text-ink-500">Add the {terms.properties} your client is considering.</p>
                  <DealActionButton action="house" className="btn-primary mt-3 px-3.5 py-2 text-sm">
                    Add a {terms.property}
                  </DealActionButton>
                </div>
              ) : (
                <>
                  {!agreedHome && (
                    <p className="px-5 pb-2 text-xs text-ink-500">
                      Pick the {terms.property} this deal is about with &ldquo;Set as agreed&rdquo; — your client sees it front and center.
                    </p>
                  )}
                  <ul className="divide-y divide-ink-100 border-t border-ink-100">
                    {orderedHouses.map((h: any) => {
                      const isAgreed = agreedHome?.id === h.id;
                      return (
                        <li key={h.id} className={'flex items-start gap-4 px-5 py-3.5 ' + (isAgreed ? 'bg-ink-50/70' : '')}>
                          <div className="flex h-16 w-24 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-ink-100 text-ink-300">
                            {h.photo_url ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={h.photo_url} alt="" className="h-full w-full object-cover" />
                            ) : (
                              <HouseGlyph commercial={dealType(deal).commercial} />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="truncate text-sm font-medium text-ink-900">{h.address}</span>
                              {isAgreed && <Pill tone="dark">{terms.agreedLabel}</Pill>}
                              {h.is_under_contract && <Pill>{t.lease ? phaseLabelFor('under_contract', deal) : 'Under contract'}</Pill>}
                            </div>
                            <div className="mt-0.5 text-xs text-ink-500">
                              {(() => {
                                const facts = propertyFacts(h, deal);
                                const hasPrice = t.lease ? h.lease_rate != null : h.list_price != null;
                                return [
                                  ...(hasPrice ? [] : [t.lease ? 'No rent yet' : 'No price yet']),
                                  ...facts,
                                  h.status && h.status !== 'active' ? String(h.status).replace(/_/g, ' ') : null,
                                ]
                                  .filter(Boolean)
                                  .join(' · ');
                              })()}
                            </div>
                            {h.mls_number && <FmlsListingLine mlsNumber={h.mls_number} updatedAt={h.fmls_updated_at ?? null} />}
                            {(h.seller_realtor_name || h.seller_realtor_firm || h.seller_name) && (
                              <div className="mt-1 text-xs text-ink-500">
                                {(h.seller_realtor_name || h.seller_realtor_firm) && (
                                  <span>
                                    {t.lease ? (t.commercial ? "Landlord's broker" : "Landlord's agent") : 'Listing agent'}:{' '}
                                    {[h.seller_realtor_name, h.seller_realtor_firm].filter(Boolean).join(', ')}
                                  </span>
                                )}
                                {h.seller_name && (
                                  <span className="ml-2">
                                    {t.lease ? 'Landlord' : 'Seller'}: {h.seller_name}
                                  </span>
                                )}
                              </div>
                            )}
                            {isAgreed && agreedHome?.agreedByName && (
                              <div className="mt-1 text-xs text-ink-400">
                                Agreed by {agreedHome.agreedByName}
                                {agreedHome.agreedByRole && agreedHome.agreedByRole !== 'other' ? ` (the ${agreedHome.agreedByRole})` : ''}
                                {agreedHome.agreedAt ? (
                                  <>
                                    {' · '}
                                    <LocalDateTime value={agreedHome.agreedAt} dateOptions={{ month: 'short', day: 'numeric' }} />
                                  </>
                                ) : null}
                              </div>
                            )}
                          </div>
                          <div className="flex shrink-0 flex-col items-end gap-1.5">
                            {h.listing_url && (
                              <a href={h.listing_url} target="_blank" rel="noopener noreferrer" className="text-xs font-medium text-ink-600 hover:text-ink-900">
                                Listing ↗
                              </a>
                            )}
                            {!isAgreed && (
                              <button
                                type="button"
                                disabled={savingAgreedHome}
                                onClick={() => setAgreedHouse(h.id)}
                                className="btn-ghost px-2 py-1 text-xs"
                              >
                                Set as agreed
                              </button>
                            )}
                            <button type="button" onClick={() => openEditHouse(h.id)} className="btn-ghost px-2 py-1 text-xs">
                              Edit
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                  {(houses as any[]).some((x) => x.mls_number) && <FmlsDisclaimer />}
                </>
              )}
            </Section>
          )}

          <Section
            title="Showings"
            count={upcomingShowings.length}
            action={
              <button
                type="button"
                onClick={() => setShowingModal({ mode: 'new' })}
                disabled={houses.length === 0}
                className="btn-secondary px-3 py-1.5 text-xs"
                title={houses.length === 0 ? 'Add a ' + terms.property + ' first.' : 'Schedule a showing'}
              >
                + Schedule
              </button>
            }
            flush
          >
            {upcomingShowings.length === 0 ? (
              <p className="px-5 pb-5 text-sm text-ink-500">
                {houses.length === 0 ? 'Add a ' + terms.property + ', then schedule showings for it.' : 'No upcoming showings.'}
              </p>
            ) : (
              <ul className="divide-y divide-ink-100 border-t border-ink-100">
                {upcomingShowings.map((s: any) => {
                  const address = s.house?.address || s.location || 'Showing';
                  const attendeeCount = Array.isArray(s.attendees) ? s.attendees.length : 0;
                  return (
                    <li key={s.id} className="px-5 py-3.5">
                      <div className="flex flex-wrap items-start gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-medium text-ink-900">{address}</div>
                          <div className="mt-0.5 text-xs text-ink-500">
                            <LocalDateTime
                              value={s.scheduled_at}
                              dateOptions={{ weekday: 'short', month: 'short', day: 'numeric' }}
                              timeOptions={{ hour: 'numeric', minute: '2-digit' }}
                              separator=" · "
                            />{' '}
                            · {s.duration_minutes || 30} min
                            {attendeeCount > 0 ? ` · ${attendeeCount} attendee${attendeeCount === 1 ? '' : 's'}` : ''}
                          </div>
                          {s.location && s.location !== s.house?.address && (
                            <div className="mt-0.5 truncate text-xs text-ink-400">{s.location}</div>
                          )}
                        </div>
                        <Pill tone={s.status === 'confirmed' ? 'green' : s.status === 'canceled' ? 'red' : s.status === 'completed' ? 'neutral' : 'amber'}>
                          {String(s.status).charAt(0).toUpperCase() + String(s.status).slice(1)}
                        </Pill>
                        <div className="flex w-full items-center gap-1.5 sm:w-auto">
                          <button type="button" onClick={() => setShowingModal({ mode: 'edit', showing: s })} className="btn-ghost px-2 py-1 text-xs">
                            Reschedule
                          </button>
                          {s.status !== 'completed' && (
                            <button
                              type="button"
                              onClick={() =>
                                startShowingMutation(async () => {
                                  const r = await updateShowingStatusAction(clientId, { showing_id: s.id, status: 'completed' });
                                  if (!r.ok) {
                                    toast.show(r.error || 'Failed', { variant: 'error' });
                                    return;
                                  }
                                  toast.show('Marked complete.', { variant: 'success' });
                                  router.refresh();
                                })
                              }
                              className="btn-ghost px-2 py-1 text-xs"
                            >
                              Mark done
                            </button>
                          )}
                        </div>
                      </div>
                      <ShowingFeedbackPanel
                        clientId={clientId}
                        showingId={s.id}
                        feedbackRequestedAt={s.feedback_requested_at ?? null}
                        address={address}
                      />
                    </li>
                  );
                })}
              </ul>
            )}
          </Section>

          {tours.length > 0 && (
            <Section title="Tour requests" count={tours.length} action={<Link href="/dashboard/tours" className="btn-ghost px-2.5 py-1 text-xs">Manage</Link>} flush>
              <ul className="divide-y divide-ink-100 border-t border-ink-100">
                {tours.map((t: any) => (
                  <li key={t.id} className="flex items-center justify-between gap-3 px-5 py-3">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium text-ink-900">{t.house?.address || 'A ' + terms.property}</div>
                      <div className="text-xs text-ink-500">
                        {t.requested_at || (t.preferred_when && !Number.isNaN(Date.parse(t.preferred_when))) ? (
                          <>
                            For{' '}
                            <LocalDateTime
                              value={t.requested_at || t.preferred_when}
                              dateOptions={{ weekday: 'short', month: 'short', day: 'numeric' }}
                              timeOptions={{ hour: 'numeric', minute: '2-digit' }}
                              separator=" · "
                            />
                          </>
                        ) : t.preferred_when ? (
                          <>Asked for {t.preferred_when}</>
                        ) : (
                          <>
                            Requested <LocalDateTime value={t.created_at} dateOptions={{ month: 'short', day: 'numeric' }} />
                          </>
                        )}
                        {t.notes ? <span className="text-ink-400"> · {t.notes}</span> : null}
                      </div>
                    </div>
                    <Pill tone={t.status === 'confirmed' ? 'green' : t.status === 'declined' || t.status === 'cancelled' ? 'red' : 'amber'}>
                      {String(t.status).charAt(0).toUpperCase() + String(t.status).slice(1)}
                    </Pill>
                  </li>
                ))}
              </ul>
            </Section>
          )}

          <Section
            id="documents"
            title="Documents"
            count={documents.length}
            action={
              <>
                {folders.length > 1 && (
                  <select value={docFolder} onChange={(e) => setDocFolder(e.target.value)} className="input w-auto py-1 text-xs" aria-label="Folder">
                    <option value="all">All folders</option>
                    {folders.map((f) => (
                      <option key={f as string} value={f as string}>
                        {f as string}
                      </option>
                    ))}
                  </select>
                )}
                <Link href={`/dashboard/deals/${deal.id}/upload`} className="btn-secondary px-3 py-1.5 text-xs">
                  + Upload
                </Link>
              </>
            }
          >
            {documents.length === 0 ? (
              <p className="text-sm text-ink-500">
                {t.lease
                  ? 'Leases, applications, and anything else you share show up here.'
                  : t.commercial
                    ? 'Contracts, due diligence reports, and anything else you share show up here.'
                    : 'Contracts, disclosures and anything else you share shows up here.'}
              </p>
            ) : (
              <ul className="-mx-2 -my-1 divide-y divide-ink-100">
                {visibleDocs.map((d: any) => (
                  <DocumentRow key={d.id} clientId={clientId} doc={d as any} folders={documentFoldersFor(deal)} />
                ))}
              </ul>
            )}
          </Section>

          <EsignPanel
            searchId={deal.id}
            documents={documents.map((d: any) => ({ id: d.id, name: d.name, storage_path: d.storage_path }))}
            envelopes={props.envelopes || []}
            signerCandidates={signerCandidates}
          />

          <DealChat
            searchId={deal.id}
            me={{ userId: me.userId, name: me.fullName }}
            initialMessages={dealChatMessages || []}
            canPost={true}
          />

          <Section title="Activity" count={activity.length || null}>
            {activity.length === 0 ? (
              <p className="text-sm text-ink-500">What happens on this deal shows up here.</p>
            ) : (
              <>
                <ol className="space-y-2.5">
                  {shownActivity.map((a: any) => (
                    <li key={a.id} className="flex items-baseline gap-3 text-sm">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-ink-300" />
                      <span className="min-w-0 flex-1">
                        <span className="font-medium text-ink-800">{activityLabel(a.action, deal)}</span>
                        {a.target ? (
                          <span className="text-ink-500">
                            {a.action === 'phase_change' || a.action === 'phase_changed' || a.action === 'deal_type_changed' ? ' ' : ' · '}
                            {activityTarget(a, deal)}
                          </span>
                        ) : null}
                      </span>
                      <span className="shrink-0 text-xs text-ink-400">
                        <Ago iso={a.created_at} />
                      </span>
                    </li>
                  ))}
                </ol>
                {activity.length > 6 && (
                  <button type="button" onClick={() => setShowAllActivity((v) => !v)} className="mt-3 text-sm font-medium text-ink-600 hover:text-ink-900">
                    {showAllActivity ? 'Show less' : `Show all ${activity.length}`}
                  </button>
                )}
              </>
            )}
          </Section>

          {['offer_made', 'counter_offer', 'under_contract', 'closing'].includes(deal.phase) && (
            <TerminateDealControl searchId={deal.id} kind={deal.kind ?? null} flavor={deal} />
          )}
        </div>

        {/* Right rail */}
        <aside className="space-y-6">
          <Section
            title={t.lease ? 'Lease terms' : 'Numbers'}
            action={<DealActionButton action="financials" className="btn-ghost px-2.5 py-1 text-xs">Edit</DealActionButton>}
          >
            {numberRows.length === 0 ? (
              <div>
                <p className="text-sm text-ink-500">{t.lease ? 'No terms yet.' : 'No numbers yet.'}</p>
                <DealActionButton action="financials" className="btn-secondary mt-3 w-full text-sm">
                  {t.lease ? 'Add rent and terms' : 'Add price and terms'}
                </DealActionButton>
              </div>
            ) : (
              <dl className="-my-1 divide-y divide-ink-100">
                {numberRows.map((r) => (
                  <FRow key={r.key} label={r.label} value={r.value} />
                ))}
              </dl>
            )}
            {deal.contract_url && (
              <a href={deal.contract_url} target="_blank" rel="noopener noreferrer" className="mt-3 inline-block text-sm font-medium text-ink-700 underline decoration-ink-300 underline-offset-4 hover:decoration-ink-900">
                {t.lease ? 'View the lease' : 'View the contract'}
              </a>
            )}
            {deal.notes && <p className="mt-3 whitespace-pre-wrap border-t border-ink-100 pt-3 text-sm text-ink-600">{deal.notes}</p>}
          </Section>

          <Section
            title="Key dates"
            count={dates.length}
            action={<DealActionButton action="date">+ Add</DealActionButton>}
          >
            <CalendarView events={calEvents} accent={brand} bare />
            {dates.length > 0 && (
              <ul className="-mx-1 mt-4 divide-y divide-ink-100 border-t border-ink-100">
                {dates.map((d: any) => {
                  const done = !!d.completed_at;
                  const overdue = !done && d.date && String(d.date).slice(0, 10) < new Date().toISOString().slice(0, 10);
                  return (
                    <li key={d.id} className="px-1 py-2.5 text-sm">
                      <div className="flex items-start justify-between gap-2">
                        <span className="flex min-w-0 items-start gap-2">
                          <DateDoneToggle dateId={d.id} done={done} />
                          <span className="min-w-0">
                            <span className={'block font-medium ' + (done ? 'text-ink-400 line-through' : 'text-ink-900')}>{d.label}</span>
                            {(d.location || d.things_to_bring) && (
                              <span className="mt-0.5 block text-xs text-ink-500">
                                {[d.location, d.things_to_bring ? 'Bring: ' + d.things_to_bring : null].filter(Boolean).join(' · ')}
                              </span>
                            )}
                            {done && d.auto_completed && <span className="block text-xs text-ink-400">Marked done automatically</span>}
                          </span>
                        </span>
                        <span className="shrink-0 text-right text-xs">
                          <span className={overdue ? 'font-semibold text-rose-600' : 'font-medium text-ink-700'}>{formatDateOnly(d.date, { month: 'short', day: 'numeric' })}</span>
                          {d.event_time ? <span className="block text-ink-500">{formatTime(d.event_time)}</span> : null}
                        </span>
                      </div>
                      <div className="pl-[26px]">
                        <DeadlineReminderEditor
                          date={d}
                          teammates={teammates}
                          me={{ id: me.userId, fullName: me.fullName }}
                          hideDone
                          trailing={
                            <>
                              <a href={`/api/calendar/event/${d.id}`} className="text-xs text-ink-500 hover:text-ink-900">
                                Add to calendar
                              </a>
                              <DateDeleteButton clientId={clientId} dateId={d.id} label={d.label} />
                            </>
                          }
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            {props.calendarUrl && dates.length > 0 && (
              <a href={props.calendarUrl.replace(/^https:\/\//, 'webcal://')} className="mt-3 inline-block text-xs font-medium text-ink-500 hover:text-ink-900">
                Subscribe to all dates
              </a>
            )}
          </Section>

          <Section
            title="People"
            count={participants.length + (principal ? 1 : 0) + (deal.attorney_name ? 1 : 0)}
            action={
              <>
                <DealActionButton action="mass_invite" className="btn-ghost px-2 py-1 text-xs" title="Paste several emails at once">
                  Add several
                </DealActionButton>
                <DealActionButton action="participant">+ Add</DealActionButton>
              </>
            }
          >
            <div className="space-y-1">
              {principal && (
                <PersonRow label={principalRole} name={principal.full_name || principal.email} email={principal.email} />
              )}
              {deal.attorney_name && (
                <PersonRow label="Attorney" name={deal.attorney_name} email={deal.attorney_email} phone={deal.attorney_phone} />
              )}
              <ParticipantList clientId={clientId} searchId={deal.id} participants={(participants || []) as any} flavor={deal} />
              {!principal && !deal.attorney_name && participants.length === 0 && (
                <p className="text-sm text-ink-500">
                  Add the client, co-realtor, attorney, {t.lease ? 'property manager' : 'lender'} — anyone working on this deal.
                </p>
              )}
            </div>
          </Section>

          {recentMessages.length > 0 && (
            <Section
              title="Private messages"
              action={<Link href={`/dashboard/messages?search=${deal.id}`} className="btn-ghost px-2.5 py-1 text-xs">Open</Link>}
            >
              <ul className="space-y-3">
                {recentMessages.map((m: any) => (
                  <li key={m.id} className="text-sm">
                    <div className="text-xs text-ink-400">
                      {m.sender_id === me.userId ? 'You' : 'Client'} · <Ago iso={m.created_at} />
                    </div>
                    <div className="mt-0.5 line-clamp-2 text-ink-700">{m.body}</div>
                  </li>
                ))}
              </ul>
            </Section>
          )}
        </aside>
      </div>

      {showingModal && (
        <ShowingModal
          mode={showingModal.mode}
          flavor={deal}
          houses={houses as any}
          initial={showingModal.mode === 'edit' ? showingModal.showing : null}
          onClose={() => setShowingModal(null)}
          onSubmit={async (payload) => {
            if (showingModal.mode === 'edit') {
              const r = await rescheduleShowingAction(clientId, {
                showing_id: showingModal.showing.id,
                scheduled_at: payload.scheduled_at,
                duration_minutes: payload.duration_minutes,
                location: payload.location,
                notes: payload.notes,
              });
              if (!r.ok) {
                toast.show(r.error || 'Failed', { variant: 'error' });
                return;
              }
              toast.show('Showing rescheduled.', { variant: 'success' });
            } else {
              const r = await scheduleShowingAction(clientId, payload);
              if (!r.ok) {
                toast.show(r.error || 'Failed', { variant: 'error' });
                return;
              }
              toast.show('Showing scheduled — everyone was notified.', { variant: 'success' });
            }
            setShowingModal(null);
            router.refresh();
          }}
        />
      )}
    </main>
  );
}

function HouseGlyph({ commercial = false }: { commercial?: boolean }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      {commercial ? (
        <path d="M4 21V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v16M15 10h4a1 1 0 0 1 1 1v10M3 21h18M8 8h3M8 12h3M8 16h3" />
      ) : (
        <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />
      )}
    </svg>
  );
}

function activityLabel(action: string, flavor: DealFlavor): string {
  const terms = dealTerms(flavor);
  const map: Record<string, string> = {
    deal_created: 'Deal started',
    phase_change: 'Moved to',
    phase_changed: 'Moved to',
    house_added: terms.Property + ' added',
    house_agreed: terms.Property + ' agreed',
    house_updated: terms.Property + ' updated',
    buyer_added: roleLabelFor('buyer', flavor) + ' added',
    seller_added: roleLabelFor('seller', flavor) + ' added',
    property_manager_added: 'Property manager added',
    deal_type_changed: 'Deal type changed to',
    deal_updated: dealType(flavor).lease ? 'Lease terms updated' : 'Numbers updated',
    participant_updated: 'Person updated',
    important_date_added: 'Date added',
    deadline_completed: 'Date done',
    deadline_reopened: 'Date reopened',
    document_uploaded: 'Documents shared',
    deal_fell_through: 'Deal fell through',
    alert: 'Alert sent',
  };
  return map[action] || String(action).replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
}

function activityTarget(a: { action: string; target: string }, flavor: DealFlavor): string {
  if (a.action === 'phase_change' || a.action === 'phase_changed') return phaseLabelFor(a.target, flavor);
  if (a.action === 'deal_fell_through') return String(a.target).replace(/_/g, ' ');
  return a.target;
}

/** Small "…" menu for the rarely used actions. */
function MoreMenu({
  items,
}: {
  items: Array<{ label: string; onClick?: () => void; href?: string }>;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        aria-label="More actions"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="btn-secondary px-2.5 py-2"
      >
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden>
          <circle cx="5" cy="12" r="1.8" />
          <circle cx="12" cy="12" r="1.8" />
          <circle cx="19" cy="12" r="1.8" />
        </svg>
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-40 mt-1.5 w-56 rounded-xl border border-ink-200 bg-white p-1 shadow-[0_12px_32px_-12px_rgba(15,23,42,0.25)]">
          {items.map((it) =>
            it.href ? (
              <Link key={it.label} href={it.href} role="menuitem" className="block rounded-lg px-3 py-2 text-sm text-ink-700 hover:bg-ink-50" onClick={() => setOpen(false)}>
                {it.label}
              </Link>
            ) : (
              <button
                key={it.label}
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  it.onClick?.();
                }}
                className="block w-full rounded-lg px-3 py-2 text-left text-sm text-ink-700 hover:bg-ink-50"
              >
                {it.label}
              </button>
            )
          )}
        </div>
      )}
    </div>
  );
}

function DateDeleteButton({
  clientId,
  dateId,
  label,
}: {
  clientId: string;
  dateId: string;
  label: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [confirming, setConfirming] = useState(false);
  if (confirming) {
    return (
      <span className="inline-flex items-center gap-2 text-xs">
        <span className="text-ink-500">Remove &ldquo;{label}&rdquo;?</span>
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await deleteImportantDateAction(clientId, dateId);
              if (!r.ok) toast.show(r.error || 'Could not remove the date.', { variant: 'error' });
              setConfirming(false);
              router.refresh();
            })
          }
          className="font-medium text-rose-600 hover:underline disabled:opacity-50"
        >
          {pending ? 'Removing…' : 'Remove'}
        </button>
        <button type="button" onClick={() => setConfirming(false)} className="font-medium text-ink-500 hover:underline">
          Keep
        </button>
      </span>
    );
  }
  return (
    <button type="button" onClick={() => setConfirming(true)} className="text-xs text-ink-400 hover:text-rose-600">
      Remove
    </button>
  );
}

/** Circle toggle for marking an important date done (same as mobile). */
function DateDoneToggle({ dateId, done }: { dateId: string; done: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const toggle = async () => {
    setBusy(true);
    try {
      const r = await fetch('/api/dates/complete', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ date_id: dateId, done: !done }),
      });
      if (r.ok) router.refresh();
      else {
        const j = await r.json().catch(() => ({}));
        toast.show(j?.error === 'forbidden' ? 'Only the team running this deal can change its dates.' : j?.error || 'Could not update the date.', { variant: 'error' });
      }
    } finally {
      setBusy(false);
    }
  };
  return (
    <button
      type="button"
      onClick={toggle}
      disabled={busy}
      aria-label={done ? 'Mark not done' : 'Mark done'}
      title={done ? 'Mark not done' : 'Mark done'}
      className={
        'mt-0.5 flex shrink-0 items-center justify-center rounded-full border transition disabled:opacity-50 ' +
        (done ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-ink-300 bg-white text-transparent hover:border-ink-500')
      }
      style={{ width: 18, height: 18 }}
    >
      <svg viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
        <path d="M20 6 9 17l-5-5" />
      </svg>
    </button>
  );
}

/**
 * Buyer interest on a SELLER (listing) deal: showings, tour requests and any
 * linked buyer deal, read-only and computed server-side.
 */
function BuyerInterestPanel({
  data,
  lease = false,
}: {
  data: {
    showingCount: number;
    tourRequestCount: number;
    linkedBuyerCount: number;
    underContractBuyerCount: number;
  };
  /** On a lease listing the other side is tenants, not buyers. */
  lease?: boolean;
}) {
  const { showingCount, tourRequestCount, linkedBuyerCount, underContractBuyerCount } = data;
  const who = lease ? 'tenant' : 'buyer';
  const tiles = [
    { label: lease ? 'Terms agreed' : 'Under contract', value: underContractBuyerCount, strong: true },
    { label: lease ? 'Linked tenants' : 'Linked buyers', value: linkedBuyerCount },
    { label: 'Showings', value: showingCount },
    { label: 'Tour requests', value: tourRequestCount },
  ];
  const any = tiles.some((t) => t.value > 0);
  return (
    <Section
      title={lease ? 'Tenant interest' : 'Buyer interest'}
      description={any ? undefined : `No ${who} activity on this listing yet.`}
    >
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {tiles.map((t) => (
          <div
            key={t.label}
            className={
              'rounded-xl border px-3 py-3 ' +
              (t.strong && t.value > 0 ? 'border-ink-900 bg-ink-900 text-white' : 'border-ink-200 bg-white text-ink-900')
            }
          >
            <div className="text-2xl font-semibold tabular-nums">{t.value}</div>
            <div className={'mt-0.5 text-xs ' + (t.strong && t.value > 0 ? 'text-white/70' : 'text-ink-500')}>{t.label}</div>
          </div>
        ))}
      </div>
      <p className="mt-3 text-xs text-ink-400">
        From showings, tour requests and any {who} deal linked to this listing. A {who}&rsquo;s other activity stays private.
      </p>
    </Section>
  );
}

function FRow({ label, value, money: isMoney }: { label: string; value: any; money?: boolean }) {
  const empty = value == null || value === '';
  return (
    <div className="flex items-baseline justify-between gap-3 py-2 text-sm">
      <dt className="text-ink-500">{label}</dt>
      <dd className={empty ? 'text-ink-300' : 'font-medium tabular-nums text-ink-900'}>
        {empty ? '—' : isMoney ? money(value) : value}
      </dd>
    </div>
  );
}

function PersonRow({
  label,
  name,
  email,
  phone,
}: {
  label: string;
  name: string | null | undefined;
  email?: string | null;
  phone?: string | null;
}) {
  return (
    <div className="flex items-start gap-3 rounded-xl px-1 py-2">
      <Avatar name={name || email} size={32} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium text-ink-900">{name || email || '—'}</div>
        <div className="text-xs text-ink-500">{label}</div>
        {(email || phone) && (
          <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs">
            {email && (
              <a href={'mailto:' + email} className="truncate text-ink-600 hover:text-ink-900">
                {email}
              </a>
            )}
            {phone && (
              <a href={'tel:' + phone} className="text-ink-600 hover:text-ink-900">
                {phone}
              </a>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function formatTime(t: string): string {
  // "14:30:00" -> "2:30 PM"
  const [hStr, mStr] = (t || '').split(':');
  const h = Number(hStr);
  const m = Number(mStr || '0');
  if (!Number.isFinite(h)) return t;
  const am = h < 12;
  const h12 = ((h + 11) % 12) + 1;
  return h12 + ':' + (m < 10 ? '0' : '') + m + (am ? ' AM' : ' PM');
}

function timeAgoShort(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return 'now';
  if (m < 60) return m + 'm';
  const h = Math.floor(m / 60);
  if (h < 24) return h + 'h';
  const d = Math.floor(h / 24);
  if (d < 7) return d + 'd';
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

// Relative time differs between server render and client hydrate — render it
// client-only to avoid hydration mismatches.
function Ago({ iso }: { iso: string }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return <span suppressHydrationWarning>{mounted ? timeAgoShort(iso) : ''}</span>;
}

/**
 * Schedule / reschedule a showing. New: pick a home (defaults to the first),
 * time, duration, location (defaults to the address), notes, extra attendees.
 * Edit: same form preloaded; the home is locked (a different home is a new
 * showing).
 */
function ShowingModal({
  mode,
  flavor,
  houses,
  initial,
  onClose,
  onSubmit,
}: {
  mode: 'new' | 'edit';
  flavor: DealFlavor;
  houses: any[];
  initial: any | null;
  onClose: () => void;
  onSubmit: (payload: {
    house_id?: string | null;
    scheduled_at: string;
    duration_minutes: number;
    location?: string | null;
    notes?: string | null;
    attendees?: { name?: string | null; email?: string | null; phone?: string | null }[];
  }) => Promise<void>;
}) {
  const DURATIONS = [15, 30, 45, 60];
  const terms = dealTerms(flavor);
  const lease = dealType(flavor).lease;

  const initialHouseId: string | null = initial?.house_id ?? (houses[0]?.id ?? null);
  const initialDateTime = initial?.scheduled_at ? toLocalInputValue(new Date(initial.scheduled_at)) : '';

  const [houseId, setHouseId] = useState<string | null>(initialHouseId);
  const [dateTime, setDateTime] = useState<string>(initialDateTime);
  const [duration, setDuration] = useState<number>(initial?.duration_minutes || 30);
  const initialHouse = houses.find((h) => h.id === initialHouseId);
  const [location, setLocation] = useState<string>(initial?.location ?? (initialHouse?.address || ''));
  const [notes, setNotes] = useState<string>(initial?.notes ?? '');
  const initialAttendees: ShowingAttendee[] = Array.isArray(initial?.attendees)
    ? (initial.attendees as ShowingAttendee[])
    : [];
  const [attendees, setAttendees] = useState<ShowingAttendee[]>(initialAttendees);
  const [pending, start] = useTransition();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  function patchAttendee(i: number, key: keyof ShowingAttendee, v: string) {
    setAttendees((prev) => prev.map((a, idx) => (idx === i ? { ...a, [key]: v } : a)));
  }

  const submittable = Boolean(dateTime) && (mode === 'edit' || Boolean(houseId));

  // Portal to <body> so `fixed` can't be trapped by transformed ancestors.
  if (typeof document === 'undefined') return null;
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink-900/40 p-0 sm:items-center sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'edit' ? 'Reschedule showing' : 'Schedule a showing'}
    >
      <div
        className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-white shadow-[0_24px_64px_-24px_rgba(15,23,42,0.35)] sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 pb-1 pt-5">
          <h3 className="text-lg font-semibold tracking-tight text-ink-900">
            {mode === 'edit' ? 'Reschedule showing' : 'Schedule a showing'}
          </h3>
          <button
            onClick={onClose}
            className="-mr-1.5 rounded-lg p-1.5 text-ink-400 transition hover:bg-ink-100 hover:text-ink-700"
            aria-label="Close"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
        <div className="space-y-4 p-5">
          {mode === 'new' && (
            <ModalField label={terms.Property}>
              <select
                className="input"
                value={houseId || ''}
                onChange={(e) => {
                  const v = e.target.value || null;
                  setHouseId(v);
                  // Follow the picked home's address unless they typed their own.
                  const h = houses.find((x) => x.id === v);
                  if (h && (!location || houses.some((x) => x.address === location))) {
                    setLocation(h.address || '');
                  }
                }}
              >
                {houses.length === 0 && <option value="">No {terms.properties} on this deal yet</option>}
                {houses.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.address}
                  </option>
                ))}
              </select>
            </ModalField>
          )}
          <ModalField label="When">
            <input type="datetime-local" className="input" value={dateTime} onChange={(e) => setDateTime(e.target.value)} />
          </ModalField>
          <ModalField label="Length">
            <div className="grid grid-cols-4 gap-1.5">
              {DURATIONS.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDuration(d)}
                  className={
                    'rounded-lg border px-2 py-2 text-sm font-medium transition ' +
                    (duration === d ? 'border-ink-900 bg-ink-900 text-white' : 'border-ink-200 bg-white text-ink-700 hover:border-ink-300')
                  }
                >
                  {d} min
                </button>
              ))}
            </div>
          </ModalField>
          <ModalField label="Location" hint={`Defaults to the ${terms.property}'s address. Add lockbox or meeting-point details if needed.`}>
            <input
              className="input"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="123 Main St — meet at the lockbox"
            />
          </ModalField>
          <ModalField label="Notes (optional)">
            <textarea
              className="input"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Bring photo ID, allow 10 minutes for parking…"
            />
          </ModalField>

          {mode === 'new' && (
            <ModalField
              label="Extra attendees (optional)"
              hint={
                lease
                  ? 'Co-tenants, partners, contractors — anyone not already on the deal.'
                  : 'Co-buyers, family, inspectors — anyone not already on the deal.'
              }
            >
              <div className="space-y-2">
                {attendees.map((a, i) => (
                  <div key={i} className="grid grid-cols-3 gap-1.5">
                    <input className="input text-xs" placeholder="Name" value={a.name || ''} onChange={(e) => patchAttendee(i, 'name', e.target.value)} />
                    <input className="input text-xs" placeholder="Email" value={a.email || ''} onChange={(e) => patchAttendee(i, 'email', e.target.value)} />
                    <input className="input text-xs" placeholder="Phone" value={a.phone || ''} onChange={(e) => patchAttendee(i, 'phone', e.target.value)} />
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => setAttendees((prev) => [...prev, { name: '', email: '', phone: '' }])}
                  className="text-sm font-medium text-ink-700 hover:text-ink-900"
                >
                  + Add {attendees.length ? 'another' : 'an'} attendee
                </button>
              </div>
            </ModalField>
          )}
        </div>
        <div className="flex gap-2 border-t border-ink-100 p-5">
          <button type="button" onClick={onClose} className="btn-secondary flex-1">
            Cancel
          </button>
          <button
            type="button"
            disabled={pending || !submittable}
            onClick={() =>
              start(async () => {
                await onSubmit({
                  house_id: mode === 'edit' ? undefined : houseId,
                  scheduled_at: new Date(dateTime).toISOString(),
                  duration_minutes: duration,
                  location: location.trim() || null,
                  notes: notes.trim() || null,
                  attendees: mode === 'edit' ? undefined : attendees.filter((a) => a.name || a.email || a.phone),
                });
              })
            }
            className="btn-primary flex-1"
          >
            {pending ? 'Saving…' : mode === 'edit' ? 'Save new time' : 'Schedule'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

function ModalField({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      <div className="mt-1.5">{children}</div>
      {hint && <p className="mt-1 text-xs text-ink-400">{hint}</p>}
    </label>
  );
}

/** Date -> "YYYY-MM-DDTHH:MM" in LOCAL time for <input type="datetime-local">. */
function toLocalInputValue(d: Date): string {
  const pad = (n: number) => (n < 10 ? '0' : '') + n;
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}
