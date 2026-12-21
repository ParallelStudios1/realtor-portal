import { NextResponse } from 'next/server';
import { resolveCaller } from '@/lib/bearerAuth';
import { getDealAccess } from '@/lib/dealAccess';
import { getSupabaseServiceRoleClient } from '@/lib/supabaseServer';
import { DOCUMENT_FOLDERS_ALL } from '@/lib/dealKind';
import { notifyDocumentsShared } from '@/lib/documentNotify';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/documents/record
 * Body: {
 *   searchId,
 *   files: [{ path, name, mime?, size? }],   // paths from /api/documents/upload-url
 *   folder?,                                  // 'General' by default
 *   visibility?: 'everyone' | 'firm' | 'restricted',
 *   recipients?: [{ userId?, email? }],       // for 'restricted'
 *   notify?: boolean                          // default true
 * }
 *
 * Saves uploaded files as deal documents, records who may see restricted
 * ones, logs the activity and emails the right people. The one write path for
 * documents from every surface (dashboard, shared deal page, mobile).
 */
// Every folder a deal of any kind offers (lib/dealKind), incl. "Listing".
const FOLDERS = new Set(DOCUMENT_FOLDERS_ALL);

export async function POST(req: Request) {
  const me = await resolveCaller(req);
  if (!me?.user_id) {
    return NextResponse.json({ error: 'Not signed in.' }, { status: 401 });
  }
  const body = (await req.json().catch(() => ({}))) as {
    searchId?: string;
    files?: Array<{ path?: string; name?: string; mime?: string | null; size?: number | null }>;
    folder?: string;
    visibility?: string;
    recipients?: Array<{ userId?: string | null; email?: string | null }>;
    notify?: boolean;
  };
  if (!body.searchId || !Array.isArray(body.files) || body.files.length === 0) {
    return NextResponse.json({ error: 'searchId and files are required.' }, { status: 400 });
  }
  const access = await getDealAccess(body.searchId, me);
  if (!access?.hasAccess || !(access.isHostStaff || access.canSeeDocuments)) {
    return NextResponse.json({ error: "You can't add documents to this deal." }, { status: 403 });
  }

  // 'firm' (team only) means the host firm's team, so only its staff may use it.
  let visibility = ['everyone', 'firm', 'restricted'].includes(body.visibility || '')
    ? (body.visibility as 'everyone' | 'firm' | 'restricted')
    : 'everyone';
  if (visibility === 'firm' && !access.isHostStaff) visibility = 'everyone';
  const folder = FOLDERS.has(body.folder || '') ? (body.folder as string) : 'General';

  const prefix = `${access.deal.firm_id}/${access.deal.id}/`;
  const files = body.files
    .filter((f) => typeof f.path === 'string' && f.path.startsWith(prefix) && !f.path.includes('..'))
    .slice(0, 25);
  if (files.length === 0) {
    return NextResponse.json({ error: 'No valid files to save.' }, { status: 400 });
  }

  const service = getSupabaseServiceRoleClient();
  const rows = files.map((f) => ({
    firm_id: access.deal.firm_id,
    search_id: access.deal.id,
    name: (f.name || f.path!.split('/').pop() || 'Document').slice(0, 200),
    storage_path: f.path!,
    mime_type: f.mime || null,
    file_size: typeof f.size === 'number' ? f.size : null,
    folder,
    visibility,
    uploaded_by: me.user_id,
  }));
  const { data: inserted, error } = await service.from('documents').insert(rows).select('id, name');
  if (error || !inserted) {
    return NextResponse.json({ error: error?.message || 'Could not save the document.' }, { status: 500 });
  }
  const ids = (inserted as any[]).map((d) => d.id as string);

  if (visibility === 'restricted') {
    const recips = (body.recipients || [])
      .map((r) => ({
        user_id: r.userId || null,
        recipient_email: r.userId ? null : (r.email || '').trim().toLowerCase() || null,
      }))
      .filter((r) => r.user_id || r.recipient_email);
    // The uploader always keeps access to what they shared.
    recips.push({ user_id: me.user_id, recipient_email: null });
    const seen = new Set<string>();
    const unique = recips.filter((r) => {
      const k = r.user_id || r.recipient_email || '';
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    const recipientRows = ids.flatMap((id) => unique.map((r) => ({ document_id: id, ...r })));
    if (recipientRows.length) await service.from('document_recipients').insert(recipientRows);
  }

  await service.from('activities').insert({
    firm_id: access.deal.firm_id,
    search_id: access.deal.id,
    actor_id: me.user_id,
    action: 'document_uploaded',
    target: rows.length === 1 ? rows[0].name : `${rows.length} documents`,
    metadata: { folder, visibility, count: rows.length },
  });

  let notified = 0;
  if (body.notify !== false) {
    try {
      const r = await notifyDocumentsShared({
        searchId: access.deal.id,
        documentIds: ids,
        names: rows.map((r) => r.name),
        folder,
        visibility,
        actorUserId: me.user_id,
      });
      notified = r.sent;
    } catch (e: any) {
      console.error('[documents/record] notify failed', e?.message || e);
    }
  }

  return NextResponse.json({ ok: true, ids, notified });
}
