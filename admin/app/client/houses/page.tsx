import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getMe, getSupabaseServerClient } from '@/lib/supabaseSsr';
import { SellerAddListing } from '../SellerAddListing';
import { dealTerms, dealType, listingStatusLabel, propertyFacts, type DealFlavor } from '@/lib/dealKind';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Houses' };

export default async function ClientHousesPage() {
  const me = await getMe();
  if (!me) {
    redirect('/login');
  }
  const supabase = getSupabaseServerClient();

  // Find this client's active searches → all houses across them. We also
  // pull each search's phase + offer_house_id so we can flag the home they
  // actually bought once a deal closes ("Your home" badge).
  const { data: searches } = await supabase
    .from('client_searches')
    .select('id, phase, offer_house_id, kind, transaction_type, property_class, created_at')
    .eq('client_id', me.user_id)
    .order('created_at', { ascending: false });

  const searchIds = (searches || []).map((s: any) => s.id);
  const isSeller =
    (searches || []).length > 0 &&
    (searches || []).every((s: any) => s.kind === 'seller');
  // Each property reads in its own deal's terms (home, space, rental…).
  const searchById = new Map<string, any>((searches || []).map((s: any) => [s.id, s]));
  const flavors = new Set((searches || []).map((s: any) => dealType(s).key + ':' + dealType(s).side));
  const single: DealFlavor = flavors.size === 1 ? (searches as any[])[0] : null;
  const pageTerms = single ? dealTerms(single) : null;
  const lease = single ? dealType(single).lease : false;
  const latestSellerDeal = (searches || []).find((s: any) => s.kind === 'seller') || null;
  // Map of house id -> 'closed-home' | 'pending-home' | undefined
  const homeBadge = new Map<string, 'closed-home' | 'pending-home'>();
  for (const s of (searches || []) as any[]) {
    if (!s.offer_house_id) continue;
    if (s.phase === 'closed') homeBadge.set(s.offer_house_id, 'closed-home');
    else if (
      s.phase === 'under_contract' ||
      s.phase === 'closing' ||
      s.phase === 'offer_made' ||
      s.phase === 'counter_offer'
    )
      homeBadge.set(s.offer_house_id, 'pending-home');
  }

  const { data: houses } = searchIds.length
    ? await supabase
        .from('houses')
        .select(
          'id, search_id, address, list_price, bedrooms, bathrooms, square_feet, photo_url, status, listing_status, created_at, listing_url, notes, ' +
            'property_type, units, building_class, cap_rate, clear_height_ft, loading_docks, lease_rate, lease_rate_basis, lease_type'
        )
        .in('search_id', searchIds)
        .order('created_at', { ascending: false })
    : { data: [] as any[] };

  return (
    <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
      <header className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight text-ink-900 sm:text-[28px]">
          {isSeller
            ? pageTerms
              ? `${pageTerms.Properties} you’re ${lease ? 'leasing' : 'selling'}`
              : 'Your listings'
            : pageTerms?.Properties || 'Properties'}
        </h1>
        <p className="mt-1 text-sm text-ink-500">
          {(houses?.length || 0)}{' '}
          {houses?.length === 1 ? 'property' : 'properties'}{' '}
          {isSeller ? 'on the market with your agent.' : 'from your agent.'}
        </p>
      </header>

      {!houses || houses.length === 0 ? (
        <div className="surface px-6 py-14 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-ink-100">
            <svg
              aria-hidden
              viewBox="0 0 24 24"
              className="h-6 w-6 text-ink-500"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
              <path d="M9 22V12h6v10" />
            </svg>
          </div>
          <h2 className="mt-4 text-base font-semibold text-ink-900">
            {isSeller ? 'No listings yet' : `No ${pageTerms?.properties || 'properties'} yet`}
          </h2>
          <p className="mx-auto mt-1 max-w-sm text-sm text-ink-500">
            {isSeller
              ? `Add the ${pageTerms?.property || 'property'} you're ${lease ? 'leasing' : 'selling'} and your agent will take it from there.`
              : "Your realtor hasn't added any properties to your search yet. When they do, they'll show up here."}
          </p>
          {isSeller && (
            <div className="mt-3 flex justify-center">
              <SellerAddListing brandColor={me.firm_brand_color} hasListings={false} flavor={latestSellerDeal} />
            </div>
          )}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {houses.map((h: any) => {
            // "Your home / Your offer" badges are buyer framing - a seller's
            // own listing carries its listing-status pill instead.
            const badge = isSeller ? undefined : homeBadge.get(h.id);
            const hf: DealFlavor = searchById.get(h.search_id) ?? null;
            const ht = dealTerms(hf);
            return (
            <Link
              key={h.id}
              href={`/client/houses/${h.id}`}
              className="group relative overflow-hidden rounded-2xl border border-ink-200/80 bg-white transition-colors hover:border-ink-300"
            >
              {badge === 'closed-home' && (
                <div className="absolute left-3 top-3 z-10 flex items-center gap-1 rounded-full bg-ink-900 px-2.5 py-1 text-xs font-medium text-white">
                  Your {ht.property === 'rental' || ht.property === 'space' ? 'lease' : ht.property}
                </div>
              )}
              {badge === 'pending-home' && (
                <div className="absolute left-3 top-3 z-10 flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-xs font-medium text-ink-900 ring-1 ring-ink-200">
                  Your {ht.offer}
                </div>
              )}
              <div className="aspect-video w-full bg-ink-100">
                {h.photo_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={h.photo_url}
                    alt={h.address}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center text-sm text-ink-400">
                    No photo
                  </div>
                )}
              </div>
              <div className="p-4">
                <div className="text-[15px] font-semibold leading-snug text-ink-900">
                  {h.address}
                </div>
                <div className="mt-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm text-ink-500">
                  {propertyFacts(h, hf).map((f, i) => (
                    <span key={i} className={i === 0 && (dealType(hf).lease ? h.lease_rate != null : h.list_price != null) ? 'font-medium text-ink-900' : undefined}>
                      {f}
                    </span>
                  ))}
                </div>
                {isSeller ? (
                  <div className="mt-3 inline-flex items-center rounded-full bg-ink-100 px-2 py-0.5 text-xs font-medium text-ink-700">
                    {listingStatusLabel(h.listing_status, hf)}
                  </div>
                ) : (
                  h.status && (
                    <div className="mt-3 inline-flex items-center rounded-full bg-ink-100 px-2 py-0.5 text-xs font-medium capitalize text-ink-700">
                      {h.status.replace(/_/g, ' ')}
                    </div>
                  )
                )}
              </div>
            </Link>
            );
          })}
        </div>
      )}

      {isSeller && houses && houses.length > 0 && (
        <div className="mt-5">
          <SellerAddListing brandColor={me.firm_brand_color} hasListings={true} flavor={latestSellerDeal} />
        </div>
      )}
    </main>
  );
}
