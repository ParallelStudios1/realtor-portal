-- 0074: Close cross-tenant holes found in an RLS audit.
--
-- 1) Group chat was readable by ANY signed-in user: messages_private_read had
--    an unconditional "recipient is null" branch, so a brand-new account could
--    read every deal's group chat in every firm. Group messages are now
--    readable only by firm staff / principal client (messages_read), realtor
--    collaborators (messages_collab_read), the attorney named on the deal
--    (messages_attorney_read) and, via the new messages_group_read, the
--    principal client from any firm plus participants with message access.
drop policy if exists messages_private_read on public.messages;
create policy messages_private_read on public.messages
  for select using (
    sender_id = auth.uid()
    or recipient_user_id = auth.uid()
    or (recipient_email is not null and lower(recipient_email) = lower(public.current_user_email()))
  );

drop policy if exists messages_group_read on public.messages;
create policy messages_group_read on public.messages
  for select using (
    recipient_user_id is null
    and recipient_email is null
    and (
      exists (
        select 1 from public.client_searches cs
        where cs.id = messages.search_id and cs.client_id = auth.uid()
      )
      or exists (
        select 1 from public.deal_participants dp
        where dp.search_id = messages.search_id
          and dp.can_view_messages = true
          and (
            dp.user_id = auth.uid()
            or (dp.external_email is not null and lower(dp.external_email) = lower(public.current_user_email()))
          )
      )
    )
  );

-- 2) Any signed-in user could post into any deal's group chat, and could DM a
--    deal's party without being on the deal. Private messages now require the
--    sender to be on the deal; group posts go through messages_insert (staff /
--    principal client) or messages_collab_insert (realtor collaborators).
drop policy if exists messages_private_insert on public.messages;
create policy messages_private_insert on public.messages
  for insert with check (
    sender_id = auth.uid()
    and (recipient_user_id is not null or recipient_email is not null)
    and (
      public.is_deal_participant(search_id)
      or exists (
        select 1 from public.client_searches cs
        where cs.id = messages.search_id
          and (
            cs.client_id = auth.uid()
            or (cs.firm_id = public.current_firm_id() and public.is_staff_role())
            or (cs.attorney_email is not null and lower(cs.attorney_email) = lower(public.current_user_email()))
          )
      )
    )
    and exists (
      select 1 from public.deal_participants dp
      where dp.search_id = messages.search_id
        and (
          dp.user_id = messages.recipient_user_id
          or (dp.external_email is not null and lower(dp.external_email) = lower(messages.recipient_email))
        )
    )
  );

-- 3) Any signed-in user could upload or overwrite any firm's logo in the public
--    firm-assets bucket. Only the firm's own staff may now write to its folder
--    ({firm_id}/...).
drop policy if exists "auth users write firm assets" on storage.objects;
drop policy if exists "auth users update firm assets" on storage.objects;
drop policy if exists "staff write own firm assets" on storage.objects;
drop policy if exists "staff update own firm assets" on storage.objects;
create policy "staff write own firm assets" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'firm-assets'
    and (storage.foldername(name))[1] = public.current_firm_id()::text
    and public.is_staff_role()
  );
create policy "staff update own firm assets" on storage.objects
  for update to authenticated using (
    bucket_id = 'firm-assets'
    and (storage.foldername(name))[1] = public.current_firm_id()::text
    and public.is_staff_role()
  );
