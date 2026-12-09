import Link from 'next/link';
import { loginAction } from './actions';
import { AuthShell, AuthNotice } from '@/components/AuthShell';
import { SigninLinkForm } from '@/components/SigninLinkForm';

export const metadata = { title: 'Sign in' };

export default function LoginPage({
  searchParams,
}: {
  searchParams: {
    error?: string;
    notice?: string;
    next?: string;
    email?: string;
    sent?: string;
    mode?: string;
  };
}) {
  const next =
    searchParams.next && searchParams.next.startsWith('/') && !searchParams.next.startsWith('//')
      ? searchParams.next
      : '/dashboard';
  const linkMode = searchParams.mode === 'link' || searchParams.sent === '1';
  const qs = (extra: Record<string, string>) => {
    const sp = new URLSearchParams();
    if (searchParams.next) sp.set('next', searchParams.next);
    if (searchParams.email) sp.set('email', searchParams.email);
    for (const [k, v] of Object.entries(extra)) sp.set(k, v);
    return '/login?' + sp.toString();
  };

  return (
    <AuthShell>
      <h1 className="text-2xl font-semibold tracking-tight text-ink-900">
        {searchParams.sent === '1' ? 'Check your email' : 'Sign in'}
      </h1>
      <p className="mt-1.5 text-sm text-ink-500">
        {searchParams.sent === '1'
          ? `If ${searchParams.email || 'that address'} has a Realtor Portal account or is on a deal, a link is on its way. It works once and expires in an hour.`
          : linkMode
            ? "We'll email you a link that signs you in. No password needed."
            : 'Welcome back.'}
      </p>

      <div className="mt-5 space-y-3 empty:hidden">
        {searchParams.notice && <AuthNotice>{searchParams.notice}</AuthNotice>}
        {searchParams.error && <AuthNotice tone="error">{searchParams.error}</AuthNotice>}
      </div>

      {searchParams.sent === '1' ? (
        <div className="mt-6 space-y-3">
          <Link href={qs({ mode: 'link' })} className="btn-secondary w-full">
            Send another link
          </Link>
          <Link href={qs({})} className="btn-ghost w-full">
            Sign in with a password instead
          </Link>
        </div>
      ) : linkMode ? (
        <div className="mt-6">
          <SigninLinkForm
            next={next}
            back="/login"
            defaultEmail={searchParams.email}
          />
          <Link
            href={qs({ mode: 'password' })}
            className="mt-4 block text-center text-sm font-medium text-ink-600 hover:text-ink-900"
          >
            Use a password instead
          </Link>
        </div>
      ) : (
        <>
          <form action={loginAction} className="mt-6 space-y-4">
            <input type="hidden" name="next" value={next} />
            <div>
              <label htmlFor="login-email" className="label">
                Email
              </label>
              <input
                id="login-email"
                name="email"
                type="email"
                required
                autoComplete="email"
                inputMode="email"
                defaultValue={searchParams.email || ''}
                className="input mt-1.5"
                placeholder="you@example.com"
              />
            </div>
            <div>
              <div className="flex items-baseline justify-between">
                <label htmlFor="login-password" className="label">
                  Password
                </label>
                <Link
                  href={qs({ mode: 'link' })}
                  className="text-xs font-medium text-ink-500 hover:text-ink-900"
                >
                  Forgot it?
                </Link>
              </div>
              <input
                id="login-password"
                name="password"
                type="password"
                required
                autoComplete="current-password"
                className="input mt-1.5"
              />
            </div>
            <button type="submit" className="btn-primary w-full">
              Sign in
            </button>
          </form>

          <div className="my-5 flex items-center gap-3 text-xs text-ink-400">
            <span className="h-px flex-1 bg-ink-200" />
            or
            <span className="h-px flex-1 bg-ink-200" />
          </div>
          <Link href={qs({ mode: 'link' })} className="btn-secondary w-full">
            Email me a sign-in link
          </Link>
        </>
      )}

      <p className="mt-6 border-t border-ink-100 pt-5 text-center text-sm text-ink-500">
        New to Realtor Portal?{' '}
        <Link
          href={
            searchParams.next
              ? '/signup?next=' + encodeURIComponent(searchParams.next)
              : '/signup'
          }
          className="font-semibold text-ink-900 hover:underline"
        >
          Create an account
        </Link>
      </p>
    </AuthShell>
  );
}
