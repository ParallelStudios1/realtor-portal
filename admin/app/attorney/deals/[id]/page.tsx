import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

/**
 * The old attorney-only deal view. Every party now uses the one shared deal
 * page, which shows attorneys everything this page did (documents with
 * upload, dates, signatures, numbers, people, messages) — so this forwards.
 */
export default function AttorneyDealRedirect({ params }: { params: { id: string } }) {
  redirect('/deal/' + params.id);
}
