import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getMe } from '@/lib/supabaseSsr';
import { normalizeDealType } from '@/lib/dealKind';
import { DealTypePicker } from '@/components/DealTypePicker';
import { createBlankDealAction } from './actions';
import { SubmitStartDeal } from './SubmitStartDeal';

export const metadata = { title: 'New deal · Realtor Portal' };
export const dynamic = 'force-dynamic';

/**
 * "Start a new deal" - no client required.
 *
 * A name plus what kind of deal it is (residential or commercial, sale or
 * lease, which side). The realtor lands on the deal workspace right after
 * and uses Add Party to attach whoever's actually involved.
 */
export default async function NewDealPage({
  searchParams,
}: {
  // `name`/`kind` prefill the form when starting a deal from a contact/client,
  // so the realtor doesn't retype what the app already knows.
  searchParams: {
    error?: string;
    name?: string;
    kind?: string;
    transaction_type?: string;
    property_class?: string;
  };
}) {
  // Attorney-led deals have their own intake (referring realtor is the
  // client) — send law firms there so there's exactly one deal-setup flow.
  const me = await getMe();
  if ((me as any)?.firm_type === 'law_firm') redirect('/attorney/new');
  const prefillName = searchParams.name || '';
  const prefillType = normalizeDealType(searchParams);
  return (
    <main className="mx-auto max-w-2xl px-4 py-6 sm:px-6 sm:py-8">
      <Link
        href="/dashboard/deals"
        className="text-sm text-ink-500 hover:text-ink-900"
      >
        ← Back to deals
      </Link>
      <h1 className="mt-3 text-2xl font-semibold tracking-tight text-ink-900 sm:text-[28px]">Start a new deal</h1>
      <p className="mt-1 text-sm text-ink-600">
        Name it. You&apos;ll add the client, co-realtors, attorney, and anyone
        else inside the deal workspace after this.
      </p>

      {searchParams.error && (
        <div className="mt-6 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
          {searchParams.error}
        </div>
      )}

      <form
        action={async (fd) => {
          'use server';
          await createBlankDealAction({
            name: (fd.get('name') as string) || '',
            kind: ((fd.get('kind') as string) || 'buyer') as
              | 'buyer'
              | 'seller',
            transaction_type: (fd.get('transaction_type') as string) || 'sale',
            property_class: (fd.get('property_class') as string) || 'residential',
            property_type: (fd.get('property_type') as string) || null,
          });
        }}
        className="mt-8 space-y-4 rounded-xl border border-ink-200 bg-white p-6 shadow-soft"
      >
        <div>
          <label htmlFor="deal-name" className="label">
            Deal name
          </label>
          <input
            id="deal-name"
            name="name"
            type="text"
            required
            defaultValue={prefillName}
            placeholder="e.g. Westside buyer search, 123 Main St listing, Suite 200 lease"
            className="input mt-1.5"
            autoFocus
          />
          <p className="mt-1 text-[11px] text-ink-500">
            Whatever helps you tell deals apart in your dashboard.
          </p>
        </div>

        <DealTypePicker defaultValue={prefillType} withHiddenInputs />

        <SubmitStartDeal />

        <p className="text-[11px] text-ink-500">
          You won&apos;t invite anyone until you choose to. Going to{' '}
          <Link
            href="/dashboard/clients/new"
            className="font-semibold text-blue-600 hover:underline"
          >
            invite a client instead
          </Link>{' '}
          works too - same destination.
        </p>
      </form>
    </main>
  );
}
