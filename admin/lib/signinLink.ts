import { getSupabaseServiceRoleClient } from './supabaseServer';
import { sendEmail, escapeHtml } from './email';

/**
 * Passwordless access: "Email me a sign-in link".
 *
 * People get into Realtor Portal from links in emails, often on a phone, often
 * without remembering which email or password they used. This sends a
 * one-time link that signs them straight in and drops them on `next`.
 *
 *   - Has an account   → a one-time sign-in link (Supabase magic link token,
 *                        verified by our own /auth/confirm route — no Supabase
 *                        email, no redirect-URL allowlist involved).
 *   - No account yet,
 *     but on the deal  → their invite link (/invite/<token>), which sets the
 *                        account up and opens the deal.
 *   - Neither          → nothing is sent. Callers always show the same
 *                        neutral message, so this never reveals who is on a
 *                        deal or who has an account.
 *
 * Throttled per email so the form can't be used to flood an inbox.
 */

const SITE = process.env.SITE_URL || 'https://realtorportal.parallelstudios.co';

export type SigninLinkResult =
  | { sent: 'signin' | 'invite' }
  | { sent: false; reason: 'throttled' | 'unknown' | 'error' };

/** ILIKE without wildcards: `_` and `%` in an email must match literally. */
export function likeExact(s: string): string {
  return s.replace(/[\\%_]/g, (c) => '\\' + c);
}

function safeNext(next: string | null | undefined): string {
  const n = (next || '').trim();
  // Internal paths only — never an open redirect.
  return n.startsWith('/') && !n.startsWith('//') ? n : '/dashboard';
}

export async function sendSigninLink(input: {
  email: string;
  next?: string | null;
  dealId?: string | null;
}): Promise<SigninLinkResult> {
  const email = (input.email || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { sent: false, reason: 'unknown' };
  const next = safeNext(input.next);
  const service = getSupabaseServiceRoleClient();

  // Throttle: one link a minute, six an hour, per address.
  const hourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { data: recent } = await service
    .from('signin_link_requests')
    .select('created_at')
    .ilike('email', likeExact(email))
    .gte('created_at', hourAgo)
    .order('created_at', { ascending: false })
    .limit(6);
  const list = (recent as any[]) || [];
  if (
    list.length >= 6 ||
    (list[0] && Date.now() - new Date(list[0].created_at).getTime() < 60 * 1000)
  ) {
    return { sent: false, reason: 'throttled' };
  }
  await service
    .from('signin_link_requests')
    .insert({ email, search_id: input.dealId || null });

  const { data: account } = await service
    .from('users')
    .select('id, full_name')
    .ilike('email', likeExact(email))
    .maybeSingle();

  if (account) {
    const { data: link, error } = await service.auth.admin.generateLink({
      type: 'magiclink',
      email,
    });
    const hashed = (link as any)?.properties?.hashed_token as string | undefined;
    if (error || !hashed) {
      console.error('[signinLink] generateLink failed', error?.message);
      return { sent: false, reason: 'error' };
    }
    const url =
      `${SITE}/auth/confirm?token_hash=${encodeURIComponent(hashed)}` +
      `&type=magiclink&next=${encodeURIComponent(next)}`;
    const name = (account as any).full_name as string | null;
    await sendEmail({
      to: email,
      subject: 'Your Realtor Portal sign-in link',
      text:
        (name ? `Hi ${name},\n\n` : '') +
        `Use this link to sign in to Realtor Portal. It works once and expires in an hour.\n\n${url}\n\n` +
        `If you didn't ask for this, you can ignore this email.`,
      html: emailShell(
        'Sign in to Realtor Portal',
        `<p style="margin:0 0 16px">${name ? `Hi ${escapeHtml(name)}, u` : 'U'}se the button below to sign in. It works once and expires in an hour.</p>`,
        { label: 'Sign in', url },
        "If you didn't ask for this, you can ignore this email — nothing changes until the link is used."
      ),
    });
    return { sent: 'signin' };
  }

  // No account. If this address is on the deal, send their invite link.
  if (input.dealId) {
    const { data: part } = await service
      .from('deal_participants')
      .select('id, role, external_name, firm_id')
      .eq('search_id', input.dealId)
      .ilike('external_email', likeExact(email))
      .limit(1)
      .maybeSingle();
    if (part) {
      const nowIso = new Date().toISOString();
      const { data: existing } = await service
        .from('deal_invites')
        .select('token')
        .eq('participant_id', (part as any).id)
        .is('accepted_at', null)
        .gt('expires_at', nowIso)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      let token = (existing as any)?.token as string | undefined;
      if (!token) {
        const { data: fresh } = await service
          .from('deal_invites')
          .insert({
            search_id: input.dealId,
            firm_id: (part as any).firm_id,
            participant_id: (part as any).id,
            role: (part as any).role,
            name: (part as any).external_name || null,
            email,
          })
          .select('token')
          .single();
        token = (fresh as any)?.token;
      }
      if (token) {
        const url = `${SITE}/invite/${token}`;
        await sendEmail({
          to: email,
          subject: 'Your link to the deal on Realtor Portal',
          text:
            `Here's your link to the deal. Set your name and a password once and you're in.\n\n${url}`,
          html: emailShell(
            'Open your deal',
            '<p style="margin:0 0 16px">Here’s your link to the deal. Set your name and a password once and you’re in.</p>',
            { label: 'Open the deal', url },
            'This link is just for you — please don’t forward it.'
          ),
        });
        return { sent: 'invite' };
      }
    }
  }
  return { sent: false, reason: 'unknown' };
}

/** Minimal branded email layout shared by the access emails. */
export function emailShell(
  heading: string,
  bodyHtml: string,
  cta: { label: string; url: string } | null,
  footnote?: string
): string {
  return `
<div style="background:#F8FAFC;padding:32px 16px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0F172A">
  <div style="max-width:520px;margin:0 auto;background:#FFFFFF;border:1px solid #E2E8F0;border-radius:16px;padding:28px">
    <div style="font-size:13px;font-weight:700;letter-spacing:.02em;color:#0F172A;margin-bottom:20px">Realtor Portal</div>
    <h1 style="font-size:20px;line-height:1.3;margin:0 0 12px;font-weight:700">${escapeHtml(heading)}</h1>
    <div style="font-size:15px;line-height:1.55;color:#334155">${bodyHtml}</div>
    ${
      cta
        ? `<p style="margin:24px 0 8px"><a href="${cta.url}" style="display:inline-block;background:#0F172A;color:#FFFFFF;padding:12px 20px;border-radius:10px;font-weight:600;font-size:15px;text-decoration:none">${escapeHtml(cta.label)}</a></p>
    <p style="margin:12px 0 0;font-size:12px;color:#94A3B8;word-break:break-all">Or paste this link into your browser: ${cta.url}</p>`
        : ''
    }
    ${footnote ? `<p style="margin:20px 0 0;padding-top:16px;border-top:1px solid #F1F5F9;font-size:12px;color:#94A3B8">${escapeHtml(footnote)}</p>` : ''}
  </div>
</div>`;
}
