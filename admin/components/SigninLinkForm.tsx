'use client';

import { useFormStatus } from 'react-dom';
import { requestSigninLinkAction } from '@/app/login/actions';

/**
 * "Email me a sign-in link" — passwordless entry used on the login page and
 * on deal pages people reach from email links.
 */
export function SigninLinkForm({
  next,
  back,
  dealId,
  defaultEmail,
  label = 'Email me a sign-in link',
  compact = false,
}: {
  next: string;
  back: string;
  dealId?: string | null;
  defaultEmail?: string | null;
  label?: string;
  compact?: boolean;
}) {
  return (
    <form action={requestSigninLinkAction} className={compact ? 'space-y-2.5' : 'space-y-3'}>
      <input type="hidden" name="next" value={next} />
      <input type="hidden" name="back" value={back} />
      {dealId ? <input type="hidden" name="deal_id" value={dealId} /> : null}
      <div>
        <label htmlFor="signin-link-email" className="label">
          Email
        </label>
        <input
          id="signin-link-email"
          name="email"
          type="email"
          required
          autoComplete="email"
          inputMode="email"
          defaultValue={defaultEmail || ''}
          placeholder="you@example.com"
          className="input mt-1.5"
        />
      </div>
      <SubmitButton label={label} />
    </form>
  );
}

function SubmitButton({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      data-loading={pending ? 'true' : undefined}
      className="btn-primary w-full"
    >
      {pending ? 'Sending…' : label}
    </button>
  );
}
