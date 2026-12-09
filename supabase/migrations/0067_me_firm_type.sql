-- Restored from the applied migration record (20260826200806).
-- Expose firm_type through me() so app code can distinguish a law-firm
-- attorney (staff of their own practice) from a brokerage-guest attorney
-- without an extra query on every gate. Column added LAST so existing
-- positional consumers are unaffected.
drop function if exists public.me();
create function public.me()
returns table(
  user_id uuid, email text, full_name text, role text, firm_id uuid,
  firm_name text, firm_subdomain text, firm_logo_url text,
  firm_brand_color text, firm_status text, trial_ends_at timestamptz,
  onboarding_completed boolean, firm_type text
)
language sql security definer
set search_path to 'public'
as $function$
  select
    u.id, u.email, u.full_name, u.role::text, u.firm_id,
    f.name, f.slug, f.logo_url, f.brand_color, f.status,
    f.trial_ends_at, f.onboarding_completed, f.firm_type
  from public.users u
  left join public.firms f on f.id = u.firm_id
  where u.id = auth.uid();
$function$;
grant execute on function public.me() to authenticated, anon;
