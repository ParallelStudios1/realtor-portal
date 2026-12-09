-- 0073: Deal access fixes.
--
-- Fixes realtors invited onto attorney-led deals who couldn't open documents
-- (or got a 404 from emailed links), and tightens who can read a firm's files.
--
-- 1) The realtor on a deal is a full collaborator, same as a co-realtor.
--    'realtor' was missing from the role defaults, so every realtor an attorney
--    invited got documents, messages and financials switched OFF. Only rows
--    still carrying that exact fallback pattern are corrected; anything a
--    person customized by hand is left alone.
update public.deal_participants
   set can_view_documents = true,
       can_view_financials = true,
       can_view_messages = true
 where role = 'realtor'
   and can_view_documents = false
   and can_view_financials = false
   and can_view_messages = false;

-- 2) Link participant rows to real accounts. Invite acceptance never stored
--    user_id (the invite's participant_id wasn't being read), so link from the
--    accepted invite first, then from any account with the same email.
update public.deal_participants dp
   set user_id = di.accepted_by
  from public.deal_invites di
 where di.participant_id = dp.id
   and dp.user_id is null
   and di.accepted_by is not null;

update public.deal_participants dp
   set user_id = u.id
  from public.users u
 where dp.user_id is null
   and dp.external_email is not null
   and lower(u.email) = lower(dp.external_email);

-- 3) Document rows. A firm's CLIENTS (and invited parties attached to the
--    firm as clients) could read every document in the firm because the firm
--    branch had no staff check. Staff keep full access; everyone else goes
--    through can_view_document (visibility + recipient list).
drop policy if exists documents_read on public.documents;
create policy documents_read on public.documents
  for select using (
    (firm_id = public.current_firm_id() and public.is_staff_role())
    or uploaded_by = auth.uid()
    or (
      search_id in (select cs.id from public.client_searches cs where cs.client_id = auth.uid())
      and public.can_view_document(documents.*)
    )
  );

-- Cross-firm collaborators (realtor / co-realtor on another firm's deal):
-- read what's shared with them, add documents, edit only their own uploads.
drop policy if exists documents_collab_write on public.documents;
drop policy if exists documents_collab_read on public.documents;
drop policy if exists documents_collab_insert on public.documents;
drop policy if exists documents_collab_update on public.documents;
drop policy if exists documents_collab_delete on public.documents;
create policy documents_collab_read on public.documents
  for select using (
    public.can_collab_on_search(search_id)
    and (public.can_view_document(documents.*) or uploaded_by = auth.uid())
  );
create policy documents_collab_insert on public.documents
  for insert with check (public.can_collab_on_search(search_id));
create policy documents_collab_update on public.documents
  for update using (public.can_collab_on_search(search_id) and uploaded_by = auth.uid())
  with check (public.can_collab_on_search(search_id));
create policy documents_collab_delete on public.documents
  for delete using (public.can_collab_on_search(search_id) and uploaded_by = auth.uid());

-- 4) Files in the private client-docs bucket. Same hole: the firm-folder
--    policies had no role check, so a client could read, overwrite or delete
--    any file in their realtor's firm. Staff only now. Everyone else gets files
--    through /api/documents/sign-url, which checks deal access and visibility.
drop policy if exists "client-docs realtor read firm" on storage.objects;
create policy "client-docs realtor read firm" on storage.objects
  for select using (
    bucket_id = 'client-docs'
    and (storage.foldername(name))[1] = (public.current_firm_id())::text
    and public.is_staff_role()
  );
drop policy if exists "client-docs realtor write firm" on storage.objects;
create policy "client-docs realtor write firm" on storage.objects
  for insert with check (
    bucket_id = 'client-docs'
    and (storage.foldername(name))[1] = (public.current_firm_id())::text
    and public.is_staff_role()
  );
drop policy if exists "client-docs realtor update firm" on storage.objects;
create policy "client-docs realtor update firm" on storage.objects
  for update using (
    bucket_id = 'client-docs'
    and (storage.foldername(name))[1] = (public.current_firm_id())::text
    and public.is_staff_role()
  ) with check (
    bucket_id = 'client-docs'
    and (storage.foldername(name))[1] = (public.current_firm_id())::text
    and public.is_staff_role()
  );
drop policy if exists "client-docs realtor delete firm" on storage.objects;
create policy "client-docs realtor delete firm" on storage.objects
  for delete using (
    bucket_id = 'client-docs'
    and (storage.foldername(name))[1] = (public.current_firm_id())::text
    and public.is_staff_role()
  );
-- This policy never matched anything: inside the subquery `name` resolved to
-- client_searches.name (the deal's name), not the file path. Clients open files
-- through the signed-URL API, so it's removed rather than "fixed" into a
-- visibility-blind direct read.
drop policy if exists "client-docs client read own search" on storage.objects;

-- 5) Passwordless sign-in links ("Email me a sign-in link"). Service-role only;
--    used to throttle repeat requests.
create table if not exists public.signin_link_requests (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  search_id uuid references public.client_searches(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists signin_link_requests_email_idx
  on public.signin_link_requests (lower(email), created_at desc);
alter table public.signin_link_requests enable row level security;
