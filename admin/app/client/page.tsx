import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getMe, getSupabaseServerClient } from '@/lib/supabaseSsr';
import { getSupabaseServiceRoleClient } from '@/lib/supabaseServer';
import {
  dealTerms,
  dealType,
  defaultRentBasis,
  formatRent,
  formatTerm,
  phaseLabelFor,
  propertyFacts,
  roleLabelFor,
  type DealFlavor,
} from '@/lib/dealKind';
import { DealProgressTimeline } from '@/components/DealProgressTimeline';
import { DealChat } from '@/components/DealChat';
import { getDealChat } from '@/app/dashboard/deals/[id]/chatActions';
import { buildCalendarFeedUrl } from '@/lib/ics';
import { formatDateOnly } from '@/lib/dates';
import { CalendarView, type CalEvent } from '@/components/CalendarView';
import { listingStatusLabel, offerStatusLabel } from '@/lib/dealKind';
import { FmlsDisclaimer } from '@/components/FmlsDisclaimer';
import { SellerAddListing } from './SellerAddListing';
import { Section, Avatar, money } from '@/components/ui';
import { LocalDateTime } from '@/components/LocalDateTime';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Home' };

export default async function ClientHomePage() {
  const me = await getMe();
  if (!me) {
    redirect('/login');
  }
  const supabase = getSupabaseServerClient();

  // Most recent search for this client
  const { data: searches } = await supabase
    .from('client_searches')
    .select(
      'id, phase, subphase, kind, transaction_type, property_class, created_at, realtor_id, offer_house_id, house_agreed_at'
    )
    .eq('client_id', me.user_id)
    .order('created_at', { ascending: false })
    .limit(5);

  const active = searches?.[0];
  const isSeller = (active as any)?.kind === 'seller';
  const flavor: DealFlavor = (active as any) ?? null;
  const t = dealType(flavor);
  const terms = dealTerms(flavor);

  // DEALS YOU'RE A PARTICIPANT ON (not the principal client) - e.g. an added
  // co-buyer, attorney, lender. Previously these were invisible here because we
  // only looked at deals where you ARE the principal client. Surface them with
  // a link into the full deal view (/deal/[id]) which authorizes participants.
  const principalIds = new Set((searches || []).map((s: any) => s.id));
  const svc = getSupabaseServiceRoleClient();
  const orClause = [
    `user_id.eq.${me.user_id}`,
    me.email ? `external_email.ilike.${me.email}` : null,
  ]
    .filter(Boolean)
    .join(',');
  const { data: partRows } = await svc
    .from('deal_participants')
    .select('search_id, role')
    .or(orClause);
  const roleBySearch = new Map<string, string>();
  for (const p of (partRows || []) as any[]) {
    if (!roleBySearch.has(p.search_id)) roleBySearch.set(p.search_id, p.role);
  }
  const memberSearchIds = [...roleBySearch.keys()].filter(
    (id) => !principalIds.has(id)
  );
  let memberDeals: any[] = [];
  if (memberSearchIds.length > 0) {
    const { data: md } = await svc
      .from('client_searches')
      .select(
        `id, name, kind, transaction_type, property_class, phase,
         realtor:users!client_searches_realtor_id_fkey ( full_name, email ),
         firm:firms ( name, brand_color )`
      )
      .in('id', memberSearchIds)
      .order('created_at', { ascending: false });
    memberDeals = (md || []) as any[];
  }

  // CLIENT ↔ REALTOR HOUSE AGREEMENT - the agreed home, shown prominently on
  // the client's home when either side has set it (BUYER deals only).
  const { data: agreedHouse } =
    !isSeller &&
    active &&
    (active as any).house_agreed_at &&
    (active as any).offer_house_id
      ? await supabase
          .from('houses')
          .select('id, address, photo_url, list_price, lease_rate, lease_rate_basis, lease_type, property_type, square_feet, bedrooms, bathrooms')
          .eq('id', (active as any).offer_house_id)
          .maybeSingle()
      : { data: null };

  // SELLER deal - the client's own listing(s), shown prominently with status.
  const { data: myListings } =
    isSeller && active
      ? await supabase
          .from('houses')
          .select('id, address, photo_url, list_price, listing_status, mls_number, lease_rate, lease_rate_basis, lease_type')
          .eq('search_id', active.id)
          .order('created_at', { ascending: false })
      : { data: [] as any[] };

  // SELLER deal - offers the agent has logged on this listing. The seller can
  // read these via the listing_offers participant-read RLS (client_id = me).
  const { data: myOffers } =
    isSeller && active
      ? await supabase
          .from('listing_offers')
          .select(
            'id, buyer_name, buyer_agent, amount, earnest_money, financing, status, offer_date, notes, created_at, rate_basis, term_months'
          )
          .eq('search_id', active.id)
          .order('offer_date', { ascending: false, nullsFirst: false })
          .order('created_at', { ascending: false })
      : { data: [] as any[] };

  // Important dates for the active search
  const { data: dates } = active
    ? await supabase
        .from('important_dates')
        .select('id, label, date, notes, event_time, location, completed_at')
        .eq('search_id', active.id)
        .order('date', { ascending: true })
        .limit(40)
    : { data: [] as any[] };

  // Upcoming tours - concrete date+time visits the client requested, with the
  // house address. Shown with a countdown + time-of-day on the dashboard.
  const nowIso = new Date().toISOString();
  const { data: tours } = active
    ? await supabase
        .from('tour_requests')
        .select(
          `id, requested_at, preferred_when, status,
           house:houses!tour_requests_house_id_fkey ( id, address )`
        )
        .eq('search_id', active.id)
        .not('requested_at', 'is', null)
        .gte('requested_at', nowIso)
        .in('status', ['pending', 'confirmed'])
        .order('requested_at', { ascending: true })
        .limit(6)
    : { data: [] as any[] };

  // PENDING SIGNATURES - signing links on the deal that aren't completed.
  // The client (and on /deal, every designated party) gets a visible spot to
  // open and sign; previously these lived only on the realtor workspace.
  const { data: pendingEnvelopes } = active
    ? await svc
        .from('esign_envelopes')
        .select('id, envelope_url, status, recipients, document_id, created_at')
        .eq('search_id', active.id)
        .neq('status', 'completed')
        .order('created_at', { ascending: false })
        .limit(5)
    : { data: [] as any[] };
  const myEnvelopes = (pendingEnvelopes || [])
    .map((env: any) => {
      const rec: any = env.recipients;
      const signers: any[] = Array.isArray(rec)
        ? rec.filter((r: any) => r?.key || r?.name)
        : Array.isArray(rec?.signers)
          ? rec.signers
          : [];
      const mine = signers.find(
        (s: any) => s?.key === 'client:' + me.user_id
      );
      return {
        id: env.id,
        url: env.envelope_url as string | null,
        label: (Array.isArray(rec) ? rec.find((r: any) => r?.label)?.label : rec?.label) || 'Document to sign',
        amSigner: !!mine,
        signedByMe: !!mine?.signed,
      };
    })
    // Show envelopes where the client is a designated signer and hasn't
    // signed; fall back to all open links when no signers were designated.
    .filter((e: any) => (e.amSigner ? !e.signedByMe : true));

  // Recent activity feed - "Maria updated phase to under contract", etc.
  const { data: feed } = active
    ? await supabase
        .from('activities')
        .select(
          `id, action, target, created_at,
           actor:users!activities_actor_id_fkey ( full_name )`
        )
        .eq('search_id', active.id)
        .order('created_at', { ascending: false })
        .limit(8)
    : { data: [] as any[] };

  // Realtor info
  const { data: realtor } = active?.realtor_id
    ? await supabase
        .from('users')
        .select('full_name, email')
        .eq('id', active.realtor_id)
        .maybeSingle()
    : { data: null };

  // DEAL GROUP CHAT - the shared thread for the whole deal (every party with
  // message access). The client is the principal on their own deal, so
  // getDealChat authorizes them. This is the GROUP thread (private = false),
  // distinct from the 1:1 DM at /client/messages.
  const dealChat = active ? await getDealChat(active.id) : null;
  const dealChatMessages =
    dealChat && dealChat.ok ? dealChat.messages : [];

  // Firm branding + custom phase labels/messages for the progress timeline.
  const { data: firm } = me.firm_id
    ? await supabase
        .from('firms')
        .select('brand_color, phase_labels, phase_messages')
        .eq('id', me.firm_id)
        .maybeSingle()
    : { data: null };

  const phaseLabels =
    ((firm as any)?.phase_labels as Record<string, string> | null) || {};
  const phaseMessages =
    ((firm as any)?.phase_messages as Record<string, string> | null) || {};
  const brandColor =
    ((firm as any)?.brand_color as string | null) ||
    me.firm_brand_color ||
    null;

  const accent = brandColor || '#0F172A';

  // Calendar events: important dates + tours, for the visual month view.
  const calEvents: CalEvent[] = [
    ...(((dates as any[]) || [])
      .filter((d) => d.date)
      .map((d) => ({
        dateStr: String(d.date).slice(0, 10),
        label: d.label || 'Important date',
        kind: 'date' as const,
        time: d.event_time || null,
      }))),
    ...(((tours as any[]) || [])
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
      .filter(Boolean) as CalEvent[]),
  ];
  const todayYmd = new Date().toISOString().slice(0, 10);
  const calendarFeed = active ? buildCalendarFeedUrl(active.id) : null;

  const memberDealsSection =
    memberDeals.length > 0 ? (
      <Section title={active ? "Other deals you're on" : "Deals you're on"} flush>
        <ul className="divide-y divide-ink-100 border-t border-ink-100">
          {memberDeals.map((d: any) => (
            <li key={d.id}>
              <Link
                href={`/deal/${d.id}`}
                className="flex items-center justify-between gap-3 px-5 py-3 transition-colors hover:bg-ink-50/70"
              >
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium text-ink-900">
                    {d.name || d.realtor?.full_name || d.firm?.name || 'Deal'}
                  </div>
                  <div className="mt-0.5 text-xs text-ink-500">
                    {roleLabelFor(roleBySearch.get(d.id), d)}
                    {d.firm?.name ? ` · ${d.firm.name}` : ''}
                  </div>
                </div>
                <span
                  className="shrink-0 rounded-full px-2 py-0.5 text-xs font-medium"
                  style={{
                    backgroundColor: ((d.firm?.brand_color as string) || accent) + '15',
                    color: (d.firm?.brand_color as string) || accent,
                  }}
                >
                  {phaseLabelFor(d.phase, d)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </Section>
    ) : null;

  const firstName = me.full_name ? me.full_name.split(' ')[0] : '';

  return (
    <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight text-ink-900 sm:text-[28px]">
          {firstName ? `Hi, ${firstName}` : 'Welcome'}
        </h1>
        {active && (
          <p className="mt-1 text-sm text-ink-500">
            {clientHeadline(flavor)}
            {realtor ? ` with ${realtor.full_name || realtor.email}` : ''}
          </p>
        )}
      </header>

      {!active ? (
        memberDeals.length > 0 ? (
          <div className="mt-6">{memberDealsSection}</div>
        ) : (
          <div className="surface mt-6 px-6 py-14 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-ink-100 text-ink-500">
              <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                <path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                <path d="M9 22V12h6v10" />
              </svg>
            </div>
            <h2 className="mt-4 text-base font-semibold text-ink-900">Nothing here yet</h2>
            <p className="mx-auto mt-1 max-w-sm text-sm text-ink-500">
              Your agent will set up your deal — you&apos;ll see everything here once they do.
            </p>
          </div>
        )
      ) : (
        <div className="mt-6 grid gap-6 lg:grid-cols-3">
          <div className="min-w-0 space-y-6 lg:col-span-2">
            {/* Most urgent: anything waiting on the client's signature. */}
            {myEnvelopes.length > 0 && (
              <section className="rounded-2xl border border-amber-300 bg-amber-50 p-5">
                <h2 className="text-[15px] font-semibold text-amber-950">Needs your signature</h2>
                <ul className="mt-3 space-y-2">
                  {myEnvelopes.map((e: any) => (
                    <li
                      key={e.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-white px-4 py-3"
                    >
                      <span className="min-w-0 truncate text-sm font-medium text-ink-900">{e.label}</span>
                      {e.url ? (
                        <a href={e.url} target="_blank" rel="noopener noreferrer" className="btn-primary shrink-0 px-3.5 py-1.5 text-sm">
                          Open &amp; sign
                        </a>
                      ) : (
                        <span className="text-xs text-ink-500">Link coming from your agent</span>
                      )}
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-xs text-amber-900/70">Signing happens securely in the e-sign tool your agent set up.</p>
              </section>
            )}

            <DealProgressTimeline
              phase={active.phase}
              subphase={(active as any).subphase ?? null}
              kind={(active as any).kind ?? null}
              flavor={flavor}
              brandColor={brandColor}
              phaseLabels={phaseLabels}
              phaseMessages={phaseMessages}
            />

            {/* SELLER - the home(s) being sold. */}
            {isSeller && (
              <Section
                title={
                  (myListings || []).length > 1
                    ? 'Your listings'
                    : `Your ${terms.property} for ${t.lease ? 'lease' : 'sale'}`
                }
                flush
              >
                {(myListings || []).length === 0 ? (
                  <div className="px-5 pb-5">
                    <p className="text-sm text-ink-600">
                      Add the {terms.property} you&apos;re {t.lease ? 'leasing' : 'selling'} and your agent takes it from
                      there — you&apos;ll see its status, showings and {terms.offers} as things move. You can attach
                      documents or photos now too.
                    </p>
                    <SellerAddListing brandColor={brandColor} hasListings={false} flavor={flavor} />
                  </div>
                ) : (
                  <>
                    <ul className="divide-y divide-ink-100 border-t border-ink-100">
                      {(myListings as any[]).map((h) => (
                        <li key={h.id}>
                          <Link href={`/client/houses/${h.id}`} className="flex items-center gap-4 px-5 py-4 transition-colors hover:bg-ink-50/70">
                            <div className="h-16 w-24 shrink-0 overflow-hidden rounded-lg bg-ink-100">
                              {h.photo_url ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={h.photo_url} alt="" className="h-full w-full object-cover" />
                              ) : null}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-sm font-medium text-ink-900">{h.address}</div>
                              <div className="mt-0.5 text-xs text-ink-500">
                                {[listingStatusLabel(h.listing_status, flavor), ...propertyFacts(h, flavor).slice(0, 1)]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </div>
                              {h.mls_number && (
                                <div className="mt-0.5 text-[11px] font-semibold text-ink-700">FMLS# {h.mls_number}</div>
                              )}
                            </div>
                            <span aria-hidden className="text-ink-300">›</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                    {(myListings as any[]).some((x) => x.mls_number) && <FmlsDisclaimer />}
                    <div className="border-t border-ink-100 px-5 py-4">
                      <SellerAddListing brandColor={brandColor} hasListings={true} flavor={flavor} />
                    </div>
                  </>
                )}
              </Section>
            )}

            {/* SELLER - offers the agent logged on the listing. */}
            {isSeller && (myOffers || []).length > 0 && (
              <Section
                title={`${terms.Offers} on your ${terms.property}`}
                count={(myOffers || []).length}
                description="Your agent manages these — talk to them about how you'd like to respond."
              >
                <ul className="-my-1 divide-y divide-ink-100">
                  {(myOffers as any[]).map((o) => (
                    <li key={o.id} className="py-3">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <div className="text-base font-semibold tabular-nums text-ink-900">
                          {o.amount != null
                            ? t.lease
                              ? formatRent(o.amount, o.rate_basis || defaultRentBasis(flavor))
                              : money(o.amount)
                            : terms.Offer}
                        </div>
                        <span
                          className="rounded-full px-2 py-0.5 text-xs font-medium"
                          style={{ backgroundColor: accent + '15', color: accent }}
                        >
                          {offerStatusLabel(o.status)}
                        </span>
                      </div>
                      <div className="mt-0.5 text-xs text-ink-500">
                        {[
                          o.buyer_name ? `From ${o.buyer_name}` : null,
                          o.buyer_agent ? `Agent: ${o.buyer_agent}` : null,
                          t.lease ? formatTerm(o.term_months) : o.financing || null,
                          o.earnest_money != null ? `${money(o.earnest_money)} ${t.lease ? 'deposit' : 'earnest'}` : null,
                          o.offer_date ? formatDateOnly(o.offer_date) : null,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                      {o.notes && <p className="mt-1.5 whitespace-pre-wrap text-sm text-ink-600">{o.notes}</p>}
                    </li>
                  ))}
                </ul>
              </Section>
            )}

            {/* BUYER - the home they and their agent agreed on. */}
            {agreedHouse && !isSeller && (
              <Link
                href={`/client/houses/${(agreedHouse as any).id}`}
                className="flex items-center gap-4 rounded-2xl border bg-white p-4 transition-colors hover:bg-ink-50/50"
                style={{ borderColor: accent }}
              >
                <div className="h-20 w-28 shrink-0 overflow-hidden rounded-xl bg-ink-100 sm:w-36">
                  {(agreedHouse as any).photo_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={(agreedHouse as any).photo_url} alt="" className="h-full w-full object-cover" />
                  ) : null}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-medium" style={{ color: accent }}>
                    {t.lease ? `The ${terms.property} you picked` : `The ${terms.property} you want`}
                  </div>
                  <div className="mt-0.5 truncate text-base font-semibold text-ink-900">{(agreedHouse as any).address}</div>
                  {propertyFacts(agreedHouse as any, flavor).length > 0 ? (
                    <div className="mt-0.5 text-sm text-ink-500">
                      {propertyFacts(agreedHouse as any, flavor).join(' · ')}
                    </div>
                  ) : null}
                </div>
                <span aria-hidden className="text-ink-300">›</span>
              </Link>
            )}

            {/* The group thread for everyone on the deal (the 1:1 with the
                agent lives under Messages). */}
            <DealChat
              searchId={active.id}
              me={{ userId: me.user_id, name: me.full_name }}
              initialMessages={dealChatMessages}
              canPost={true}
            />

            {feed && feed.length > 0 && (
              <Section title="Recent updates">
                <ol className="space-y-2.5">
                  {feed.map((f: any) => (
                    <li key={f.id} className="flex items-baseline gap-3 text-sm">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-ink-300" />
                      <span className="min-w-0 flex-1 text-ink-600">
                        <span className="font-medium text-ink-900">{f.actor?.full_name || 'Your agent'}</span>{' '}
                        {humanizeAction(f.action, flavor)}
                        {f.target ? (
                          <>
                            {' '}
                            <span className="font-medium text-ink-800">
                              {prettyTarget(f.action, f.target, flavor)}
                            </span>
                          </>
                        ) : null}
                      </span>
                      <span className="shrink-0 text-xs text-ink-400">{timeAgo(f.created_at)}</span>
                    </li>
                  ))}
                </ol>
              </Section>
            )}
          </div>

          <aside className="min-w-0 space-y-6">
            {realtor && (
              <Section title="Your agent">
                <div className="flex items-center gap-3">
                  <Avatar name={realtor.full_name || realtor.email} size={40} color={accent} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium text-ink-900">{realtor.full_name || realtor.email}</div>
                    {realtor.email && (
                      <a href={'mailto:' + realtor.email} className="block truncate text-xs text-ink-500 hover:text-ink-900">
                        {realtor.email}
                      </a>
                    )}
                  </div>
                </div>
                <Link
                  href="/client/messages"
                  className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium text-white transition-opacity hover:opacity-90"
                  style={{ backgroundColor: accent }}
                >
                  Message {realtor.full_name ? realtor.full_name.split(' ')[0] : 'your agent'}
                </Link>
              </Section>
            )}

            <Section
              title="Key dates"
              count={(dates || []).length || null}
              action={
                calendarFeed ? (
                  <a href={calendarFeed.replace(/^https:\/\//, 'webcal://')} className="btn-ghost px-2.5 py-1 text-xs">
                    Subscribe
                  </a>
                ) : undefined
              }
            >
              <CalendarView events={calEvents} accent={accent} bare />
              {dates && dates.length > 0 && (
                <ul className="mt-4 divide-y divide-ink-100 border-t border-ink-100">
                  {(dates as any[]).map((d) => {
                    const past = String(d.date).slice(0, 10) < todayYmd || !!d.completed_at;
                    return (
                      <li key={d.id} className="flex items-baseline justify-between gap-3 py-2.5 text-sm">
                        <span className={past ? 'text-ink-400' : 'font-medium text-ink-900'}>{d.label}</span>
                        <span className={'shrink-0 text-right text-xs ' + (past ? 'text-ink-400' : 'font-medium text-ink-600')}>
                          {formatDateOnly(d.date)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Section>

            {tours && tours.length > 0 && (
              <Section title="Upcoming tours" count={tours.length} flush>
                <ul className="divide-y divide-ink-100 border-t border-ink-100">
                  {(tours as any[]).map((t) => {
                    const dt = new Date(t.requested_at);
                    return (
                      <li key={t.id} className="px-5 py-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 truncate text-sm font-medium text-ink-900">{t.house?.address || 'A ' + terms.property}</div>
                          <span
                            className={
                              'shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ' +
                              (t.status === 'confirmed' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800')
                            }
                          >
                            {t.status === 'confirmed' ? 'Confirmed' : 'Requested'}
                          </span>
                        </div>
                        <div className="mt-0.5 text-xs text-ink-500">
                          <LocalDateTime
                            value={t.requested_at}
                            dateOptions={{ weekday: 'short', month: 'short', day: 'numeric' }}
                            timeOptions={{ hour: 'numeric', minute: '2-digit' }}
                            separator=" · "
                          />{' '}
                          · {countdownLabel(dt)}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </Section>
            )}

            {memberDealsSection}
          </aside>
        </div>
      )}
    </main>
  );
}

function countdownLabel(d: Date): string {
  const ms = d.getTime() - Date.now();
  if (ms <= 0) return 'now';
  const mins = Math.round(ms / 60000);
  if (mins < 60) return `in ${mins} min`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `in ${hours} hr${hours === 1 ? '' : 's'}`;
  const days = Math.round(hours / 24);
  if (days < 14) return `in ${days} day${days === 1 ? '' : 's'}`;
  const weeks = Math.round(days / 7);
  return `in ${weeks} week${weeks === 1 ? '' : 's'}`;
}

/** "Buying a home", "Leasing your space", … under the greeting. */
function clientHeadline(f: DealFlavor): string {
  const t = dealType(f);
  const seller = t.side === 'seller';
  switch (t.key) {
    case 'com_sale':
      return seller ? 'Selling your property' : 'Buying a property';
    case 'res_lease':
      return seller ? 'Leasing your rental' : 'Finding a rental';
    case 'com_lease':
      return seller ? 'Leasing your space' : 'Finding a space';
    default:
      return seller ? 'Selling your home' : 'Buying a home';
  }
}

function humanizeAction(action: string, flavor: DealFlavor): string {
  const noun = dealTerms(flavor).property;
  switch (action) {
    case 'deal_created':
      return 'started your deal';
    case 'phase_change':
    case 'phase_changed':
      return 'moved your deal to';
    case 'deal_type_changed':
      return 'set your deal up as';
    case 'house_added':
      return `added a ${noun}:`;
    case 'house_updated':
      return `updated the ${noun}:`;
    case 'house_agreed':
      return `confirmed the ${noun}:`;
    case 'tour_confirmed':
      return 'confirmed a tour of';
    case 'tour_declined':
      return 'declined a tour of';
    case 'tour_requested':
      return 'requested a tour of';
    case 'document_uploaded':
    case 'uploaded':
      return 'shared';
    case 'important_date_added':
      return 'added a date:';
    case 'deadline_completed':
      return 'marked done:';
    case 'deadline_reopened':
      return 'reopened:';
    case 'buyer_added':
      return 'added ' + roleLabelFor('buyer', flavor).toLowerCase();
    case 'seller_added':
      return 'added ' + roleLabelFor('seller', flavor).toLowerCase();
    case 'property_manager_added':
      return 'added property manager';
    case 'participant_updated':
      return 'updated';
    case 'alert':
      return 'sent an alert:';
    case 'attorney_added':
      return 'added attorney';
    case 'co_realtor_added':
      return 'added co-realtor';
    case 'docusign_linked':
      return 'added a document to sign';
    case 'message':
      return 'sent a message';
    case 'deal_fell_through':
      return 'reopened the deal after it fell through';
    case 'deal_updated':
      return dealType(flavor).lease ? 'updated the lease terms:' : 'updated the deal numbers:';
    default:
      return action.replace(/_/g, ' ');
  }
}

function prettyTarget(action: string, target: string, flavor: DealFlavor) {
  if (action === 'deal_created' || action === 'deal_fell_through' || action === 'docusign_linked' || action === 'message') return '';
  if (action === 'phase_change' || action === 'phase_changed') {
    // Deal-aware: a seller reads "moved your deal to Active · Listed", a
    // tenant "Lease drafting" — never the internal "Awaiting offer".
    return phaseLabelFor(target, flavor);
  }
  if (action === 'deal_type_changed') return target.toLowerCase();
  return target;
}

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60_000);
  if (m < 1) return 'now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  return `${d}d ago`;
}
