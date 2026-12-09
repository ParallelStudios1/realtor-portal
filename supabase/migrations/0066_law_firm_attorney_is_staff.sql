-- Restored from the applied migration record (20260826200740).
-- Attorneys who own a practice are STAFF of that practice.
--
-- Every staff RLS policy in the schema is shaped `firm_id = current_firm_id()
-- AND is_staff_role()`, so widening is_staff_role() here gives a law-firm
-- attorney full staff read/write across their own firm's deals — and nothing
-- anywhere else, because the firm_id predicate still binds.
--
-- Attorneys attached to a BROKERAGE (invited guests) are deliberately still
-- excluded: their firm_type is 'brokerage', so this stays false for them and
-- their access remains the scoped participant view it has always been.
create or replace function public.is_staff_role()
returns boolean
language sql
stable security definer
set search_path to 'public'
as $function$
  select exists (
    select 1
    from public.users u
    left join public.firms f on f.id = u.firm_id
    where u.id = auth.uid()
      and (
        u.role in ('realtor','firm_admin','super_admin','owner','manager','agent')
        or (u.role = 'attorney' and f.firm_type = 'law_firm')
      )
  );
$function$;
