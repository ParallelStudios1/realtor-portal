import Link from 'next/link';
import { getMe } from '@/lib/supabaseSsr';
import { logoutAction } from '@/app/login/actions';

/**
 * Top bar for people who work on other firms' deals (counsel, lenders,
 * inspectors…): their home link, who they're signed in as, and sign out.
 */
export async function GuestTopBar({ home, homeLabel }: { home: string; homeLabel: string }) {
  const me = await getMe();
  return (
    <header className="sticky top-0 z-30 border-b border-ink-200/80 bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link href={home} className="flex items-center gap-2.5">
          <span aria-hidden className="flex h-8 w-8 items-center justify-center rounded-lg bg-ink-900 text-sm font-semibold text-white">
            R
          </span>
          <span className="text-sm font-semibold text-ink-900">{homeLabel}</span>
        </Link>
        {me?.user_id && (
          <form action={logoutAction} className="flex items-center gap-3">
            {me.email && <span className="hidden max-w-[16rem] truncate text-xs text-ink-500 sm:inline">{me.email}</span>}
            <button type="submit" className="btn-ghost px-2.5 py-1.5 text-sm">
              Sign out
            </button>
          </form>
        )}
      </div>
    </header>
  );
}
