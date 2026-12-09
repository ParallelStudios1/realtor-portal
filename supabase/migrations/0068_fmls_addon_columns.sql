-- Restored from the applied migration record (20260905175317).
-- FMLS paid add-on (firm-level, no trial).
alter table public.firms
  add column if not exists fmls_active boolean not null default false,
  add column if not exists fmls_stripe_subscription_id text,
  add column if not exists fmls_activated_at timestamptz;
