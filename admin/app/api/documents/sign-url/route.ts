import { NextResponse } from 'next/server';
import { resolveCaller } from '@/lib/bearerAuth';
import { getDealAccess, filterVisibleDocuments } from '@/lib/dealAccess';
import { getSupabaseServiceRoleClient } from '@/lib/supabaseServer';

export const runtime = 'nodejs';

/**
 * POST /api/documents/sign-url
 * Body: { storage_path?: string, document_id?: string, download?: boolean }
 *
 * Issues a short-lived signed URL for a file in the private client-docs
 * bucket. Cookie session (web) or Bearer token (mobile).
 *
 * The caller must be able to see documents on the file's deal (host staff,
 * the principal client, the attorney, the realtor / co-realtor, or a party
 * with document access) AND be allowed to see this particular document —
 * team-only files stay with the team, restricted files only open for the
 * people they were shared with. Always returns JSON.
 */
export async function POST(req: Request) {
  try {
    const me = await resolveCaller(req);
    if (!me?.user_id) {
      return NextResponse.json({ error: 'Please sign in again.' }, { status: 401 });
    }
    const body = (await req.json().catch(() => ({}))) as {
      storage_path?: string;
      document_id?: string;
      download?: boolean;
    };

    const service = getSupabaseServiceRoleClient();
    let docQuery = service
      .from('documents')
      .select('id, name, search_id, firm_id, storage_path, visibility, uploaded_by');
    if (body.document_id) docQuery = docQuery.eq('id', body.document_id);
    else if (body.storage_path) docQuery = docQuery.eq('storage_path', body.storage_path.trim());
    else return NextResponse.json({ error: 'document_id or storage_path is required.' }, { status: 400 });
    const { data: doc } = await docQuery.limit(1).maybeSingle();
    if (!doc || !(doc as any).search_id) {
      return NextResponse.json({ error: 'That document no longer exists.' }, { status: 404 });
    }
    const d = doc as any;

    const access = await getDealAccess(d.search_id, me);
    if (!access?.hasAccess || !(access.isHostStaff || access.canSeeDocuments)) {
      return NextResponse.json({ error: "You don't have access to this document." }, { status: 403 });
    }
    const visible = await filterVisibleDocuments([d], me, access.isHostStaff);
    if (visible.length === 0) {
      return NextResponse.json(
        { error: 'This document was shared with specific people only.' },
        { status: 403 }
      );
    }

    const { data, error } = await service.storage
      .from('client-docs')
      .createSignedUrl(d.storage_path, 600, body.download ? { download: d.name || true } : undefined);
    if (error || !data?.signedUrl) {
      return NextResponse.json({ error: 'The file could not be opened. Try again.' }, { status: 502 });
    }
    return NextResponse.json({ url: data.signedUrl, name: d.name });
  } catch (err: any) {
    console.error('[documents/sign-url] ', err);
    return NextResponse.json({ error: err?.message || 'Unexpected error.' }, { status: 500 });
  }
}
