-- Restored from the applied migration record (20260912162500).
-- FMLS compliance: every displayed FMLS listing must state when its content
-- was last updated. Stamped at autofill time.
alter table public.houses
  add column if not exists fmls_updated_at timestamptz;
