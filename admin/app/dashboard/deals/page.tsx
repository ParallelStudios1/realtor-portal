import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getMe, getSupabaseServerClient } from '@/lib/supabaseSsr';
import { getSupabaseServiceRoleClient } from '@/lib/supabaseServer';
import { DealsBoard } from './DealsBoard';
import { PageHeader } from '@/components/ui';
import { dealTerms, isLeaseDeal } from '@/lib/dealKind';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Deals' };

/**
 * Top-level Deals workspace. Replaces the old per-client drill-down as the
 * primary surface for realtors - everyone wants to see "what deals are
 * happening" not "what clients exist". Cards show phase, last activity,
 * principal, and clicking opens the canonical deal view.
 */
export default async function DealsListPage({
  searchParams,
}: {
  searchParams?: { phase?: string; q?: string; view?: string };
}) {
  const me = await getMe();
  if (!me) {
    redirect('/login');
  }
  const supabase = getSupabaseServerClient();

  const phaseFilter = (searchParams?.phase || '').trim();
  const query = (searchParams?.q || '').trim().toLowerCase();
  const view = searchParams?.view === 'board' ? 'board' : 'list';

  let qb = supabase
    .from('client_searches')
    .select(
      `id, name, kind, transaction_type, property_class, lease_rate, lease_rate_basis,
       phase, updated_at, created_at, agreed_price,
       client:users!client_searches_client_id_fkey ( id, full_name, email ),
       realtor:users!client_searches_realtor_id_fkey ( id, full_name, email )`
    )
    .eq('firm_id', me.firm_id!)
    .order('updated_at', { ascending: false });

  if (phaseFilter && phaseFilter !== 'all') {
    qb = qb.eq('phase', phaseFilter);
  }

  const { data: rawDeals } = await qb;

  // GUEST DEALS - cross-firm deals where I'm a participant but the deal is
  // hosted by a DIFFERENT firm. The main query above only returns own-firm
  // deals (firm_id = me.firm_id), so a realtor added to another firm's deal
  // never sees it in their own Deals list without this. We run the lookup
  // with the service-role client because RLS on client_searches wouldn't
  // surface another firm's rows to a plain SSR query, and the participant
  // membership check below is our authorization gate.
  const guestDeals: any[] = [];
  try {
    const service = getSupabaseServiceRoleClient();
    const orClauses = [
      'user_id.eq.' + me.user_id,
      me.email ? 'external_email.ilike.' + me.email : null,
    ]
      .filter(Boolean)
      .join(',');
    const { data: myParts } = await service
      .from('deal_participants')
      .select('search_id')
      .or(orClauses);
    const searchIds = Array.from(
      new Set(((myParts || []) as any[]).map((p) => p.search_id).filter(Boolean))
    );
    if (searchIds.length > 0) {
      let gqb = service
        .from('client_searches')
        .select(
          `id, name, kind, transaction_type, property_class, lease_rate, lease_rate_basis,
           phase, updated_at, created_at, agreed_price, firm_id,
           client:users!client_searches_client_id_fkey ( id, full_name, email ),
           realtor:users!client_searches_realtor_id_fkey ( id, full_name, email ),
           host:firms!client_searches_firm_id_fkey ( name )`
        )
        .in('id', searchIds)
        .neq('firm_id', me.firm_id!)
        .order('updated_at', { ascending: false });
      if (phaseFilter && phaseFilter !== 'all') {
        gqb = gqb.eq('phase', phaseFilter);
      }
      const { data: rawGuests } = await gqb;
      const ownIds = new Set(((rawDeals || []) as any[]).map((d) => d.id));
      for (const g of (rawGuests || []) as any[]) {
        if (ownIds.has(g.id)) continue; // dedupe - own-firm deals already covered
        guestDeals.push({
          ...g,
          _guest: true,
          _hostFirm: (g.host as any)?.name || 'Another firm',
        });
      }
    }
  } catch {
    // Guest deals are additive - never block the main list on this lookup.
  }

  // Merge own-firm + guest deals (own first), deduped by id.
  const mergedRaw = [...((rawDeals || []) as any[]), ...guestDeals];

  // In-memory text filter so the searchbar reacts instantly without a DB roundtrip.
  const deals = mergedRaw.filter((d: any) => {
    if (!query) return true;
    const hay = [
      d.name,
      d.client?.full_name,
      d.client?.email,
      d.realtor?.full_name,
      d.realtor?.email,
      d.phase,
      d.kind,
      dealTerms(d).typeLabel,
      dealTerms(d).flavorLabel,
      d._hostFirm,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return hay.includes(query);
  });

  const byPhase = {
    searching: 0,
    awaiting_offer: 0,
    offer_made: 0,
    counter_offer: 0,
    under_contract: 0,
    closing: 0,
    closed: 0,
  } as Record<string, number>;
  for (const d of mergedRaw) byPhase[d.phase as string] = (byPhase[d.phase as string] || 0) + 1;
  const total = mergedRaw.length;
  const active = total - (byPhase.closed || 0);

  // Does this firm run any leases? Then stage filters name both kinds.
  const { count: leaseCount } = await supabase
    .from('client_searches')
    .select('id', { count: 'exact', head: true })
    .eq('firm_id', me.firm_id!)
    .eq('transaction_type', 'lease');
  const hasLeases = (leaseCount ?? 0) > 0 || guestDeals.some((d) => isLeaseDeal(d));

  return (
    <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
      <PageHeader
        title="Deals"
        description={`${active} active · ${total} total`}
        actions={
          <Link href="/dashboard/deals/new" className="btn-primary">
            <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.25" aria-hidden>
              <path d="M10 4v12M4 10h12" strokeLinecap="round" />
            </svg>
            New deal
          </Link>
        }
      />

      {total === 0 && (
        <section className="surface mb-6 p-6">
          <h2 className="text-base font-semibold text-ink-900">Welcome to {me.firm_name || 'your portal'}</h2>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-ink-500">
            Every deal gets its own workspace: phase tracking, shared documents, numbers, messages,
            and a branded view for your clients. Start a deal and add the people working on it.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href="/dashboard/deals/new" className="btn-primary">
              Start a deal
            </Link>
            {(me as any).firm_type !== 'law_firm' && (
              <Link href="/dashboard/clients/new" className="btn-secondary">
                Invite a client
              </Link>
            )}
            <Link href="/dashboard/branding" className="btn-secondary">
              Set up branding
            </Link>
          </div>
        </section>
      )}

      <DealsBoard
        deals={deals as any}
        counts={byPhase}
        total={total}
        phaseFilter={phaseFilter || 'all'}
        query={query}
        view={view}
        hasLeases={hasLeases}
      />
    </main>
  );
}
