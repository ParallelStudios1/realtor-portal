'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

type Props = {
  firmName: string;
  logoUrl: string | null;
  tagline: string | null;
  email: string | null;
  /** Firm brand color — used for the active tab. */
  accentColor: string;
  /** The properties tab, named for the client's deals (Homes, Rentals, Spaces…). */
  propertiesLabel?: string;
  // Server action passed down from layout
  logoutAction: () => Promise<void> | void;
};

function itemsFor(propertiesLabel?: string) {
  return propertiesLabel
    ? ITEMS.map((it) => (it.href === '/client/houses' ? { ...it, label: propertiesLabel } : it))
    : ITEMS;
}

const ITEMS = [
  { href: '/client', label: 'Home', icon: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z' },
  { href: '/client/houses', label: 'Homes', icon: 'M4 21V9l8-6 8 6v12M9 21v-7h6v7' },
  { href: '/client/messages', label: 'Messages', icon: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z' },
  { href: '/client/documents', label: 'Documents', icon: 'M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6' },
  { href: '/client/profile', label: 'Profile', icon: 'M20 21a8 8 0 1 0-16 0M12 13a5 5 0 1 0 0-10 5 5 0 0 0 0 10z' },
];

/**
 * Client portal navigation. Desktop: a clean top bar with the firm's logo and
 * tabs. Phones: the same tabs as a bottom bar, like the mobile app.
 */
export function ClientNav({ firmName, logoUrl, tagline, email, accentColor, propertiesLabel, logoutAction }: Props) {
  const pathname = usePathname();
  const isActive = (href: string) =>
    href === '/client' ? pathname === '/client' : !!pathname?.startsWith(href);

  return (
    <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link href="/client" className="flex min-w-0 items-center gap-3">
          {logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logoUrl} alt="" className="h-9 w-9 shrink-0 rounded-lg object-contain" />
          ) : (
            <span
              aria-hidden
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-sm font-semibold text-white"
              style={{ backgroundColor: accentColor }}
            >
              {firmName.trim().charAt(0).toUpperCase() || 'R'}
            </span>
          )}
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold text-ink-900">{firmName}</span>
            {tagline && <span className="block truncate text-xs text-ink-500">{tagline}</span>}
          </span>
        </Link>

        <nav className="hidden items-center gap-1 md:flex" aria-label="Main">
          {itemsFor(propertiesLabel).map((it) => {
            const active = isActive(it.href);
            return (
              <Link
                key={it.href}
                href={it.href}
                aria-current={active ? 'page' : undefined}
                className={
                  'relative rounded-lg px-3 py-2 text-sm transition-colors ' +
                  (active ? 'font-medium text-ink-900' : 'text-ink-500 hover:bg-ink-50 hover:text-ink-900')
                }
              >
                {it.label}
                {active && (
                  <span
                    aria-hidden
                    className="absolute inset-x-3 -bottom-[13px] h-0.5 rounded-full"
                    style={{ backgroundColor: accentColor }}
                  />
                )}
              </Link>
            );
          })}
        </nav>

        <form action={logoutAction} className="flex shrink-0 items-center gap-3">
          {email && <span className="hidden max-w-[14rem] truncate text-xs text-ink-500 lg:inline">{email}</span>}
          <button type="submit" className="btn-ghost px-2.5 py-1.5 text-sm">
            Sign out
          </button>
        </form>
    </div>
  );
}

/**
 * Phone tab bar. Rendered outside the sticky header: a backdrop-filter on an
 * ancestor would trap this fixed bar inside that ancestor's box.
 */
export function ClientTabBar({ accentColor, propertiesLabel }: { accentColor: string; propertiesLabel?: string }) {
  const pathname = usePathname();
  const isActive = (href: string) =>
    href === '/client' ? pathname === '/client' : !!pathname?.startsWith(href);
  return (
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-ink-200 bg-white/95 backdrop-blur md:hidden"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <div className="mx-auto grid max-w-md grid-cols-5">
          {itemsFor(propertiesLabel).map((it) => {
            const active = isActive(it.href);
            return (
              <Link
                key={it.href}
                href={it.href}
                aria-current={active ? 'page' : undefined}
                className="flex flex-col items-center gap-1 py-2 text-[11px] font-medium"
                style={{ color: active ? accentColor : '#64748B' }}
              >
                <svg
                  aria-hidden
                  viewBox="0 0 24 24"
                  className="h-[22px] w-[22px]"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={active ? 2.2 : 1.8}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d={it.icon} />
                </svg>
                {it.label}
              </Link>
            );
          })}
        </div>
      </nav>
  );
}
