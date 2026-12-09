-- Restored from the applied migration record (20260914201634).
-- The buyer's FMLS agent/office ID, captured at add-on checkout so each
-- purchase can be registered as a Marketplace subscription (FMLS bills the
-- vendor per registered subscriber). Additive.
alter table public.firms
  add column if not exists fmls_member_id text;
