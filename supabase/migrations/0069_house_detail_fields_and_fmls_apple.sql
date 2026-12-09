-- Restored from the applied migration record (20260905192246).
-- Dedicated columns for the facts FMLS (and agents) know about a house,
-- instead of cramming them into notes. Additive only.
alter table public.houses
  add column if not exists year_built integer,
  add column if not exists lot_acres numeric,
  add column if not exists annual_taxes numeric,
  add column if not exists hoa_fee numeric,
  add column if not exists hoa_frequency text;

-- Apple-billed FMLS add-on (mirror of fmls_stripe_subscription_id).
alter table public.firms
  add column if not exists fmls_apple_original_transaction_id text;
