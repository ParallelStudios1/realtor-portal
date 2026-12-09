-- Restored from the applied migration record (20260731231900).
-- Apple defers downgrades and crossgrades to the end of the paid period.
-- Without somewhere to record that, the app can only show the CURRENT plan and
-- a user who just requested a switch is told nothing happened — or worse, that
-- it failed. These columns hold "what you'll move to, and when".
alter table firms
  add column if not exists iap_pending_product_id text,
  add column if not exists iap_pending_starts_at timestamptz;

comment on column firms.iap_pending_product_id is
  'Apple autoRenewProductId when it differs from the active product: the plan that takes effect at the next renewal.';
comment on column firms.iap_pending_starts_at is
  'Apple renewalDate — when iap_pending_product_id becomes the active plan.';
