-- Restored from the applied migration record (20260826191656).
-- Attorney-led deals.
--
-- Until now every deal was orchestrated by a realtor and owned by a brokerage
-- firm. Real-estate ATTORNEYS also run deals (closing counsel often quarterbacks
-- the transaction), so:
--   1. firms gain a type: 'brokerage' (default, all existing rows) or
--      'law_firm' (created when an attorney signs up to run their own practice)
--   2. client_searches records who orchestrates: 'realtor' (default) or
--      'attorney'. Attorney-led deals may have NO realtor_id/client_id at
--      creation; parties are attached via deal_participants + invites.

alter table firms
  add column if not exists firm_type text not null default 'brokerage';

do $$ begin
  alter table firms
    add constraint firms_firm_type_check
    check (firm_type in ('brokerage','law_firm'));
exception when duplicate_object then null; end $$;

comment on column firms.firm_type is
  'brokerage = realtor-led firm (default). law_firm = an attorney practice that orchestrates its own deals.';

alter table client_searches
  add column if not exists orchestrated_by text not null default 'realtor';

do $$ begin
  alter table client_searches
    add constraint client_searches_orchestrated_by_check
    check (orchestrated_by in ('realtor','attorney'));
exception when duplicate_object then null; end $$;

comment on column client_searches.orchestrated_by is
  'Who quarterbacks this deal. attorney-led deals live under a law_firm and may have null realtor_id.';

-- Fast lookup of a law firm's deals for the attorney dashboard.
create index if not exists idx_client_searches_orchestrated
  on client_searches (firm_id, orchestrated_by);
