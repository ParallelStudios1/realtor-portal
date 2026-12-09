import { NextResponse, type NextRequest } from 'next/server';
import { resolveCaller } from '@/lib/bearerAuth';
import { getDealAccess } from '@/lib/dealAccess';
import { getSupabaseServiceRoleClient } from '@/lib/supabaseServer';
import { notifyDocumentsShared } from '@/lib/documentNotify';

/**
 * POST /api/documents/notify
 * Body: { searchId, names: string[], folder?, visibility?, documentIds? }
 *
 * Kept for clients that upload on their own and then ask us to email the
 * deal (older app builds). New uploads go through /api/documents/record,
 * which notifies by itself. Recipients for restricted files always come from
 * the database; when ids aren't sent we find the just-uploaded rows by name.
 */
export async function POST(req: NextRequest) {
  const me = await resolveCaller(req);
  if (!me?.user_id) return NextResponse.json({ error: 'Not signed in.' }, { status: 401 });

  const body = await req.json().catch(() => null);
  if (!body?.searchId || !Array.isArray(body.names) || body.names.length === 0) {
    return NextResponse.json({ error: 'bad request' }, { status: 400 });
  }
  const access = await getDealAccess(String(body.searchId), me);
  if (!access?.hasAccess || !(access.isHostStaff || access.canSeeDocuments)) {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  }

  const names: string[] = body.names.map((n: unknown) => String(n)).slice(0, 50);
  let documentIds: string[] = Array.isArray(body.documentIds)
    ? body.documentIds.map((x: unknown) => String(x))
    : [];
  if (documentIds.length === 0) {
    const service = getSupabaseServiceRoleClient();
    const since = new Date(Date.now() - 15 * 60 * 1000).toISOString();
    const { data } = await service
      .from('documents')
      .select('id')
      .eq('search_id', body.searchId)
      .in('name', names)
      .gte('created_at', since);
    documentIds = ((data as any[]) || []).map((d) => d.id);
  }

  const r = await notifyDocumentsShared({
    searchId: String(body.searchId),
    documentIds,
    names,
    folder: body.folder || null,
    visibility: body.visibility || 'everyone',
    actorUserId: me.user_id,
  });
  return NextResponse.json({ ok: true, notified: r.sent });
}
