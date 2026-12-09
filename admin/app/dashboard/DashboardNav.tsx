'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { logoutAction } from '../login/actions';

type Props = {
  firmName: string | null;
  firmLogoUrl: string | null;
  firmBrandColor: string | null;
  email: string | null;
  isFirmAdmin?: boolean;
  isLawFirm?: boolean;
};

type Item = { href: string; label: string; icon: (p: { className?: string }) => JSX.Element };

/**
 * Dashboard navigation: a quiet left sidebar on desktop, a slide-over on
 * phones. Every page is one click away and grouped by what it's for —
 * nothing hides behind a "More" menu.
 */
export function DashboardNav(props: Props) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [inboxCount, setInboxCount] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const fetchCount = () => {
      fetch('/api/inbox/count?h=24')
        .then((r) => (r.ok ? r.json() : { count: 0 }))
        .then((j) => {
          if (!cancelled) setInboxCount(j?.count || 0);
        })
        .catch(() => {});
    };
    fetchCount();
    const t = setInterval(fetchCount, 60_000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, []);

  useEffect(() => setOpen(false), [pathname]);

  const groups: Array<{ label?: string; items: Item[] }> = [
    {
      items: [
        { href: '/dashboard', label: 'Home', icon: HomeIcon },
        { href: '/dashboard/deals', label: 'Deals', icon: DealsIcon },
        { href: '/dashboard/messages', label: 'Messages', icon: MessagesIcon },
        { href: '/dashboard/inbox', label: 'Inbox', icon: InboxIcon },
      ],
    },
    {
      label: 'People',
      items: [
        { href: '/dashboard/clients', label: 'Clients', icon: ClientsIcon },
        { href: '/dashboard/contacts', label: 'Contacts', icon: ContactsIcon },
      ],
    },
    {
      label: 'Tools',
      items: [
        ...(props.isLawFirm ? [] : [{ href: '/dashboard/tours', label: 'Tour requests', icon: CalendarIcon }]),
        { href: '/dashboard/reminders', label: 'Client reminders', icon: BellIcon },
        { href: '/dashboard/tools/net-sheet', label: 'Net sheet', icon: CalcIcon },
        { href: '/dashboard/analytics', label: 'Analytics', icon: ChartIcon },
      ],
    },
    {
      label: 'Firm',
      items: [
        ...(props.isFirmAdmin
          ? [
              { href: '/dashboard/firm', label: 'Team', icon: TeamIcon },
              { href: '/dashboard/oversight', label: 'Oversight', icon: EyeIcon },
            ]
          : []),
        { href: '/dashboard/branding', label: 'Branding', icon: BrushIcon },
        { href: '/dashboard/billing', label: 'Billing', icon: CardIcon },
        { href: '/dashboard/settings', label: 'Settings', icon: CogIcon },
      ],
    },
  ];

  const isActive = (href: string) =>
    href === '/dashboard' ? pathname === '/dashboard' : !!pathname?.startsWith(href);
  const brand = props.firmBrandColor || '#0F172A';

  const nav = (
    <div className="flex h-full flex-col">
      <Link href="/dashboard" className="flex items-center gap-3 px-4 pb-4 pt-5">
        {props.firmLogoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={props.firmLogoUrl}
            alt=""
            className="h-9 w-9 shrink-0 rounded-lg bg-white object-contain ring-1 ring-ink-200"
          />
        ) : (
          <span
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-sm font-semibold text-white"
            style={{ backgroundColor: brand }}
          >
            {(props.firmName || '?').slice(0, 1).toUpperCase()}
          </span>
        )}
        <span className="min-w-0 truncate text-sm font-semibold text-ink-900">{props.firmName}</span>
      </Link>

      <div className="px-3 pb-3">
        <Link href="/dashboard/deals/new" className="btn-primary w-full py-2" style={{ backgroundColor: brand }}>
          <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.25" aria-hidden>
            <path d="M10 4v12M4 10h12" strokeLinecap="round" />
          </svg>
          {props.isLawFirm ? 'Start a deal' : 'New deal'}
        </Link>
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-3 pb-4">
        {groups.map((g, gi) => (
          <div key={gi}>
            {g.label && (
              <div className="px-2 pb-1 text-xs font-medium text-ink-400">{g.label}</div>
            )}
            <ul className="space-y-0.5">
              {g.items.map((it) => {
                const active = isActive(it.href);
                const Icon = it.icon;
                const badge = it.href === '/dashboard/inbox' && inboxCount > 0;
                return (
                  <li key={it.href}>
                    <Link
                      href={it.href}
                      aria-current={active ? 'page' : undefined}
                      className={
                        'flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm transition-colors ' +
                        (active
                          ? 'bg-ink-100 font-semibold text-ink-900'
                          : 'text-ink-600 hover:bg-ink-50 hover:text-ink-900')
                      }
                    >
                      <Icon className={'h-4 w-4 ' + (active ? 'text-ink-900' : 'text-ink-400')} />
                      <span className="flex-1">{it.label}</span>
                      {badge && (
                        <span className="rounded-full bg-ink-900 px-1.5 text-[11px] font-semibold leading-5 text-white">
                          {inboxCount > 99 ? '99+' : inboxCount}
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="border-t border-ink-100 px-4 py-3">
        <div className="truncate text-xs text-ink-500">{props.email}</div>
        <form action={logoutAction}>
          <button className="mt-1 text-sm font-medium text-ink-700 hover:text-ink-900">Sign out</button>
        </form>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 border-r border-ink-200/80 bg-white lg:block">
        {nav}
      </aside>

      {/* Phone / tablet top bar */}
      <div className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-ink-200/80 bg-white/90 px-4 py-2.5 backdrop-blur lg:hidden">
        <Link href="/dashboard" className="flex min-w-0 items-center gap-2.5">
          {props.firmLogoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={props.firmLogoUrl} alt="" className="h-8 w-8 rounded-lg object-contain ring-1 ring-ink-200" />
          ) : (
            <span
              className="flex h-8 w-8 items-center justify-center rounded-lg text-xs font-semibold text-white"
              style={{ backgroundColor: brand }}
            >
              {(props.firmName || '?').slice(0, 1).toUpperCase()}
            </span>
          )}
          <span className="truncate text-sm font-semibold text-ink-900">{props.firmName}</span>
        </Link>
        <button
          type="button"
          aria-label="Open menu"
          onClick={() => setOpen(true)}
          className="relative rounded-lg p-2 text-ink-700 hover:bg-ink-100"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-5 w-5" aria-hidden>
            <path d="M4 7h16M4 12h16M4 17h16" strokeLinecap="round" />
          </svg>
          {inboxCount > 0 && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-rose-500" />}
        </button>
      </div>

      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            aria-label="Close menu"
            className="absolute inset-0 bg-ink-900/30"
            onClick={() => setOpen(false)}
          />
          <div className="absolute inset-y-0 left-0 w-72 max-w-[85vw] animate-fade-in bg-white shadow-xl">{nav}</div>
        </div>
      )}
    </>
  );
}

/* Icons — one stroke style everywhere. */
function I({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      {children}
    </svg>
  );
}
function HomeIcon(p: { className?: string }) {
  return <I {...p}><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" /></I>;
}
function DealsIcon(p: { className?: string }) {
  return <I {...p}><rect x="3" y="7" width="18" height="13" rx="2" /><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 12h18" /></I>;
}
function MessagesIcon(p: { className?: string }) {
  return <I {...p}><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" /></I>;
}
function InboxIcon(p: { className?: string }) {
  return <I {...p}><path d="M4 13l2-7h12l2 7v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" /><path d="M4 13h5l1 2h4l1-2h5" /></I>;
}
function ClientsIcon(p: { className?: string }) {
  return <I {...p}><circle cx="9" cy="8" r="3" /><path d="M3 20c0-3 2.7-5 6-5s6 2 6 5" /><circle cx="17" cy="9" r="2.5" /><path d="M16 14c2.4 0 5 1.6 5 4" /></I>;
}
function ContactsIcon(p: { className?: string }) {
  return <I {...p}><rect x="4" y="3" width="16" height="18" rx="2" /><circle cx="12" cy="10" r="3" /><path d="M7.5 17.5c.8-1.8 2.5-2.7 4.5-2.7s3.7.9 4.5 2.7" /></I>;
}
function CalendarIcon(p: { className?: string }) {
  return <I {...p}><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 9h18M8 3v4M16 3v4" /></I>;
}
function BellIcon(p: { className?: string }) {
  return <I {...p}><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0" /></I>;
}
function CalcIcon(p: { className?: string }) {
  return <I {...p}><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M8 7h8M8 12h.01M12 12h.01M16 12h.01M8 16h.01M12 16h.01M16 16h.01" /></I>;
}
function ChartIcon(p: { className?: string }) {
  return <I {...p}><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></I>;
}
function TeamIcon(p: { className?: string }) {
  return <I {...p}><circle cx="12" cy="8" r="3" /><path d="M6 20c0-3.3 2.7-6 6-6s6 2.7 6 6" /></I>;
}
function EyeIcon(p: { className?: string }) {
  return <I {...p}><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></I>;
}
function BrushIcon(p: { className?: string }) {
  return <I {...p}><circle cx="13.5" cy="6.5" r="1" /><circle cx="17.5" cy="10.5" r="1" /><circle cx="8.5" cy="7.5" r="1" /><circle cx="6.5" cy="12.5" r="1" /><path d="M12 22a10 10 0 1 1 10-10c0 2-1.5 3-3.5 3H17a2 2 0 0 0-1.4 3.4A2 2 0 0 1 14 22z" /></I>;
}
function CardIcon(p: { className?: string }) {
  return <I {...p}><rect x="2" y="5" width="20" height="14" rx="2" /><path d="M2 10h20" /></I>;
}
function CogIcon(p: { className?: string }) {
  return <I {...p}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></I>;
}
