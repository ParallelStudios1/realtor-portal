-- 0076: Commercial real estate and leases.
--
-- Additive only. Every new column is nullable or defaults to today's
-- behavior ('sale', 'residential'), so the web app and the mobile builds
-- already in the stores keep working exactly as they do now.
--
-- A deal's flavor is three independent choices:
--   kind              buyer | seller   the side we represent. On a lease the
--                                      same two values mean tenant | landlord,
--                                      so every listing/offer trigger keeps
--                                      working unchanged.
--   transaction_type  sale | lease
--   property_class    residential | commercial

-- 1. What kind of deal it is, plus the lease terms.
alter table public.client_searches
  add column if not exists transaction_type text not null default 'sale',
  add column if not exists property_class text not null default 'residential',
  add column if not exists property_type text,
  add column if not exists lease_rate numeric,
  add column if not exists lease_rate_basis text,
  add column if not exists lease_term_months integer,
  add column if not exists lease_start date,
  add column if not exists lease_end date,
  add column if not exists lease_type text,
  add column if not exists leased_sf integer,
  add column if not exists security_deposit numeric,
  add column if not exists ti_allowance_psf numeric,
  add column if not exists free_rent_months numeric,
  add column if not exists rent_escalation_pct numeric,
  add column if not exists commission_amount numeric;

comment on column public.client_searches.transaction_type is 'sale | lease';
comment on column public.client_searches.property_class is 'residential | commercial';
comment on column public.client_searches.lease_rate is 'Agreed base rent, in lease_rate_basis units. offer_amount / counter_offer_amount use the same units on a lease.';
comment on column public.client_searches.lease_rate_basis is 'month | year (total rent) or sf_year | sf_month (per square foot)';
comment on column public.client_searches.closing_date is 'Sale: closing day. Lease: lease signing date.';

do $$ begin
  alter table public.client_searches
    add constraint client_searches_transaction_type_check
    check (transaction_type in ('sale', 'lease'));
exception when duplicate_object then null; end $$;

do $$ begin
  alter table public.client_searches
    add constraint client_searches_property_class_check
    check (property_class in ('residential', 'commercial'));
exception when duplicate_object then null; end $$;

do $$ begin
  alter table public.client_searches
    add constraint client_searches_lease_rate_basis_check
    check (lease_rate_basis is null or lease_rate_basis in ('month', 'year', 'sf_year', 'sf_month'));
exception when duplicate_object then null; end $$;

-- 2. Commercial property facts, and the asking rent for spaces and rentals.
alter table public.houses
  add column if not exists property_type text,
  add column if not exists units integer,
  add column if not exists building_class text,
  add column if not exists zoning text,
  add column if not exists noi numeric,
  add column if not exists cap_rate numeric,
  add column if not exists occupancy_pct numeric,
  add column if not exists lease_rate numeric,
  add column if not exists lease_rate_basis text,
  add column if not exists lease_type text,
  add column if not exists opex_psf numeric,
  add column if not exists parking_spaces integer,
  add column if not exists clear_height_ft numeric,
  add column if not exists loading_docks integer;

comment on column public.houses.lease_rate is 'Asking rent for a space or rental, in lease_rate_basis units.';
comment on column public.houses.opex_psf is 'Estimated operating expenses / CAM, $ per SF per year.';

do $$ begin
  alter table public.houses
    add constraint houses_lease_rate_basis_check
    check (lease_rate_basis is null or lease_rate_basis in ('month', 'year', 'sf_year', 'sf_month'));
exception when duplicate_object then null; end $$;

-- 3. Lease proposals and rental applications logged on a landlord's listing.
alter table public.listing_offers
  add column if not exists rate_basis text,
  add column if not exists term_months integer;

do $$ begin
  alter table public.listing_offers
    add constraint listing_offers_rate_basis_check
    check (rate_basis is null or rate_basis in ('month', 'year', 'sf_year', 'sf_month'));
exception when duplicate_object then null; end $$;

-- 4. Property managers can be added to any deal.
alter type public.party_role add value if not exists 'property_manager';

-- 5. A leased listing closes the landlord's deal, the same way a sold
--    listing closes a seller's. Otherwise identical to the live definition.
create or replace function public._seller_phase_on_listing_status()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare target public.deal_phase;
begin
  if new.listing_status is distinct from old.listing_status and new.search_id is not null then
    if new.listing_status = 'active' then target := 'awaiting_offer';
    elsif new.listing_status = 'under_contract' then target := 'under_contract';
    elsif new.listing_status in ('sold', 'leased') then target := 'closed';
    else target := null;
    end if;
    if target is not null then
      update public.client_searches set phase = target
        where id = new.search_id
          and kind = 'seller'
          and _phase_ord(phase) < _phase_ord(target);
    end if;
  end if;
  return new;
end;
$function$;
