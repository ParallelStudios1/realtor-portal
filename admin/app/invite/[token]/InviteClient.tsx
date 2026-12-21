'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useFormStatus } from 'react-dom';
import { acceptInviteAction } from './actions';
import { dealType } from '@/lib/dealKind';
import { AuthShell, AuthNotice } from '@/components/AuthShell';

type Firm = {
  name: string;
  brand_color: string | null;
  accent_color: string | null;
  logo_url: string | null;
  tagline: string | null;
};
type Realtor = { full_name: string | null; email: string | null };
type Search = {
  id: string;
  name: string | null;
  kind: string | null;
  phase: string | null;
  realtor: Realtor | null;
  client: { id: string; full_name: string | null; email: string | null } | null;
};
type Invite = {
  id: string;
  token: string;
  role: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  search_id: string;
  firm_id: string;
  accepted_at: string | null;
  firm: Firm | null;
  search: Search | null;
};

/**
 * "You've been added to a deal" — the landing for every invite link.
 * Wears the inviting firm's brand, says who invited you and as what, and
 * finishes everything (account, sign-in, deal access) in one step.
 */
export function InviteClient({
  invite,
  expired,
  hasAccount,
  alreadySignedInAsRecipient,
  error,
}: {
  invite: Invite;
  expired: boolean;
  hasAccount: boolean;
  alreadySignedInAsRecipient: boolean;
  error?: string | null;
}) {
  const firm = invite.firm;
  const search = invite.search as any;
  const brandColor = firm?.brand_color || '#0F172A';
  const attorneyLed = search?.orchestrated_by === 'attorney';
  const inviterName = attorneyLed
    ? search?.attorney_name || search?.attorney_email || 'The closing attorney'
    : search?.realtor?.full_name || search?.realtor?.email || firm?.name || 'Your agent';
  const role = invite.role;
  const isRealtor = role === 'realtor' || role === 'co_realtor';
  const isClient = role === 'buyer' || role === 'seller';
  const dealPath = '/deal/' + invite.search_id;
  const landing = isClient ? '/client' : isRealtor ? '/dashboard/deals/' + invite.search_id : dealPath;

  const [fullName, setFullName] = useState(invite.name || '');
  const [email, setEmail] = useState(invite.email || '');
  const [password, setPassword] = useState('');
  const [firmName, setFirmName] = useState('');

  const brand = firm
    ? { name: firm.name, logoUrl: firm.logo_url, color: firm.brand_color, tagline: firm.tagline }
    : null;

  // "purchase" / "sale", or "lease" on a lease deal.
  const lease = dealType(search).lease;
  const dealWord = lease ? 'lease' : search?.kind === 'seller' ? 'sale' : 'purchase';
  const dealName = search?.client?.full_name || search?.name || null;

  if (invite.accepted_at) {
    return (
      <AuthShell brand={brand}>
        <h1 className="text-2xl font-semibold tracking-tight text-ink-900">You&rsquo;re already set up</h1>
        <p className="mt-1.5 text-sm text-ink-500">
          This invitation has been accepted. Sign in to open the deal.
        </p>
        <Link href={dealPath} className="btn-primary mt-6 w-full" style={{ backgroundColor: brandColor }}>
          Open the deal
        </Link>
      </AuthShell>
    );
  }

  if (expired) {
    return (
      <AuthShell brand={brand}>
        <h1 className="text-2xl font-semibold tracking-tight text-ink-900">This invitation expired</h1>
        <p className="mt-1.5 text-sm text-ink-500">
          Enter your email on the deal page and we&rsquo;ll send you a fresh link.
        </p>
        <Link href={dealPath} className="btn-primary mt-6 w-full" style={{ backgroundColor: brandColor }}>
          Get a new link
        </Link>
      </AuthShell>
    );
  }

  if (alreadySignedInAsRecipient) {
    return (
      <AuthShell brand={brand}>
        <h1 className="text-2xl font-semibold tracking-tight text-ink-900">
          Welcome back{invite.name ? `, ${invite.name.split(' ')[0]}` : ''}
        </h1>
        <p className="mt-1.5 text-sm text-ink-500">You&rsquo;re signed in. Open the deal to keep going.</p>
        <Link href={landing} className="btn-primary mt-6 w-full" style={{ backgroundColor: brandColor }}>
          Open the deal
        </Link>
      </AuthShell>
    );
  }

  const intro = (
    <>
      <h1 className="text-2xl font-semibold tracking-tight text-ink-900">
        You&rsquo;ve been added as {roleWord(role, lease)}
      </h1>
      <p className="mt-1.5 text-sm leading-relaxed text-ink-500">
        <span className="font-medium text-ink-800">{inviterName}</span>
        {firm?.name && !String(inviterName).includes(firm.name) ? ` at ${firm.name}` : ''} added you to{' '}
        {dealName ? (
          <>
            the <span className="font-medium text-ink-800">{dealName}</span> {dealWord}
          </>
        ) : (
          `a ${dealWord}`
        )}
        .
      </p>
      {error && (
        <div className="mt-5">
          <AuthNotice tone="error">{error}</AuthNotice>
        </div>
      )}
    </>
  );

  if (hasAccount) {
    return (
      <AuthShell brand={brand}>
        {intro}
        <form action={acceptInviteAction} className="mt-6 space-y-4">
          <input type="hidden" name="token" value={invite.token} />
          <input type="hidden" name="full_name" value={fullName || invite.name || ''} />
          <input type="hidden" name="email" value={invite.email || ''} />
          <div>
            <label className="label">Email</label>
            <div className="input mt-1.5 bg-ink-50 text-ink-500">{invite.email}</div>
          </div>
          <div>
            <div className="flex items-baseline justify-between">
              <label htmlFor="invite-password" className="label">
                Password
              </label>
              <Link
                href={
                  '/login?mode=link&email=' +
                  encodeURIComponent(invite.email || '') +
                  '&next=' +
                  encodeURIComponent(dealPath)
                }
                className="text-xs font-medium text-ink-500 hover:text-ink-900"
              >
                Forgot it? Email me a link
              </Link>
            </div>
            <input
              id="invite-password"
              name="password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="input mt-1.5"
            />
          </div>
          <Submit brand={brandColor} label="Open the deal" />
        </form>
      </AuthShell>
    );
  }

  return (
    <AuthShell brand={brand}>
      {intro}
      <p className="mt-4 rounded-xl bg-ink-50 px-3.5 py-3 text-sm leading-relaxed text-ink-600">
        {explainer(role, firm?.name || 'the firm', lease)}
      </p>
      <form action={acceptInviteAction} className="mt-6 space-y-4">
        <input type="hidden" name="token" value={invite.token} />
        <Field label="Your name" name="full_name" value={fullName} onChange={setFullName} autoComplete="name" />
        <Field label="Email" name="email" type="email" value={email} onChange={setEmail} autoComplete="email" />
        {isRealtor && (
          <Field
            label="Your brokerage"
            name="firm_name"
            value={firmName}
            onChange={setFirmName}
            required={false}
            hint="Optional. You can change it later."
          />
        )}
        <Field
          label="Create a password"
          name="password"
          type="password"
          value={password}
          onChange={setPassword}
          minLength={8}
          autoComplete="new-password"
          hint="At least 8 characters."
        />
        <Submit brand={brandColor} label={isRealtor ? 'Join and open the deal' : 'Open the deal'} />
      </form>
    </AuthShell>
  );
}

function roleWord(role: string, lease = false): string {
  switch (role) {
    case 'realtor':
      return 'the realtor';
    case 'co_realtor':
      return 'co-realtor';
    case 'attorney':
      return 'the attorney';
    case 'buyer':
      return lease ? 'a tenant' : 'a buyer';
    case 'seller':
      return lease ? 'the landlord' : 'a seller';
    case 'property_manager':
      return 'the property manager';
    case 'inspector':
      return 'the inspector';
    case 'lender':
      return 'the lender';
    case 'mortgage_broker':
      return 'the mortgage broker';
    case 'title_agent':
      return 'the title agent';
    case 'appraiser':
      return 'the appraiser';
    default:
      return 'a party';
  }
}

function explainer(role: string, firmName: string, lease = false): string {
  if (role === 'realtor' || role === 'co_realtor')
    return `Your account is free. You'll see this deal's documents, dates and messages, and can add documents yourself. ${firmName} covers everything on this deal.`;
  if (role === 'attorney')
    return 'Free for you. Review the contract, documents, signing status and key dates, and message every party in one place.';
  if (role === 'buyer' || role === 'seller')
    return lease
      ? "Follow every step to a signed lease, see your documents and dates, and message your team. There's a phone app too, for updates as they happen."
      : "Follow every step from offer to closing, see your documents and dates, and message your team. There's a phone app too, for updates as they happen.";
  return "Free for you. You'll see the parts of this deal that were shared with you — documents, dates and messages, depending on your role.";
}

function Field({
  label,
  name,
  type = 'text',
  value,
  onChange,
  minLength,
  hint,
  required = true,
  autoComplete,
}: {
  label: string;
  name: string;
  type?: string;
  value: string;
  onChange: (v: string) => void;
  minLength?: number;
  hint?: string;
  required?: boolean;
  autoComplete?: string;
}) {
  return (
    <div>
      <label htmlFor={'inv-' + name} className="label">
        {label}
      </label>
      <input
        id={'inv-' + name}
        name={name}
        type={type}
        required={required}
        minLength={minLength}
        autoComplete={autoComplete}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="input mt-1.5"
      />
      {hint && <p className="mt-1 text-xs text-ink-500">{hint}</p>}
    </div>
  );
}

function Submit({ brand, label }: { brand: string; label: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      data-loading={pending ? 'true' : undefined}
      className="btn-primary w-full"
      style={{ backgroundColor: brand }}
    >
      {pending ? 'One moment…' : label}
    </button>
  );
}
