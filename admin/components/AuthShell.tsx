import Link from 'next/link';

/**
 * The frame every sign-in style page shares: login, signup, invites, and the
 * "sign in to view this deal" gate. One look, one place to change it.
 *
 * `brand` lets an invite or deal page wear the inviting firm's identity
 * (name, logo, color) while keeping the same structure.
 */
export function AuthShell({
  children,
  brand,
  footer = true,
  wide = false,
}: {
  children: React.ReactNode;
  brand?: { name: string; logoUrl?: string | null; color?: string | null; tagline?: string | null } | null;
  footer?: boolean;
  wide?: boolean;
}) {
  return (
    <main className="flex min-h-screen flex-col bg-ink-50">
      <div className="flex flex-1 items-start justify-center px-5 pb-10 pt-12 sm:items-center sm:pt-10">
        <div className={'w-full ' + (wide ? 'max-w-lg' : 'max-w-[420px]')}>
          <div className="mb-6 flex items-center justify-center">
            {brand ? (
              <div className="flex items-center gap-3">
                {brand.logoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={brand.logoUrl}
                    alt=""
                    className="h-10 w-10 rounded-xl bg-white object-contain p-1 ring-1 ring-ink-200"
                  />
                ) : (
                  <span
                    className="flex h-10 w-10 items-center justify-center rounded-xl text-sm font-semibold text-white"
                    style={{ backgroundColor: brand.color || '#0F172A' }}
                  >
                    {(brand.name || '?').slice(0, 1).toUpperCase()}
                  </span>
                )}
                <div className="min-w-0">
                  <div className="truncate text-[15px] font-semibold text-ink-900">{brand.name}</div>
                  {brand.tagline ? (
                    <div className="truncate text-xs text-ink-500">{brand.tagline}</div>
                  ) : null}
                </div>
              </div>
            ) : (
              <Link href="/" className="flex items-center gap-2.5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/logo.png" alt="" className="h-8 w-8 rounded-lg" />
                <span className="text-[15px] font-semibold tracking-tight text-ink-900">
                  Realtor Portal
                </span>
              </Link>
            )}
          </div>
          <div className="rounded-2xl border border-ink-200/80 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(15,23,42,0.10)] sm:p-8">
            {children}
          </div>
          {footer && (
            <p className="mt-6 text-center text-xs text-ink-400">
              <Link href="/terms" className="hover:text-ink-600">
                Terms
              </Link>
              <span className="mx-2">·</span>
              <Link href="/privacy" className="hover:text-ink-600">
                Privacy
              </Link>
              {brand ? (
                <>
                  <span className="mx-2">·</span>
                  <span>Powered by Realtor Portal</span>
                </>
              ) : null}
            </p>
          )}
        </div>
      </div>
    </main>
  );
}

/** Inline notice used on auth pages. */
export function AuthNotice({
  tone = 'neutral',
  children,
}: {
  tone?: 'neutral' | 'error' | 'success';
  children: React.ReactNode;
}) {
  const cls =
    tone === 'error'
      ? 'border-rose-200 bg-rose-50 text-rose-800'
      : tone === 'success'
        ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
        : 'border-ink-200 bg-ink-50 text-ink-700';
  return <div className={'rounded-xl border px-3.5 py-3 text-sm leading-relaxed ' + cls}>{children}</div>;
}
