import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getMe } from '@/lib/supabaseSsr';
import { isFirmAdmin } from '@/lib/bearerAuth';
import { DashboardNav } from './DashboardNav';

export const dynamic = 'force-dynamic';

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const me = await getMe();
  if (!me) redirect('/login');
  if (!me.firm_id) redirect('/onboarding');

  const msLeft = me.trial_ends_at
    ? new Date(me.trial_ends_at).getTime() - Date.now()
    : null;
  const onTrial = me.firm_status === 'trial' && msLeft !== null;
  const trialExpired = onTrial && msLeft! <= 0;
  const trialEndingSoon = onTrial && msLeft! > 0 && msLeft! < 72 * 3600_000;
  const trialLabel = (() => {
    if (!onTrial) return null;
    if (msLeft! <= 0) return 'Trial ended';
    const totalH = Math.floor(msLeft! / 3600_000);
    const days = Math.floor(totalH / 24);
    if (days >= 1) return days + (days === 1 ? ' day' : ' days') + ' left in your free trial';
    return totalH + (totalH === 1 ? ' hour' : ' hours') + ' left in your free trial';
  })();

  return (
    <div className="min-h-screen bg-ink-50">
      <DashboardNav
        firmName={me.firm_name || null}
        firmLogoUrl={me.firm_logo_url || null}
        firmBrandColor={me.firm_brand_color || null}
        email={me.email || null}
        isFirmAdmin={isFirmAdmin(me.role, (me as any).firm_type)}
        isLawFirm={(me as any).firm_type === 'law_firm'}
      />
      <div className="lg:pl-60">
        {trialExpired ? (
          <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 border-b border-rose-200 bg-rose-50 px-4 py-2 text-center text-sm text-rose-800">
            <span className="font-semibold">Your free trial has ended.</span>
            <span>Pick a plan to keep messages, uploads and invites working.</span>
            <Link href="/dashboard/billing" className="font-semibold underline underline-offset-2">
              Choose a plan
            </Link>
          </div>
        ) : trialEndingSoon ? (
          <div className="flex flex-wrap items-center justify-center gap-x-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-center text-sm text-amber-900">
            <span className="font-semibold">{trialLabel}.</span>
            <Link href="/dashboard/billing" className="font-semibold underline underline-offset-2">
              Add billing
            </Link>
            <span>so nothing pauses.</span>
          </div>
        ) : onTrial && trialLabel ? (
          <div className="flex items-center justify-center gap-2 border-b border-ink-200/70 bg-white px-4 py-1.5 text-center text-xs text-ink-500">
            <span>{trialLabel}.</span>
            <Link href="/dashboard/billing" className="font-medium text-ink-800 underline underline-offset-2">
              See plans
            </Link>
          </div>
        ) : null}
        <div className="animate-fade-in">{children}</div>
      </div>
    </div>
  );
}
