import { NextResponse, type NextRequest } from 'next/server';
import { getSupabaseMiddlewareClient } from './lib/supabaseSsr';

/**
 * Refreshes Supabase auth cookies on every request and gates protected routes.
 *
 * Public routes  : /, /signup, /login, /privacy, /terms, /api/auth/*
 * Protected (any logged-in user): /onboarding, /dashboard
 * Super-admin only              : /superadmin
 */
export async function middleware(req: NextRequest) {
  const res = NextResponse.next();
  const supabase = getSupabaseMiddlewareClient(req, res);
  const { data: { user } } = await supabase.auth.getUser();

  const path = req.nextUrl.pathname;
  const isPublic =
    path === '/' ||
    // Ad landing: signup-first funnel. Public, and NOT in the logged-in
    // auth-page redirect below - its ?done=1 state renders for a
    // just-signed-in user on purpose.
    path.startsWith('/start') ||
    path.startsWith('/signup') ||
    path.startsWith('/login') ||
    path.startsWith('/welcome') ||
    path.startsWith('/deal/') ||
    path.startsWith('/participant') ||
    path.startsWith('/privacy') ||
    path.startsWith('/terms') ||
    // Public account/data deletion request page - linked from the app store
    // listings (Google Play requires a reachable deletion URL).
    path.startsWith('/delete-account') ||
    // Public SMS-consent documentation — Twilio's toll-free verification
    // reviewers must reach this without auth.
    path.startsWith('/sms-consent') ||
    // Store redirect for ads, QR codes and link-in-bio. Must be reachable
    // signed-out or every ad click lands on the login page instead of the
    // App Store.
    path === '/get' ||
    // Mobile→web session hand-off. Tokens live in the URL fragment (never
    // sent to the server); the page itself must be public to receive them.
    path.startsWith('/auth/bridge') ||
    // One-time sign-in links ("Email me a sign-in link") land here.
    path.startsWith('/auth/confirm') ||
    // Post-invite hand-off that pushes phones into the native app.
    path.startsWith('/open-app') ||
    // Public seller-lead AVM landing page. Lives at /value/[firmSlug] and
    // collects seller leads for whichever firm owns the slug. No auth.
    path.startsWith('/value/') ||
    // First-class deal-invite landing — must be reachable without auth so
    // an invited party (realtor / attorney / buyer / inspector / etc.)
    // can land on a branded "you've been invited" splash before signing
    // up. The page resolves the token via service role.
    path.startsWith('/invite/') ||
    // All /api routes do their own auth (cookie session OR Bearer token).
    // Letting middleware redirect them to /login was breaking every mobile
    // call: fetch followed the 307 → got /login HTML at 200 → "Failed HTTP 200".
    path.startsWith('/api/') ||
    path.startsWith('/.well-known/') ||
    path.startsWith('/_next') ||
    path.startsWith('/favicon');

  // Not logged in + protected route → bounce to login
  if (!user && !isPublic) {
    const url = req.nextUrl.clone();
    url.pathname = '/login';
    url.searchParams.set('next', path);
    return NextResponse.redirect(url);
  }

  // For role-based routing we need the user row, not just auth. Pull it
  // lazily — only when we're actually in protected territory and need to
  // decide between /client and /dashboard.
  let role: string | null = null;
  let firmId: string | null = null;
  let firmType: string | null = null;
  if (
    user &&
    (path === '/login' ||
      path === '/signup' ||
      path === '/dashboard' ||
      path.startsWith('/dashboard/') ||
      path === '/client' ||
      path.startsWith('/client/') ||
      path === '/attorney' ||
      path.startsWith('/attorney/'))
  ) {
    const { data: row } = await supabase
      .from('users')
      .select('role, firm_id, firm:firms ( firm_type )')
      .eq('id', user.id)
      .maybeSingle();
    role = (row?.role as string) || null;
    firmId = (row?.firm_id as string) || null;
    firmType = ((row as any)?.firm?.firm_type as string) || null;
  }

  // ---- Plan lockout ----
  // When a firm's plan lapses (trial expired with no subscription, or a
  // cancelled / past-due subscription) staff lose access to the working
  // app and are routed to billing — they can pay to restore access, but
  // can't keep using a portal they aren't paying for. Billing and settings
  // stay reachable so they can fix it. Clients/attorneys are never gated
  // here (they don't pay; the firm does).
  const isStaffRole =
    role !== null &&
    role !== 'client' &&
    // A law-firm attorney pays for their own practice, so the plan lockout
    // applies to them like any other staff. A brokerage-guest attorney
    // never pays and stays exempt.
    (role !== 'attorney' || firmType === 'law_firm');
  const inDashboardArea = path === '/dashboard' || path.startsWith('/dashboard/');
  const planExemptPath =
    path.startsWith('/dashboard/billing') ||
    path.startsWith('/dashboard/settings');
  if (user && isStaffRole && inDashboardArea && !planExemptPath && firmId) {
    const { data: firm } = await supabase
      .from('firms')
      .select('status, trial_ends_at, stripe_subscription_id')
      .eq('id', firmId)
      .maybeSingle();
    const planActive = (() => {
      if (!firm) return true; // fail open — never lock out on a read error
      if (firm.stripe_subscription_id) return firm.status !== 'cancelled';
      if (firm.status === 'active') return true;
      if (firm.status === 'trial') {
        if (!firm.trial_ends_at) return true; // grandfathered
        return new Date(firm.trial_ends_at).getTime() > Date.now();
      }
      return false; // suspended / past_due / cancelled with no sub
    })();
    // A deal hosted by ANOTHER firm (a cross-firm guest, e.g. the realtor on
    // an attorney's deal) runs on the host firm's plan, not this user's own —
    // their lapsed trial must not lock them out of it.
    const guestDealId = path.match(/^\/dashboard\/deals\/([0-9a-f-]{36})(?:\/|$)/i)?.[1];
    let guestDeal = false;
    if (!planActive && guestDealId) {
      const { data: hosted } = await supabase
        .from('client_searches')
        .select('firm_id')
        .eq('id', guestDealId)
        .maybeSingle();
      guestDeal = !!hosted && (hosted as any).firm_id !== firmId;
    }
    if (!planActive && !guestDeal) {
      const url = req.nextUrl.clone();
      url.pathname = '/dashboard/billing';
      url.search = '?locked=1';
      return NextResponse.redirect(url);
    }
  }

  // A law-firm attorney IS staff — they run deals in the same dashboard as
  // realtors, with every control. Only a brokerage-guest attorney (invited
  // as counsel on someone else's deal) gets the scoped /attorney signpost.
  const isLawFirmAttorney = role === 'attorney' && firmType === 'law_firm';
  const homeForRole = (r: string | null) =>
    r === 'attorney'
      ? isLawFirmAttorney
        ? '/dashboard'
        : '/attorney'
      : r === 'client'
        ? '/client'
        : '/dashboard';

  // Logged in + visiting auth pages → role-aware home
  if (user && (path === '/login' || path === '/signup')) {
    const url = req.nextUrl.clone();
    url.pathname = homeForRole(role);
    url.search = '';
    return NextResponse.redirect(url);
  }

  // Cross-role visits → redirect to correct home.
  const inDashboard = path === '/dashboard' || path.startsWith('/dashboard/');
  const inClient = path === '/client' || path.startsWith('/client/');
  const inAttorney = path === '/attorney' || path.startsWith('/attorney/');

  if (role === 'client' && (inDashboard || inAttorney)) {
    const url = req.nextUrl.clone();
    url.pathname = '/client';
    url.search = '';
    return NextResponse.redirect(url);
  }
  // Attorneys with their own practice pay for it (Billing) and run their
  // deals in the SAME canonical workspace realtors use (/dashboard/deals/*)
  // — one code path, so every deal feature works identically for them.
  // The rest of /dashboard is realtor-shaped and bounces them home.
  const attorneyAllowedInDashboard =
    path.startsWith('/dashboard/billing') ||
    path.startsWith('/dashboard/deals');
  if (
    role === 'attorney' &&
    !isLawFirmAttorney &&
    ((inDashboard && !attorneyAllowedInDashboard) || inClient)
  ) {
    const url = req.nextUrl.clone();
    url.pathname = '/attorney';
    url.search = '';
    return NextResponse.redirect(url);
  }
  // Law-firm attorneys live in /dashboard; their old thin home page just
  // forwards there. The intake at /attorney/new (and deeper tools) stays.
  if (isLawFirmAttorney && path === '/attorney') {
    const url = req.nextUrl.clone();
    url.pathname = '/dashboard';
    url.search = '';
    return NextResponse.redirect(url);
  }
  if (isLawFirmAttorney && inClient) {
    const url = req.nextUrl.clone();
    url.pathname = '/dashboard';
    url.search = '';
    return NextResponse.redirect(url);
  }
  if (
    role &&
    role !== 'client' &&
    role !== 'attorney' &&
    (inClient || inAttorney)
  ) {
    const url = req.nextUrl.clone();
    url.pathname = '/dashboard';
    url.search = '';
    return NextResponse.redirect(url);
  }

  return res;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.svg|.*\\.png|.*\\.jpg).*)',
  ],
};
