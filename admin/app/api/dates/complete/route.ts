import { NextResponse } from 'next/server';
import { getSupabaseServiceRoleClient } from '@/lib/supabaseServer';
import { resolveCaller } from '@/lib/bearerAuth';
import { isDealStaff } from '@/lib/staff';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * POST { date_id, done } - mark an important date complete or reopen it.
 * Staff only, scoped to their firm. Mirrors the web deadlineActions so mobile
 * has the same "mark done" control.
 */
export async function POST(req: Request) {
  const me = await resolveCaller(req);
  if (!me?.firm_id) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  // Same staff definition everywhere (includes a law firm's attorneys).
  if (!isDealStaff(me)) return NextResponse.json({ error: 'forbidden' }, { status: 403 });

  const body = await req.json().catch(() => ({}));
  const dateId = String(body.date_id || '');
  const done = body.done !== false; // default to completing
  if (!dateId) return NextResponse.json({ error: 'Missing date.' }, { status: 400 });

  const service = getSupabaseServiceRoleClient();
  const { data: row } = await service
    .from('important_dates')
    .select('id, firm_id, search_id, label')
    .eq('id', dateId)
    .maybeSingle();
  if (!row || (row as any).firm_id !== me.firm_id)
    return NextResponse.json({ error: 'Date not found.' }, { status: 404 });

  const { error } = await service
    .from('important_dates')
    .update(
      done
        ? { completed_at: new Date().toISOString(), completed_by: me.user_id }
        : { completed_at: null, completed_by: null }
    )
    .eq('id', dateId);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  // Deal timeline entry, matching the web "Mark done" action.
  await service.from('activities').insert({
    firm_id: (row as any).firm_id,
    search_id: (row as any).search_id,
    actor_id: me.user_id,
    action: done ? 'deadline_completed' : 'deadline_reopened',
    target: (row as any).label,
    metadata: { date_id: dateId },
  });
  return NextResponse.json({ ok: true, done });
}
