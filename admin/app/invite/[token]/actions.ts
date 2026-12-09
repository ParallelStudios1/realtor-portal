'use server';

import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { createClient } from '@supabase/supabase-js';
import { getSupabaseServerClient } from '@/lib/supabaseSsr';
import { getSupabaseServiceRoleClient } from '@/lib/supabaseServer';

/**
 * Accept an invite. Branches by role and existing-account state.
 *
 * Common contract:
 *   - token: deal_invites.token (uuid string)
 *   - password (for new accounts that need one - clients + realtors)
 *   - any role-specific fields: full_name, firm_name, etc.
 *
 * After:
 *   - upserts public.users with the right role + firm_id
 *   - signs the recipient in (cookie session)
 *   - marks the invite accepted
 *   - redirects to the right post-accept landing (deal, attorney dash)
 */
export async function acceptInviteAction(formData: FormData) {
  const token = (formData.get('token') as string | null)?.trim();
  if (!token) redirect('/');

  const service = getSupabaseServiceRoleClient();
  const { data: invite } = await service
    .from('deal_invites')
    .select(
      'id, token, role, name, email, phone, search_id, firm_id, participant_id, expires_at, accepted_at'
    )
    .eq('token', token)
    .maybeSingle();
  if (!invite) redirect('/');

  const inv = invite as any;
  if (inv.expires_at && new Date(inv.expires_at).getTime() < Date.now()) {
    redirect('/invite/' + token + '?error=expired');
  }

  const fullName =
    ((formData.get('full_name') as string | null) || inv.name || '').trim();
  const firmName = ((formData.get('firm_name') as string | null) || '').trim();
  const password = (formData.get('password') as string | null) || '';
  // The recipient confirms their email so we can attach to an account
  // (the realtor may have typed a typo when adding them).
  const email = (
    (formData.get('email') as string | null) ||
    inv.email ||
    ''
  )
    .trim()
    .toLowerCase();

  if (!email) {
    redirect('/invite/' + token + '?error=missing_email');
  }
  if (!fullName) {
    redirect('/invite/' + token + '?error=missing_name');
  }

  const role = (inv.role as string) || 'other';
  const isRealtor = role === 'realtor' || role === 'co_realtor';
  const isAttorney = role === 'attorney';
  const isClient = role === 'buyer' || role === 'seller';

  // 1. Find or create the auth.users row.
  let authUserId: string | null = null;
  const { data: list } = await service.auth.admin.listUsers();
  const existing = list?.users?.find(
    (u) => u.email?.toLowerCase() === email.toLowerCase()
  );
  if (existing) {
    authUserId = existing.id;
    // Make sure email is confirmed so password login works without a
    // dance.
    await service.auth.admin
      .updateUserById(existing.id, {
        email_confirm: true,
        user_metadata: {
          ...(existing.user_metadata || {}),
          full_name: fullName,
        },
      })
      .catch(() => {});
    if (password && password.length >= 8) {
      // They're using this form to also set a password - honor it.
      await service.auth.admin
        .updateUserById(existing.id, { password })
        .catch(() => {});
    }
  } else {
    // New account. Realtors + clients need a password; attorneys and
    // "other" roles can also set one if they typed it.
    if (!password || password.length < 8) {
      redirect('/invite/' + token + '?error=password_required');
    }
    const { data: created, error: createErr } =
      await service.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: fullName, role },
      });
    if (createErr || !created?.user?.id) {
      redirect(
        '/invite/' +
          token +
          '?error=' +
          encodeURIComponent('Could not create account: ' + (createErr?.message || ''))
      );
    }
    authUserId = created!.user!.id;
  }

  // 2. Make sure they have a public.users row. Someone who ALREADY belongs to
  //    a firm keeps it — accepting an invite must never move an attorney out
  //    of their own practice, or a client out of their realtor's firm. Only
  //    brand-new accounts are attached here.
  const { data: existingRow } = await service
    .from('users')
    .select('id, firm_id, full_name')
    .eq('id', authUserId)
    .maybeSingle();
  const hasHome = !!existingRow?.firm_id;

  if (hasHome) {
    if (!existingRow?.full_name && fullName) {
      await service.from('users').update({ full_name: fullName }).eq('id', authUserId);
    }
  } else if (isRealtor) {
    // Realtors get their own firm (free trial) — they are not members of the
    // host firm; the host's plan covers them on this deal.
    const slugBase = (firmName || email.split('@')[0] || 'firm')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40);
    let slug = slugBase || 'firm';
    for (let i = 0; i < 5; i++) {
      const { data: clash } = await service
        .from('firms')
        .select('id')
        .eq('slug', slug)
        .maybeSingle();
      if (!clash) break;
      slug = `${slugBase}-${Math.random().toString(36).slice(2, 6)}`;
    }
    const { data: firm } = await service
      .from('firms')
      .insert({
        name: firmName || fullName.split(' ').slice(-1).join(' ') + ' Real Estate',
        slug,
        status: 'trial',
      })
      .select('id')
      .single();
    if (!firm) {
      redirect('/invite/' + token + '?error=firm_create_failed');
    }
    await service.from('users').upsert(
      {
        id: authUserId,
        firm_id: (firm as any).id,
        email,
        full_name: fullName,
        role: 'firm_admin',
      },
      { onConflict: 'id' }
    );
  } else {
    // Attorneys attach to the host firm as a guest attorney; buyers, sellers
    // and every other party (inspector, lender, title…) attach as a client so
    // RLS treats them as a participant on this deal.
    await service.from('users').upsert(
      {
        id: authUserId,
        firm_id: inv.firm_id,
        email,
        full_name: fullName,
        role: isAttorney ? 'attorney' : 'client',
      },
      { onConflict: 'id' }
    );
  }

  // The first buyer/seller to accept becomes the deal's principal client when
  // that seat is empty.
  if (isClient) {
    await service
      .from('client_searches')
      .update({ client_id: authUserId })
      .eq('id', inv.search_id)
      .is('client_id', null)
      .then(
        () => null,
        () => null
      );
  }

  // 3. Backfill deal_participants.user_id so RLS lookups by auth.uid()
  //    work (in addition to the existing email-match path).
  if (inv.participant_id) {
    await service
      .from('deal_participants')
      .update({ user_id: authUserId })
      .eq('id', inv.participant_id);
  }

  // 4. Mark the invite accepted.
  await service
    .from('deal_invites')
    .update({ accepted_at: new Date().toISOString(), accepted_by: authUserId })
    .eq('token', token);

  // 5. Sign them in via password so the response sets the auth cookies.
  const supabase = getSupabaseServerClient();
  const finalPassword = password || (await ensurePassword(authUserId!, service));
  const { error: signInError } = await supabase.auth.signInWithPassword({
    email,
    password: finalPassword,
  });
  if (signInError) {
    // Wrong or forgotten password on an existing account. The invite is
    // already linked above, so offer the passwordless link straight to the
    // deal instead of a dead end.
    redirect(
      '/login?mode=link&email=' +
        encodeURIComponent(email) +
        '&next=' +
        encodeURIComponent('/deal/' + inv.search_id) +
        '&notice=' +
        encodeURIComponent(
          "That password didn't match. We can email you a link that signs you in instead."
        )
    );
  }

  // 6. Route by role to the right post-accept landing.
  const webDest = isClient
    ? '/client'
    : isRealtor
      ? '/dashboard/deals/' + inv.search_id
      : '/deal/' + inv.search_id;

  // Phones get pushed into the native app — that's where deals are meant to
  // be followed. The interstitial tries the app scheme, falls back to the
  // store, and always leaves a "continue on web" escape hatch (webDest).
  const ua = headers().get('user-agent') || '';
  const isPhone = /iPhone|iPod/.test(ua) || (/Android/.test(ua) && /Mobile/.test(ua));
  if (isPhone) {
    redirect('/open-app?next=' + encodeURIComponent(webDest));
  }

  redirect(webDest);
}

/**
 * Ensures the user has a password we can sign them in with. If their
 * row was created via admin invite without a password, set one we know
 * (random 32-char), so the subsequent signInWithPassword works.
 * This is a fallback path used only when the form didn't provide one.
 */
async function ensurePassword(userId: string, service: any): Promise<string> {
  const random =
    'rp_' +
    Math.random().toString(36).slice(2) +
    Math.random().toString(36).slice(2);
  await service.auth.admin
    .updateUserById(userId, { password: random })
    .catch(() => {});
  return random;
}
