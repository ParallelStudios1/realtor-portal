import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getMe, getSupabaseServerClient } from '@/lib/supabaseSsr';
import { dealTerms, phaseLabelFor } from '@/lib/dealKind';
import { PageHeader, Stat, Pill, Avatar, dealTitle } from '@/components/ui';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Home' };

/**
 * The first screen after sign-in: what needs you, what's moving, what's next.
 */
export default async function DashboardHomePage() {
  const me = await getMe();
  if (!me) redirect('/login');
  const supabase = getSupabaseServerClient();
  const firmId = me.firm_id!;
  const today = new Date().toISOString().slice(0, 10);
  const isLawFirm = (me as any).firm_type === 'law_firm';

  const [
    { count: clientCount },
    { count: activeDealCount },
    { count: closedDealCount },
    { data: recentDeals },
    { data: upcoming },
    { data: overdue },
    { count: pendingTours },
    { data: proposed },
  ] = await Promise.all([
    supabase.from('users').select('id', { count: 'exact', head: true }).eq('role', 'client').eq('firm_id', firmId),
    supabase.from('client_searches').select('id', { count: 'exact', head: true }).eq('firm_id', firmId).neq('phase', 'closed'),
    supabase.from('client_searches').select('id', { count: 'exact', head: true }).eq('firm_id', firmId).eq('phase', 'closed'),
    supabase
      .from('client_searches')
      .select(
        `id, name, phase, updated_at, kind, transaction_type, property_class,
         client:users!client_searches_client_id_fkey ( id, full_name, email )`
      )
      .eq('firm_id', firmId)
      .order('updated_at', { ascending: false })
      .limit(6),
    supabase
      .from('important_dates')
      .select('id, label, date, search_id, search:client_searches ( name, client:users!client_searches_client_id_fkey ( full_name ) )')
      .eq('firm_id', firmId)
      .gte('date', today)
      .is('completed_at', null)
      .order('date', { ascending: true })
      .limit(6),
    supabase
      .from('important_dates')
      .select('id, label, date, search_id, search:client_searches ( name, client:users!client_searches_client_id_fkey ( full_name ) )')
      .eq('firm_id', firmId)
      .lt('date', today)
      .is('completed_at', null)
      .order('date', { ascending: false })
      .limit(5),
    supabase.from('tour_requests').select('id', { count: 'exact', head: true }).eq('firm_id', firmId).eq('status', 'pending'),
    supabase
      .from('client_searches')
      .select('id, name, client:users!client_searches_client_id_fkey ( full_name, email )')
      .eq('firm_id', firmId)
      .not('house_proposed_house_id', 'is', null)
      .is('house_agreed_at', null)
      .limit(5),
  ]);

  const attention: Array<{ key: string; title: string; detail: string; href: string; tone: 'red' | 'amber' }> = [
    ...((overdue as any[]) || []).map((d) => ({
      key: 'date-' + d.id,
      title: d.label,
      detail: `${dealTitle(d.search || {})} · was due ${fmtDay(d.date)}`,
      href: `/dashboard/deals/${d.search_id}`,
      tone: 'red' as const,
    })),
    ...((proposed as any[]) || []).map((d) => ({
      key: 'home-' + d.id,
      title: 'Confirm the home they picked',
      detail: dealTitle(d),
      href: `/dashboard/deals/${d.id}`,
      tone: 'amber' as const,
    })),
    ...((pendingTours || 0) > 0
      ? [
          {
            key: 'tours',
            title: `${pendingTours} tour ${pendingTours === 1 ? 'request' : 'requests'} waiting`,
            detail: 'Confirm or suggest a new time',
            href: '/dashboard/tours',
            tone: 'amber' as const,
          },
        ]
      : []),
  ];

  const firstName = me.full_name?.split(' ')[0];

  return (
    <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
      <PageHeader
        title={firstName ? `Welcome back, ${firstName}` : 'Welcome back'}
        description={me.firm_name || undefined}
        actions={
          <Link href={isLawFirm ? '/attorney/new' : '/dashboard/clients/new'} className="btn-secondary">
            {isLawFirm ? 'Start a deal' : 'Invite a client'}
          </Link>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Active deals" value={activeDealCount ?? 0} href="/dashboard/deals" />
        <Stat label="Closed" value={closedDealCount ?? 0} href="/dashboard/deals?phase=closed" />
        <Stat label="Clients" value={clientCount ?? 0} href="/dashboard/clients" />
        <Stat label="Plan" value={planLabel(me)} href="/dashboard/billing" />
      </div>

      {attention.length > 0 && (
        <section className="surface mt-6">
          <div className="px-5 pb-2 pt-4">
            <h2 className="text-[15px] font-semibold text-ink-900">
              Needs your attention <span className="ml-1 font-normal text-ink-400">{attention.length}</span>
            </h2>
          </div>
          <ul className="divide-y divide-ink-100">
            {attention.map((a) => (
              <li key={a.key}>
                <Link href={a.href} className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-ink-50">
                  <span className={'h-2 w-2 shrink-0 rounded-full ' + (a.tone === 'red' ? 'bg-rose-500' : 'bg-amber-500')} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-ink-900">{a.title}</span>
                    <span className="block truncate text-xs text-ink-500">{a.detail}</span>
                  </span>
                  <svg viewBox="0 0 16 16" className="h-4 w-4 shrink-0 text-ink-300" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                    <path d="M6 4l4 4-4 4" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-5">
        <section className="surface lg:col-span-3">
          <div className="flex items-center justify-between px-5 pb-2 pt-4">
            <h2 className="text-[15px] font-semibold text-ink-900">Recent deals</h2>
            <Link href="/dashboard/deals" className="text-sm font-medium text-ink-500 hover:text-ink-900">
              All deals
            </Link>
          </div>
          {!recentDeals || recentDeals.length === 0 ? (
            <div className="px-5 pb-8 pt-4 text-center">
              <p className="text-sm text-ink-500">Your deals show up here once you start one.</p>
              <Link href="/dashboard/deals/new" className="btn-primary mt-4">
                {isLawFirm ? 'Start your first deal' : 'Start a deal'}
              </Link>
            </div>
          ) : (
            <ul className="divide-y divide-ink-100 pb-1">
              {(recentDeals as any[]).map((d) => (
                <li key={d.id}>
                  <Link href={`/dashboard/deals/${d.id}`} className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-ink-50">
                    <Avatar name={dealTitle(d)} size={34} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-ink-900">{dealTitle(d)}</span>
                      <span className="block truncate text-xs text-ink-500">
                        {d.client?.full_name && d.name ? d.name : dealTerms(d).typeLabel}
                      </span>
                    </span>
                    <Pill tone={d.phase === 'closed' ? 'green' : 'neutral'}>{phaseLabelFor(d.phase, d)}</Pill>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="surface lg:col-span-2">
          <div className="px-5 pb-2 pt-4">
            <h2 className="text-[15px] font-semibold text-ink-900">Coming up</h2>
          </div>
          {!upcoming || upcoming.length === 0 ? (
            <p className="px-5 pb-8 pt-4 text-center text-sm text-ink-500">Nothing scheduled.</p>
          ) : (
            <ul className="divide-y divide-ink-100 pb-1">
              {(upcoming as any[]).map((u) => {
                const dt = new Date(String(u.date).slice(0, 10) + 'T12:00:00Z');
                return (
                  <li key={u.id}>
                    <Link href={`/dashboard/deals/${u.search_id}`} className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-ink-50">
                      <span className="flex w-11 shrink-0 flex-col items-center rounded-lg border border-ink-200 py-1">
                        <span className="text-xs font-medium text-ink-500">
                          {dt.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })}
                        </span>
                        <span className="text-base font-semibold leading-none text-ink-900">
                          {dt.toLocaleDateString('en-US', { day: 'numeric', timeZone: 'UTC' })}
                        </span>
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-ink-900">{u.label}</span>
                        <span className="block truncate text-xs text-ink-500">{dealTitle(u.search || {})}</span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}

function fmtDay(d: string): string {
  return new Date(String(d).slice(0, 10) + 'T12:00:00Z').toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

function planLabel(me: any): string {
  if (me.firm_status === 'active') return 'Active';
  if (me.firm_status !== 'trial') return 'Inactive';
  if (!me.trial_ends_at) return 'Trial';
  const msLeft = new Date(me.trial_ends_at).getTime() - Date.now();
  if (msLeft <= 0) return 'Trial ended';
  const days = Math.floor(msLeft / 86400000);
  return days >= 1 ? `Trial · ${days}d` : 'Trial · <1d';
}
