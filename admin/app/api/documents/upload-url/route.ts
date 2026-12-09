import { NextResponse } from 'next/server';
import { resolveCaller } from '@/lib/bearerAuth';
import { getDealAccess } from '@/lib/dealAccess';
import { getSupabaseServiceRoleClient } from '@/lib/supabaseServer';
import { isFirmPlanActive } from '@/lib/planGate';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/documents/upload-url
 * Body: { searchId: string, fileName: string }
 * → { path, token }
 *
 * Mints a one-time signed upload URL for the deal's folder in the private
 * client-docs bucket. Anyone who can see documents on the deal can add one —
 * the realtor on an attorney's deal, the attorney, a lender with document
 * access — not only the host firm's staff. The browser uploads the bytes
 * straight to storage with the token (no size limits from our servers), then
 * calls /api/documents/record to save it and notify people.
 */
function safeName(name: string): string {
  const base = name.split(/[\\/]/).pop() || 'file';
  const cleaned = base.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
  return (cleaned || 'file').slice(-120);
}

export async function POST(req: Request) {
  const me = await resolveCaller(req);
  if (!me?.user_id) {
    return NextResponse.json({ error: 'Not signed in.' }, { status: 401 });
  }
  const body = (await req.json().catch(() => ({}))) as { searchId?: string; fileName?: string };
  if (!body.searchId || !body.fileName) {
    return NextResponse.json({ error: 'searchId and fileName are required.' }, { status: 400 });
  }
  const access = await getDealAccess(body.searchId, me);
  if (!access?.hasAccess || !(access.isHostStaff || access.canSeeDocuments)) {
    return NextResponse.json({ error: "You can't add documents to this deal." }, { status: 403 });
  }
  if (!(await isFirmPlanActive(access.deal.firm_id))) {
    return NextResponse.json(
      { error: "This deal's plan isn't active, so new documents are paused." },
      { status: 402 }
    );
  }

  const path = `${access.deal.firm_id}/${access.deal.id}/${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 7)}-${safeName(body.fileName)}`;
  const service = getSupabaseServiceRoleClient();
  const { data, error } = await service.storage.from('client-docs').createSignedUploadUrl(path);
  if (error || !data?.token) {
    return NextResponse.json({ error: error?.message || 'Could not start the upload.' }, { status: 502 });
  }
  return NextResponse.json({ path: data.path || path, token: data.token });
}
