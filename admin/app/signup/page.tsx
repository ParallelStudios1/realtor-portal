import Link from 'next/link';
import { signupAction } from './actions';
import { SignupForm } from './SignupForm';
import { AuthShell, AuthNotice } from '@/components/AuthShell';

export const metadata = { title: 'Create an account' };

/**
 * Role-picker signup. Realtors and attorneys create their firm or practice;
 * buyers and sellers connect to their agent. One form, one server action.
 */
export default function SignupPage({
  searchParams,
}: {
  searchParams: {
    error?: string;
    role?: string;
    email?: string;
    next?: string;
  };
}) {
  // Deal links land here with ?email=…&next=/deal/<id>. Prefill the email and
  // carry `next` through to the signed-in landing (internal paths only).
  const prefilledEmail = (searchParams.email || '').trim() || undefined;
  const safeNext =
    typeof searchParams.next === 'string' &&
    searchParams.next.startsWith('/') &&
    !searchParams.next.startsWith('//')
      ? searchParams.next
      : undefined;
  const isInvite = Boolean(prefilledEmail && safeNext);
  const loginHref = safeNext ? '/login?next=' + encodeURIComponent(safeNext) : '/login';

  return (
    <AuthShell>
      <h1 className="text-2xl font-semibold tracking-tight text-ink-900">
        {isInvite ? "You've been added to a deal" : 'Create your account'}
      </h1>
      <p className="mt-1.5 text-sm text-ink-500">
        {isInvite
          ? "Set up your free account and we'll take you straight to it."
          : 'Choose the option that describes you.'}
      </p>

      {searchParams.error && (
        <div className="mt-5">
          <AuthNotice tone="error">{searchParams.error}</AuthNotice>
        </div>
      )}

      <SignupForm
        action={signupAction}
        initialRole={
          (searchParams.role as 'realtor' | 'buyer' | 'seller' | 'attorney') || null
        }
        prefilledEmail={prefilledEmail}
        next={safeNext}
      />

      <p className="mt-6 border-t border-ink-100 pt-5 text-center text-sm text-ink-500">
        Already have an account?{' '}
        <Link href={loginHref} className="font-semibold text-ink-900 hover:underline">
          Sign in
        </Link>
      </p>
    </AuthShell>
  );
}
