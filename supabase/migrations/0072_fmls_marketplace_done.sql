-- Restored from the applied migration record (20260914202423).
-- When the firm confirmed they completed FMLS's Marketplace self-subscribe
-- step. Drives the in-app "Finish FMLS setup" card. Additive.
alter table public.firms
  add column if not exists fmls_marketplace_done_at timestamptz;
