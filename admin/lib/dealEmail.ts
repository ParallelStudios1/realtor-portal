import { sendEmail, escapeHtml } from './email';
import { dealType, phaseHeadlineFor, phaseLabelFor, roleLabelFor } from './dealKind';
import { getSupabaseServiceRoleClient } from './supabaseServer';

/**
 * Deal-wide email notifications (phase changes, new documents, other events).
 *
 * Shared rules for every message here:
 *   - The person who did the thing is named, and doesn't get emailed about it.
 *     ("Eric Logan shared a document", never "Your realtor shared…" on a deal
 *     the closing attorney runs.)
 *   - One button. It opens the deal for people with an account, and is the
 *     person's own invite link for anyone who hasn't set one up yet — so the
 *     first click always lands somewhere that works.
 *   - Never throws; returns how many emails went out.
 */

const SITE = () => process.env.SITE_URL || 'https://realtorportal.parallelstudios.co';

type Recipient = { email: string; name: string; role: string };

type DealContext = {
  id: string;
  name: string | null;
  kind: string | null;
  transaction_type: string | null;
  property_class: string | null;
  firmName: string;
  firmContactEmail: string | null;
  dealLabel: string;
  replyTo: string | null;
  recipients: Map<string, Recipient>;
  /** lower(email) → link for people with no account but a pending invite. */
  inviteLinks: Map<string, string>;
  /** lower(email)s that already have an account. */
  hasAccount: Set<string>;
};

async function loadDealContext(searchId: string): Promise<DealContext | null> {
  const service = getSupabaseServiceRoleClient();
  const { data: deal } = await service
    .from('client_searches')
    .select(
      `id, name, kind, transaction_type, property_class, attorney_email, attorney_name,
       firm:firms ( name, contact_email ),
       client:users!client_searches_client_id_fkey ( id, full_name, email ),
       realtor:users!client_searches_realtor_id_fkey ( id, full_name, email )`
    )
    .eq('id', searchId)
    .maybeSingle();
  if (!deal) return null;
  const d = deal as any;

  const { data: parts } = await service
    .from('deal_participants')
    .select('external_email, external_name, role, user_id')
    .eq('search_id', searchId);

  const recipients = new Map<string, Recipient>();
  const add = (email: string | null | undefined, name: string | null | undefined, role: string) => {
    if (!email) return;
    const k = email.toLowerCase();
    if (!recipients.has(k)) recipients.set(k, { email: k, name: name || email, role });
  };
  // The principal client: "client" on a residential or commercial purchase
  // (as always), otherwise their side of the table — seller, tenant, landlord.
  const t = dealType(d);
  add(
    d.client?.email,
    d.client?.full_name,
    t.side === 'seller' ? 'seller' : t.lease ? 'buyer' : 'client'
  );
  add(d.realtor?.email, d.realtor?.full_name, 'realtor');
  add(d.attorney_email, d.attorney_name, 'attorney');

  const linkedIds = ((parts as any[]) || []).map((p) => p.user_id).filter(Boolean);
  const linked = new Map<string, any>();
  if (linkedIds.length) {
    const { data: lu } = await service
      .from('users')
      .select('id, email, full_name')
      .in('id', linkedIds);
    for (const u of (lu as any[]) || []) linked.set(u.id, u);
  }
  for (const p of (parts as any[]) || []) {
    const u = p.user_id ? linked.get(p.user_id) : null;
    if (u?.email) add(u.email, u.full_name, p.role);
    add(p.external_email, p.external_name, p.role);
  }

  // Who already has an account, and invite links for everyone else.
  const emails = [...recipients.keys()];
  const hasAccount = new Set<string>();
  const inviteLinks = new Map<string, string>();
  if (emails.length) {
    // Account emails are stored lowercase (signup and invites normalize them).
    // A miss only means the person gets their invite link, whose page also
    // handles "you already have an account".
    const { data: accounts } = await service.from('users').select('email').in('email', emails);
    for (const a of (accounts as any[]) || []) if (a.email) hasAccount.add(a.email.toLowerCase());
    const { data: invites } = await service
      .from('deal_invites')
      .select('token, email, accepted_at, expires_at, created_at')
      .eq('search_id', searchId)
      .is('accepted_at', null)
      .gt('expires_at', new Date().toISOString())
      .order('created_at', { ascending: false });
    for (const inv of (invites as any[]) || []) {
      const k = (inv.email || '').toLowerCase();
      if (!k || hasAccount.has(k) || inviteLinks.has(k)) continue;
      inviteLinks.set(k, `${SITE()}/invite/${inv.token}`);
    }
  }

  const dealLabel =
    d.client?.full_name || d.client?.email || d.name || 'your deal';
  return {
    id: d.id,
    name: d.name ?? null,
    kind: d.kind ?? null,
    transaction_type: d.transaction_type ?? null,
    property_class: d.property_class ?? null,
    firmName: d.firm?.name || 'Realtor Portal',
    firmContactEmail: d.firm?.contact_email ?? null,
    dealLabel,
    replyTo: d.realtor?.email || d.attorney_email || d.firm?.contact_email || null,
    recipients,
    inviteLinks,
    hasAccount,
  };
}

async function actorName(actorUserId: string | null | undefined): Promise<{ name: string | null; email: string | null }> {
  if (!actorUserId) return { name: null, email: null };
  const service = getSupabaseServiceRoleClient();
  const { data } = await service
    .from('users')
    .select('full_name, email')
    .eq('id', actorUserId)
    .maybeSingle();
  return {
    name: (data as any)?.full_name || (data as any)?.email || null,
    email: ((data as any)?.email || '').toLowerCase() || null,
  };
}

/** "client", "tenant", "co-realtor"… for the email footnote. */
function roleText(role: string, ctx: DealContext): string {
  if (role === 'client') return 'client';
  return roleLabelFor(role, ctx).toLowerCase();
}

function linkFor(ctx: DealContext, email: string, hash = ''): { url: string; label: string } {
  const invite = ctx.inviteLinks.get(email);
  if (invite) return { url: invite, label: 'Open the deal' };
  return { url: `${SITE()}/deal/${ctx.id}${hash}`, label: 'Open the deal' };
}

function layout(input: {
  firmName: string;
  heading: string;
  greetingName: string;
  paragraphs: string[];
  extraHtml?: string;
  cta: { url: string; label: string };
  footnote: string;
}) {
  return `
<div style="background:#F8FAFC;padding:32px 16px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0F172A">
  <div style="max-width:560px;margin:0 auto;background:#FFFFFF;border:1px solid #E2E8F0;border-radius:16px;padding:28px">
    <div style="font-size:13px;font-weight:600;color:#64748B;margin-bottom:16px">${escapeHtml(input.firmName)}</div>
    <h1 style="font-size:20px;line-height:1.3;margin:0 0 14px;font-weight:700;color:#0F172A">${escapeHtml(input.heading)}</h1>
    <p style="margin:0 0 12px;font-size:15px;line-height:1.55;color:#334155">Hi ${escapeHtml(input.greetingName)},</p>
    ${input.paragraphs
      .map((p) => `<p style="margin:0 0 12px;font-size:15px;line-height:1.55;color:#334155">${p}</p>`)
      .join('')}
    ${input.extraHtml || ''}
    <p style="margin:24px 0 8px"><a href="${input.cta.url}" style="display:inline-block;background:#0F172A;color:#FFFFFF;padding:12px 20px;border-radius:10px;font-weight:600;font-size:15px;text-decoration:none">${escapeHtml(input.cta.label)}</a></p>
    <p style="margin:12px 0 0;font-size:12px;color:#94A3B8;word-break:break-all">Or paste this link into your browser: ${input.cta.url}</p>
    <p style="margin:20px 0 0;padding-top:16px;border-top:1px solid #F1F5F9;font-size:12px;color:#94A3B8">${escapeHtml(input.footnote)}</p>
  </div>
</div>`;
}

/**
 * Phase change → every party on the deal, except whoever made the change.
 */
export async function emailEveryoneOnPhaseChange(input: {
  searchId: string;
  newPhase: string;
  message?: string;
  contractUrl?: string | null;
  importantDates?: Array<{ label: string; date: string }>;
  actorUserId?: string | null;
}): Promise<{ sent: number }> {
  const ctx = await loadDealContext(input.searchId);
  if (!ctx || ctx.recipients.size === 0) return { sent: 0 };
  const actor = await actorName(input.actorUserId);

  const phasePretty = phaseLabelFor(input.newPhase, ctx);
  const heading = phaseHeadlineFor(input.newPhase, ctx);
  const subject = `${heading} · ${ctx.dealLabel}`;
  const who = actor.name ? escapeHtml(actor.name) : escapeHtml(ctx.firmName);

  const datesHtml = (input.importantDates || []).length
    ? `<div style="margin:16px 0 4px;padding:14px 16px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:12px">
        <div style="font-size:12px;font-weight:600;color:#64748B;margin-bottom:6px">Key dates</div>
        ${(input.importantDates || [])
          .map(
            (d) =>
              `<div style="font-size:14px;line-height:1.6;color:#0F172A"><strong>${escapeHtml(d.label)}</strong> · ${escapeHtml(
                new Date(d.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
              )}</div>`
          )
          .join('')}
      </div>`
    : '';
  const msgHtml = input.message
    ? `<p style="margin:12px 0;padding:12px 14px;background:#F8FAFC;border-left:3px solid #0F172A;border-radius:6px;font-size:14px;line-height:1.55;color:#334155">${escapeHtml(input.message)}</p>`
    : '';
  const contractHtml = input.contractUrl
    ? `<p style="margin:12px 0 0;font-size:14px"><a href="${escapeHtml(input.contractUrl)}" style="color:#0F172A;font-weight:600">View the contract</a></p>`
    : '';

  let sent = 0;
  for (const [addr, r] of ctx.recipients) {
    if (actor.email && addr === actor.email) continue;
    const cta = linkFor(ctx, addr);
    const res = await sendEmail({
      to: addr,
      replyTo: ctx.replyTo || undefined,
      subject,
      text:
        `Hi ${r.name},\n\n` +
        `${actor.name || ctx.firmName} moved ${ctx.dealLabel} to ${phasePretty}.\n\n` +
        (input.message ? input.message + '\n\n' : '') +
        ((input.importantDates || []).length
          ? 'Key dates:\n' +
            (input.importantDates || [])
              .map((d) => ` - ${d.label}: ${new Date(d.date).toLocaleDateString('en-US', { timeZone: 'UTC' })}`)
              .join('\n') +
            '\n\n'
          : '') +
        (input.contractUrl ? 'Contract: ' + input.contractUrl + '\n\n' : '') +
        `${cta.label}: ${cta.url}\n`,
      html: layout({
        firmName: ctx.firmName,
        heading,
        greetingName: r.name,
        paragraphs: [`${who} moved <strong>${escapeHtml(ctx.dealLabel)}</strong> to <strong>${escapeHtml(phasePretty)}</strong>.`],
        extraHtml: msgHtml + datesHtml + contractHtml,
        cta,
        footnote: `You're getting this because you're on this deal as ${roleText(r.role, ctx)}. Reply to reach the team running it.`,
      }),
    });
    if (res.ok) sent++;
  }
  return { sent };
}

/**
 * Any other deal event (new documents, etc.). `onlyEmails` narrows the
 * audience (restricted documents); the actor is always skipped.
 */
export async function emailEveryoneDealEvent(input: {
  searchId: string;
  subjectPrefix: string;
  headline: string;
  /** Plain sentence; the actor's name is prepended when known. */
  body: string;
  /** Section of the deal page to open, e.g. '#documents'. */
  hash?: string;
  actorUserId?: string | null;
  onlyEmails?: string[] | null;
  /** Legacy: older callers passed a full URL; ignored in favor of per-person links. */
  ctaUrl?: string;
  ctaLabel?: string;
}): Promise<{ sent: number }> {
  const ctx = await loadDealContext(input.searchId);
  if (!ctx) return { sent: 0 };
  const actor = await actorName(input.actorUserId);
  const only = input.onlyEmails
    ? new Set(input.onlyEmails.map((e) => e.toLowerCase()))
    : null;

  // Restricted audiences can include people who aren't on the participant
  // list under that exact email (picked by user id) — make sure they're in.
  if (only) {
    for (const e of only) {
      if (!ctx.recipients.has(e)) ctx.recipients.set(e, { email: e, name: e, role: 'party' });
    }
  }

  const who = actor.name || ctx.firmName;
  const subject = `${input.subjectPrefix} · ${ctx.dealLabel}`;
  let sent = 0;
  for (const [addr, r] of ctx.recipients) {
    if (only && !only.has(addr)) continue;
    if (actor.email && addr === actor.email) continue;
    const cta = linkFor(ctx, addr, input.hash || '');
    const sentence = `${who} ${input.body}`;
    const res = await sendEmail({
      to: addr,
      replyTo: ctx.replyTo || undefined,
      subject,
      text: `Hi ${r.name},\n\n${sentence}\n\n${cta.label}: ${cta.url}\n`,
      html: layout({
        firmName: ctx.firmName,
        heading: input.headline,
        greetingName: r.name,
        paragraphs: [escapeHtml(sentence)],
        cta,
        footnote: `You're getting this because you're on the ${ctx.dealLabel} deal.`,
      }),
    });
    if (res.ok) sent++;
  }
  return { sent };
}
