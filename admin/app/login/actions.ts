'use server';

import { redirect } from 'next/navigation';
import { getSupabaseServerClient } from '@/lib/supabaseSsr';

export async function loginAction(formData: FormData) {
  const email = (formData.get('email') as string | null)?.trim().toLowerCase();
  const password = formData.get('password') as string | null;
  // Only honor internal paths so this can't be turned into an open redirect.
  const rawNext = (formData.get('next') as string | null) || '/dashboard';
  const next = rawNext.startsWith('/') ? rawNext : '/dashboard';

  if (!email || !password) {
    redirect('/login?error=' + encodeURIComponent('Email and password required.'));
  }

  const supabase = getSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error) {
    redirect('/login?error=' + encodeURIComponent(error.message));
  }

  // When no explicit destination was requested, send each role straight to
  // its own home. (Server-action redirects skip the middleware hop, so a
  // client signing in used to land on /dashboard's URL showing /client's
  // content.)
  let dest = next;
  if (next === '/dashboard' && data?.user) {
    const { data: row } = await supabase
      .from('users')
      .select('role')
      .eq('id', data.user.id)
      .maybeSingle();
    const role = (row?.role as string) || null;
    dest =
      role === 'client' ? '/client' : role === 'attorney' ? '/attorney' : next;
  }

  redirect(dest);
}

export async function logoutAction() {
  const supabase = getSupabaseServerClient();
  await supabase.auth.signOut();
  redirect('/');
}

/**
 * "Email me a sign-in link". Always answers the same way whether or not the
 * address has an account or is on the deal, so it never reveals either.
 * `back` is where to return with the confirmation (the login page or a deal).
 */
export async function requestSigninLinkAction(formData: FormData) {
  const email = ((formData.get('email') as string | null) || '').trim().toLowerCase();
  const rawNext = (formData.get('next') as string | null) || '/dashboard';
  const next = rawNext.startsWith('/') && !rawNext.startsWith('//') ? rawNext : '/dashboard';
  const dealId = ((formData.get('deal_id') as string | null) || '').trim() || null;
  const rawBack = (formData.get('back') as string | null) || '/login';
  const back = rawBack.startsWith('/') && !rawBack.startsWith('//') ? rawBack : '/login';

  const withParams = (params: Record<string, string>) => {
    const [path, query] = back.split('?');
    const sp = new URLSearchParams(query || '');
    for (const [k, v] of Object.entries(params)) sp.set(k, v);
    return path + '?' + sp.toString();
  };

  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    redirect(withParams({ next, error: 'Enter a valid email address.' }));
  }

  const { sendSigninLink } = await import('@/lib/signinLink');
  const r = await sendSigninLink({ email, next, dealId });
  if (!r.sent && r.reason === 'throttled') {
    redirect(
      withParams({
        next,
        email,
        notice: 'We just sent a link to that address. Give it a minute, and check spam.',
      })
    );
  }
  redirect(withParams({ next, email, sent: '1' }));
}

/** Sign out, then come back to sign in with a different account. */
export async function switchAccountAction(formData: FormData) {
  const rawNext = (formData.get('next') as string | null) || '/dashboard';
  const next = rawNext.startsWith('/') && !rawNext.startsWith('//') ? rawNext : '/dashboard';
  const supabase = getSupabaseServerClient();
  await supabase.auth.signOut();
  redirect('/login?next=' + encodeURIComponent(next));
}
