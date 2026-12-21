import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { getMe } from '@/lib/supabaseSsr';
import { getSupabaseServiceRoleClient } from '@/lib/supabaseServer';
import { buildCalendarFeedUrl } from '@/lib/ics';
import { formatDateOnly } from '@/lib/dates';
import {
  dealNumberRows,
  dealTerms,
  dealType,
  formatRent,
  listingStatusLabel,
  isSellerKind,
  nextStepHintFor,
  phaseMessageFor,
  propertyFacts,
  sideLabelFor,
} from '@/lib/dealKind';
import { getDealAccess, filterVisibleDocuments } from '@/lib/dealAccess';
import { DocumentList } from '@/components/DocumentList';
import { DealUpload, type UploadParty } from './DealUpload';
import { DealChat } from '@/components/DealChat';
import { PrivateMessages } from '@/components/PrivateMessages';
import { getPrivateParties } from '@/app/dashboard/deals/[id]/privateActions';
import { getDealChat, type DealChatMessage } from '@/app/dashboard/deals/[id]/chatActions';
import { AuthShell, AuthNotice } from '@/components/AuthShell';
import { SigninLinkForm } from '@/components/SigninLinkForm';
import { logoutAction, switchAccountAction } from '@/app/login/actions';
import { Section, Pill, Avatar, PhaseTrack, KeyValue, money, roleLabel } from '@/components/ui';
import { FmlsListingLine, FmlsDisclaimer } from '@/components/FmlsDisclaimer';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Deal' };

/**
 * The shared deal page — the link in every deal email. Each party (realtor,
 * attorney, buyer, seller, lender, inspector…) gets the same branded page,
 * showing what they're allowed to see.
 *
 *   - Signed out          → sign in, or get a one-time sign-in link by email.
 *   - Signed in, not on it → a plain explanation and a way to switch accounts
 *                            (this used to be a bare 404).
 *   - Host firm staff     → their full workspace (?as=client previews this).
 */
export default async function DealPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams?: { as?: string; sent?: string; email?: string; error?: string; notice?: string };
}) {
  const dealPath = '/deal/' + params.id;
  const service = getSupabaseServiceRoleClient();

  const { data: deal } = await service
    .from('client_searches')
    .select(
      `id, name, phase, kind, transaction_type, property_class, property_type,
       agreed_price, closing_amount, earnest_money,
       commission_pct, commission_amount, contract_url, docusign_envelope_url, attorney_email, attorney_name,
       lease_rate, lease_rate_basis, lease_term_months, lease_start, lease_end, lease_type,
       leased_sf, security_deposit, ti_allowance_psf, free_rent_months, rent_escalation_pct,
       attorney_phone, created_at, closing_date, offer_house_id, house_agreed_at,
       orchestrated_by, firm_id,
       firm:firms ( id, name, logo_url, brand_color, accent_color, tagline ),
       client:users!client_searches_client_id_fkey ( id, full_name, email, phone ),
       realtor:users!client_searches_realtor_id_fkey ( id, full_name, email, phone )`
    )
    .eq('id', params.id)
    .maybeSingle();
  if (!deal) notFound();
  const d = deal as any;
  const brandInfo = {
    name: d.firm?.name || 'Realtor Portal',
    logoUrl: d.firm?.logo_url || null,
    color: d.firm?.brand_color || null,
    tagline: d.firm?.tagline || null,
  };

  const me = await getMe();

  // ---- Signed out -------------------------------------------------------
  if (!me?.user_id) {
    return (
      <AuthShell brand={brandInfo}>
        {searchParams?.sent === '1' ? (
          <>
            <h1 className="text-2xl font-semibold tracking-tight text-ink-900">Check your email</h1>
            <p className="mt-1.5 text-sm text-ink-500">
              If {searchParams.email || 'that address'} is on this deal, a link is on its way. It
              opens the deal directly and works once.
            </p>
            <Link
              href={dealPath}
              className="btn-secondary mt-6 w-full"
            >
              Use a different email
            </Link>
          </>
        ) : (
          <>
            <h1 className="text-2xl font-semibold tracking-tight text-ink-900">
              Sign in to open this deal
            </h1>
            <p className="mt-1.5 text-sm text-ink-500">
              Use the email address this deal was shared with. We&rsquo;ll send you a link that
              signs you in — no password needed.
            </p>
            {(searchParams?.error || searchParams?.notice) && (
              <div className="mt-5">
                <AuthNotice tone={searchParams?.error ? 'error' : 'neutral'}>
                  {searchParams?.error || searchParams?.notice}
                </AuthNotice>
              </div>
            )}
            <div className="mt-6">
              <SigninLinkForm
                next={dealPath}
                back={dealPath}
                dealId={params.id}
                defaultEmail={searchParams?.email}
              />
            </div>
            <div className="my-5 flex items-center gap-3 text-xs text-ink-400">
              <span className="h-px flex-1 bg-ink-200" />
              or
              <span className="h-px flex-1 bg-ink-200" />
            </div>
            <Link
              href={'/login?next=' + encodeURIComponent(dealPath)}
              className="btn-secondary w-full"
            >
              Sign in with a password
            </Link>
          </>
        )}
      </AuthShell>
    );
  }

  // ---- Access -----------------------------------------------------------
  const access = await getDealAccess(params.id, me);
  if (!access) notFound();
  const preview = access.isHostStaff && searchParams?.as === 'client';
  if (access.isHostStaff && !preview) redirect('/dashboard/deals/' + params.id);

  if (!access.hasAccess) {
    return (
      <AuthShell brand={brandInfo}>
        <h1 className="text-2xl font-semibold tracking-tight text-ink-900">
          This deal wasn&rsquo;t shared with this account
        </h1>
        <p className="mt-1.5 text-sm leading-relaxed text-ink-500">
          You&rsquo;re signed in as <span className="font-medium text-ink-800">{me.email}</span>,
          but the invitation went to a different email address. Switch to that account, or have
          a sign-in link sent to it.
        </p>
        {searchParams?.sent === '1' && (
          <div className="mt-5">
            <AuthNotice tone="success">
              If {searchParams.email || 'that address'} is on this deal, a sign-in link is on its
              way to it.
            </AuthNotice>
          </div>
        )}
        <form action={switchAccountAction} className="mt-6">
          <input type="hidden" name="next" value={dealPath} />
          <button type="submit" className="btn-primary w-full">
            Sign in with a different account
          </button>
        </form>
        <div className="mt-6 border-t border-ink-100 pt-5">
          <SigninLinkForm
            next={dealPath}
            back={dealPath}
            dealId={params.id}
            label="Send a sign-in link to that address"
          />
        </div>
        <p className="mt-5 text-xs leading-relaxed text-ink-400">
          Still stuck? Ask whoever runs the deal to add {me.email} as a party.
        </p>
      </AuthShell>
    );
  }

  // ---- Data -------------------------------------------------------------
  const myEmail = (me.email || '').toLowerCase();
  const brand = d.firm?.brand_color || '#0F172A';
  const isSeller = isSellerKind(d);
  const t = dealType(d);
  const terms = dealTerms(d);

  // Preview shows exactly what the principal client sees.
  const viewer = preview
    ? { user_id: d.client?.id || '00000000-0000-0000-0000-000000000000', email: d.client?.email || null }
    : { user_id: me.user_id, email: me.email };
  const can = preview
    ? { docs: true, fin: true, msgs: true, dates: true }
    : {
        docs: access.canSeeDocuments,
        fin: access.canSeeFinancials,
        msgs: access.canSeeMessages,
        dates: access.canSeeDates,
      };

  const { data: participants } = await service
    .from('deal_participants')
    .select('*')
    .eq('search_id', params.id)
    .order('created_at');
  const parts = (participants as any[] | null) || [];

  // House scoping: a party tied to one house (e.g. the other side's seller)
  // sees only that house, never the buyer's other candidates.
  const scopedHouseId: string | null =
    !preview && !access.isPrincipalClient ? access.participant?.house_id || null : null;
  let housesQuery = service
    .from('houses')
    .select(
      'id, address, list_price, status, listing_status, photo_url, is_under_contract, mls_number, fmls_updated_at, bedrooms, bathrooms, square_feet, ' +
        'property_type, units, building_class, cap_rate, clear_height_ft, loading_docks, lease_rate, lease_rate_basis, lease_type'
    )
    .eq('search_id', params.id);
  if (scopedHouseId) housesQuery = housesQuery.eq('id', scopedHouseId);

  const [{ data: dates }, { data: rawDocs }, { data: houses }, { data: envelopes }] = await Promise.all([
    can.dates
      ? service
          .from('important_dates')
          .select('id, label, date, notes, event_time, location, things_to_bring, completed_at')
          .eq('search_id', params.id)
          .order('date', { ascending: true })
      : Promise.resolve({ data: [] as any[] }),
    can.docs
      ? service
          .from('documents')
          .select('id, name, mime_type, created_at, storage_path, folder, visibility, uploaded_by')
          .eq('search_id', params.id)
          .order('created_at', { ascending: false })
      : Promise.resolve({ data: [] as any[] }),
    housesQuery.order('created_at', { ascending: false }),
    service
      .from('esign_envelopes')
      .select('id, envelope_url, status, recipients, document_id, completed_at, created_at')
      .eq('search_id', params.id)
      .order('created_at', { ascending: false }),
  ]);
  const documents = await filterVisibleDocuments((rawDocs as any[]) || [], viewer, false);

  let dealChatMessages: DealChatMessage[] = [];
  if (can.msgs && !preview) {
    const chat = await getDealChat(params.id);
    if (chat.ok) dealChatMessages = chat.messages;
  }
  const privateRes =
    can.msgs && !preview ? await getPrivateParties(params.id) : { ok: false as const, error: '' };
  const privateParties = privateRes.ok ? privateRes.parties : [];

  const agreedHouse =
    d.house_agreed_at && d.offer_house_id
      ? ((houses as any[]) || []).find((h) => h.id === d.offer_house_id) || null
      : null;

  // Who's on the deal, deduplicated by email.
  type Person = { key: string; name: string; role: string; email?: string | null; phone?: string | null; isYou: boolean; represents?: string | null };
  const people: Person[] = [];
  const seenPeople = new Set<string>();
  const addPerson = (p: Person) => {
    const k = (p.email || p.key).toLowerCase();
    if (seenPeople.has(k)) return;
    seenPeople.add(k);
    people.push(p);
  };
  if (d.client)
    addPerson({
      key: 'client',
      name: d.client.full_name || d.client.email,
      role: terms.clientRole,
      email: d.client.email,
      phone: d.client.phone,
      isYou: d.client.id === me.user_id,
    });
  if (d.realtor)
    addPerson({
      key: 'realtor',
      name: d.realtor.full_name || d.realtor.email,
      role: 'Realtor',
      email: d.realtor.email,
      phone: d.realtor.phone,
      isYou: d.realtor.id === me.user_id,
    });
  for (const p of parts) {
    addPerson({
      key: p.id,
      name: p.external_name || p.external_email || roleLabel(p.role, d),
      role: roleLabel(p.role, d),
      email: p.external_email,
      phone: p.external_phone,
      represents: p.represents,
      isYou: p.user_id === me.user_id || (!!p.external_email && p.external_email.toLowerCase() === myEmail),
    });
  }
  if (d.attorney_email)
    addPerson({
      key: 'attorney',
      name: d.attorney_name || d.attorney_email,
      role: 'Attorney',
      email: d.attorney_email,
      phone: d.attorney_phone,
      isYou: String(d.attorney_email).toLowerCase() === myEmail,
    });

  // People an uploader can share a restricted document with.
  const uploadParties: UploadParty[] = people
    .filter((p) => !p.isYou && !!p.email)
    .map((p) => ({
      key: 'email:' + String(p.email).toLowerCase(),
      label: `${p.name} · ${p.role}`,
      userId:
        p.key === 'client'
          ? d.client?.id || null
          : p.key === 'realtor'
            ? d.realtor?.id || null
            : parts.find((x) => x.id === p.key)?.user_id || null,
      email: p.email || null,
    }));

  const myRole = preview
    ? terms.clientRole
    : access.isPrincipalClient
      ? terms.clientRole
      : access.participant
        ? roleLabel(access.participant.role, d)
        : access.isAttorney
          ? 'Attorney'
          : 'Party';

  const title =
    d.client?.full_name ||
    d.name ||
    agreedHouse?.address ||
    (isSeller ? 'Your listing' : 'Your deal');
  const subtitleBits = [
    terms.typeLabel,
    d.name && d.name !== title ? d.name : null,
    agreedHouse && agreedHouse.address !== title ? agreedHouse.address : null,
  ].filter(Boolean);

  const message = phaseMessageFor(d.phase, d);
  const nextHint = nextStepHintFor(d.phase, d);
  // Numbers a party with financial access sees. Offers, counters, and the
  // buyer's target are negotiation positions, so they stay with the team.
  const numberRows = dealNumberRows(d, (iso) => formatDateOnly(iso), {
    sqft: agreedHouse?.square_feet ?? null,
  }).filter((r) => !['buyer_desired_offer', 'offer_amount', 'counter_offer_amount'].includes(r.key));
  const calendarFeed = buildCalendarFeedUrl(params.id);
  const legacySigning = d.docusign_envelope_url && (envelopes || []).length === 0;

  return (
    <div className="min-h-screen bg-ink-50">
      {/* Firm bar */}
      <header className="border-b border-ink-200/80 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            {d.firm?.logo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={d.firm.logo_url}
                alt=""
                className="h-9 w-9 rounded-lg bg-white object-contain p-0.5 ring-1 ring-ink-200"
              />
            ) : (
              <span
                className="flex h-9 w-9 items-center justify-center rounded-lg text-sm font-semibold text-white"
                style={{ backgroundColor: brand }}
              >
                {(d.firm?.name || '?').slice(0, 1)}
              </span>
            )}
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold text-ink-900">{d.firm?.name}</div>
              <div className="truncate text-xs text-ink-500">You&rsquo;re the {myRole.toLowerCase()} on this deal</div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden max-w-[220px] truncate text-xs text-ink-500 sm:inline">{me.email}</span>
            <form action={logoutAction}>
              <button className="btn-ghost px-2.5 py-1.5 text-xs">Sign out</button>
            </form>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        {preview && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-ink-200 bg-white px-4 py-3 text-sm">
            <span className="text-ink-700">
              Preview — this is what {d.client?.full_name || 'the client'} sees.
            </span>
            <Link href={'/dashboard/deals/' + params.id} className="font-medium text-ink-900 hover:underline">
              Back to the workspace
            </Link>
          </div>
        )}

        {/* Summary */}
        <section className="rounded-2xl border border-ink-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="text-sm text-ink-500">{subtitleBits.join(' · ')}</p>
              <h1 className="mt-1 text-2xl font-semibold tracking-tight text-ink-900 sm:text-[28px]">
                {title}
              </h1>
            </div>
            {can.dates && d.closing_date ? (
              <div className="rounded-xl border border-ink-200 px-3.5 py-2 text-right">
                <div className="text-xs text-ink-500">{terms.Closing}</div>
                <div className="text-sm font-semibold text-ink-900">{formatDateOnly(d.closing_date)}</div>
              </div>
            ) : null}
          </div>
          <div className="mt-5">
            <PhaseTrack phase={d.phase} flavor={d} accent={brand} />
          </div>
          {(message || nextHint) && (
            <p className="mt-4 text-sm leading-relaxed text-ink-600">
              {message}
              {nextHint ? <span className="text-ink-500"> {nextHint}</span> : null}
            </p>
          )}
        </section>

        <div className="mt-6 grid gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            {agreedHouse && (
              <Section title={isSeller ? 'The ' + terms.property : terms.agreedLabel}>
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                  <div className="h-28 w-full shrink-0 overflow-hidden rounded-xl bg-ink-100 sm:h-24 sm:w-36">
                    {agreedHouse.photo_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={agreedHouse.photo_url} alt="" className="h-full w-full object-cover" />
                    ) : null}
                  </div>
                  <div className="min-w-0">
                    <div className="text-base font-semibold text-ink-900">{agreedHouse.address}</div>
                    <div className="mt-1 text-sm text-ink-500">
                      {[
                        t.lease
                          ? can.fin && d.lease_rate
                            ? `Agreed at ${formatRent(d.lease_rate, d.lease_rate_basis)}`
                            : propertyFacts(agreedHouse, d)[0] && agreedHouse.lease_rate != null
                              ? propertyFacts(agreedHouse, d)[0]
                              : null
                          : can.fin && d.agreed_price
                            ? `Agreed at ${money(d.agreed_price)}`
                            : money(agreedHouse.list_price),
                        ...propertyFacts(agreedHouse, d, { price: false }),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                    {agreedHouse.mls_number && (
                      <FmlsListingLine mlsNumber={agreedHouse.mls_number} updatedAt={agreedHouse.fmls_updated_at} />
                    )}
                  </div>
                </div>
              </Section>
            )}

            {can.docs && (
              <Section
                id="documents"
                title="Documents"
                count={documents.length}
                action={
                  !preview ? (
                    <DealUpload searchId={params.id} parties={uploadParties} allowTeamOnly={false} />
                  ) : null
                }
              >
                <DocumentList documents={documents as any} />
              </Section>
            )}

            {((envelopes || []).length > 0 || legacySigning) && (
              <Section title="Signatures" count={(envelopes || []).length || 1}>
                <ul className="-mx-1 divide-y divide-ink-100">
                  {legacySigning && (
                    <li className="flex items-center justify-between gap-3 px-1 py-3">
                      <span className="text-sm font-medium text-ink-900">Signing link</span>
                      <a
                        href={d.docusign_envelope_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn-primary px-3 py-1.5 text-xs"
                      >
                        Open
                      </a>
                    </li>
                  )}
                  {((envelopes as any[]) || []).map((env) => {
                    const rec: any = env.recipients;
                    const recLabel = Array.isArray(rec) ? rec.find((r: any) => r?.label)?.label : rec?.label;
                    const signers: any[] = Array.isArray(rec)
                      ? rec.filter((r: any) => r?.key || r?.name)
                      : Array.isArray(rec?.signers)
                        ? rec.signers
                        : [];
                    const label =
                      recLabel ||
                      documents.find((x: any) => x.id === env.document_id)?.name ||
                      'Signing link';
                    const signed = env.status === 'completed';
                    const myKeys = new Set(
                      [
                        'client:' + me.user_id,
                        'realtor:' + me.user_id,
                        access.participant ? 'participant:' + access.participant.id : null,
                      ].filter(Boolean) as string[]
                    );
                    const mySigner = signers.find((s: any) => myKeys.has(s?.key));
                    const iMustSign = !!mySigner && !mySigner.signed && !signed;
                    return (
                      <li key={env.id} className="px-1 py-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="truncate text-sm font-medium text-ink-900">{label}</div>
                            <div className="mt-0.5 flex items-center gap-2 text-xs text-ink-500">
                              <Pill tone={signed ? 'green' : 'amber'}>{signed ? 'Signed' : 'Awaiting signatures'}</Pill>
                              {signers.length > 0 && (
                                <span>
                                  {signers.filter((s) => s.signed).length} of {signers.length} signed
                                </span>
                              )}
                            </div>
                          </div>
                          {env.envelope_url && !signed && (
                            <a
                              href={env.envelope_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={iMustSign ? 'btn-primary px-3 py-1.5 text-xs' : 'btn-secondary px-3 py-1.5 text-xs'}
                            >
                              {iMustSign ? 'Sign now' : 'Open'}
                            </a>
                          )}
                        </div>
                        {signers.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {signers.map((s: any, i: number) => (
                              <Pill key={s.key || i} tone={s.signed ? 'green' : 'neutral'}>
                                {s.name}
                                {myKeys.has(s?.key) ? ' (you)' : ''}
                              </Pill>
                            ))}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </Section>
            )}

            {can.dates && (
              <Section
                title="Key dates"
                count={(dates || []).length}
                action={
                  calendarFeed && (dates || []).length > 0 ? (
                    <a
                      href={calendarFeed.replace(/^https:\/\//, 'webcal://')}
                      className="btn-ghost px-2.5 py-1.5 text-xs"
                    >
                      Add all to calendar
                    </a>
                  ) : null
                }
              >
                {(dates || []).length === 0 ? (
                  <p className="py-4 text-center text-sm text-ink-500">No dates yet.</p>
                ) : (
                  <ul className="-mx-1 divide-y divide-ink-100">
                    {((dates as any[]) || []).map((dd) => {
                      const dt = new Date(String(dd.date).slice(0, 10) + 'T12:00:00Z');
                      const done = !!dd.completed_at;
                      return (
                        <li key={dd.id} className="flex gap-4 px-1 py-3">
                          <div className="flex w-12 shrink-0 flex-col items-center rounded-xl border border-ink-200 py-1.5">
                            <span className="text-xs font-medium text-ink-500">
                              {dt.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })}
                            </span>
                            <span className="text-lg font-semibold leading-none text-ink-900">
                              {dt.toLocaleDateString('en-US', { day: 'numeric', timeZone: 'UTC' })}
                            </span>
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className={'text-sm font-medium ' + (done ? 'text-ink-400 line-through' : 'text-ink-900')}>
                                {dd.label}
                              </span>
                              {done && <Pill tone="green">Done</Pill>}
                            </div>
                            <div className="mt-0.5 space-y-0.5 text-xs text-ink-500">
                              {dd.event_time && <div>{formatTime(dd.event_time)}</div>}
                              {dd.location && <div>{dd.location}</div>}
                              {dd.things_to_bring && <div>Bring: {dd.things_to_bring}</div>}
                              {dd.notes && <div className="text-ink-400">{dd.notes}</div>}
                            </div>
                          </div>
                          <a
                            href={`/api/calendar/event/${dd.id}`}
                            className="self-start text-xs font-medium text-ink-500 hover:text-ink-900"
                          >
                            Add to calendar
                          </a>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Section>
            )}

            {can.msgs && !preview && (
              <DealChat
                searchId={params.id}
                me={{ userId: me.user_id, name: me.full_name }}
                initialMessages={dealChatMessages}
                canPost
              />
            )}

            {can.msgs && !preview && privateParties.length > 0 && (
              <Section title="Private messages" description="Only you and the person you pick can see these.">
                <PrivateMessages searchId={params.id} parties={privateParties} accent={brand} />
              </Section>
            )}
          </div>

          <aside className="space-y-6">
            {can.fin && (
              <Section title={t.lease ? 'Lease terms' : 'Numbers'}>
                {numberRows.length === 0 && !d.contract_url ? (
                  <p className="text-sm text-ink-500">
                    {t.lease
                      ? 'The rent and lease terms show up here once they are agreed.'
                      : `Terms show up here once ${t.commercial ? 'a price' : 'an offer'} is agreed.`}
                  </p>
                ) : (
                  <dl className="-my-1 divide-y divide-ink-100">
                    {numberRows.map((r) => (
                      <KeyValue key={r.key} label={r.label} value={r.value} />
                    ))}
                  </dl>
                )}
                {d.contract_url && (
                  <a
                    href={d.contract_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-secondary mt-4 w-full text-sm"
                  >
                    {t.lease ? 'View the lease' : 'View the contract'}
                  </a>
                )}
              </Section>
            )}

            <Section title="People" count={people.length}>
              <ul className="-mx-1 space-y-1">
                {people.map((p) => (
                  <li key={p.key} className="flex items-start gap-3 rounded-xl px-1 py-2">
                    <Avatar name={p.name} size={34} color={p.isYou ? brand : null} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-medium text-ink-900">{p.name}</span>
                        {p.isYou && <span className="text-xs text-ink-400">(you)</span>}
                      </div>
                      <div className="text-xs text-ink-500">
                        {p.role}
                        {p.represents ? ` · ${sideLabelFor(p.represents, d)}` : ''}
                      </div>
                      <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs">
                        {p.email && !p.isYou && (
                          <a href={`mailto:${p.email}`} className="truncate text-ink-600 hover:text-ink-900">
                            {p.email}
                          </a>
                        )}
                        {p.phone && !p.isYou && (
                          <a href={`tel:${p.phone}`} className="text-ink-600 hover:text-ink-900">
                            {p.phone}
                          </a>
                        )}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </Section>

            {(houses || []).length > 0 && !(agreedHouse && (houses || []).length === 1) && (
              <Section title={isSeller ? 'Listing' : terms.Properties} count={(houses || []).length} flush>
                <ul className="divide-y divide-ink-100 px-5 pb-2">
                  {((houses as any[]) || []).map((h) => (
                    <li key={h.id} className="flex items-center gap-3 py-3">
                      <div className="h-11 w-14 shrink-0 overflow-hidden rounded-lg bg-ink-100">
                        {h.photo_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={h.photo_url} alt="" className="h-full w-full object-cover" loading="lazy" />
                        ) : null}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium text-ink-900">{h.address}</div>
                        <div className="text-xs text-ink-500">
                          {[
                            ...propertyFacts(h, d),
                            isSeller
                              ? listingStatusLabel(h.listing_status, d)
                              : agreedHouse?.id === h.id
                                ? 'Agreed'
                                : null,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                        {h.mls_number && <FmlsListingLine mlsNumber={h.mls_number} updatedAt={h.fmls_updated_at} />}
                      </div>
                    </li>
                  ))}
                </ul>
                {((houses as any[]) || []).some((h) => h.mls_number) && <FmlsDisclaimer />}
              </Section>
            )}
            {agreedHouse?.mls_number && (houses || []).length === 1 && (
              <div className="rounded-2xl border border-ink-200/80 bg-white">
                <FmlsDisclaimer />
              </div>
            )}
          </aside>
        </div>

        <p className="mt-10 text-center text-xs text-ink-400">
          {d.firm?.name} · Powered by Realtor Portal
        </p>
      </main>
    </div>
  );
}

function formatTime(t: string): string {
  const [h, m] = String(t).split(':');
  const hi = Number(h);
  const mi = Number(m || 0);
  if (!Number.isFinite(hi)) return t;
  const h12 = ((hi + 11) % 12) + 1;
  return `${h12}:${mi < 10 ? '0' : ''}${mi} ${hi < 12 ? 'AM' : 'PM'}`;
}
