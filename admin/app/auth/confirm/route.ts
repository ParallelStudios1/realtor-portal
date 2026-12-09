import { NextResponse, type NextRequest } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabaseSsr';

export const dynamic = 'force-dynamic';

/**
 * GET /auth/confirm?token_hash=…&type=magiclink&next=/deal/<id>
 *
 * Lands the "Email me a sign-in link" button. Verifies the one-time token
 * server-side, which writes the session cookies, then sends the person on to
 * `next`. Expired or reused links go back to /login with a plain explanation
 * and a way to get a fresh one.
 */
export async function GET(req: NextRequest) {
  const url = req.nextUrl;
  const tokenHash = url.searchParams.get('token_hash') || '';
  const type = (url.searchParams.get('type') || 'magiclink') as 'magiclink' | 'email';
  const rawNext = url.searchParams.get('next') || '/dashboard';
  const next = rawNext.startsWith('/') && !rawNext.startsWith('//') ? rawNext : '/dashboard';

  const fail = (msg: string) => {
    const back = req.nextUrl.clone();
    back.pathname = '/login';
    back.search = '';
    back.searchParams.set('next', next);
    back.searchParams.set('error', msg);
    return NextResponse.redirect(back);
  };

  if (!tokenHash) return fail('That sign-in link is incomplete. Request a new one below.');

  const supabase = getSupabaseServerClient();
  const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
  if (error) {
    return fail('That sign-in link has expired or was already used. Request a new one below.');
  }

  const dest = req.nextUrl.clone();
  const [path, query] = next.split('?');
  dest.pathname = path.split('#')[0] || '/';
  dest.search = query ? '?' + query.split('#')[0] : '';
  dest.hash = next.includes('#') ? next.slice(next.indexOf('#')) : '';
  return NextResponse.redirect(dest);
}
