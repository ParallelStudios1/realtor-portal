-- 0075: Admin-only helpers must never be callable with the public anon key.
--
-- delete_user_by_email / delete_user_completely (from 0018) are SECURITY
-- DEFINER and inherited Postgres' default EXECUTE grant to PUBLIC, so anyone
-- holding the anon key (it ships in the app) could delete any account. They
-- are now service-role only; the app itself never calls them.
revoke execute on function public.delete_user_by_email(text) from public, anon, authenticated;
revoke execute on function public.delete_user_completely(uuid) from public, anon, authenticated;
grant execute on function public.delete_user_by_email(text) to service_role;
grant execute on function public.delete_user_completely(uuid) to service_role;

-- Signed-in-only helpers: no anonymous access (each also checks auth.uid()).
revoke execute on function public.find_firm_by_realtor_email(text) from public, anon;
revoke execute on function public.create_client_user(text, text, text) from public, anon;
revoke execute on function public.create_firm_and_admin(text, text, text) from public, anon;
revoke execute on function public.set_house_favorite(uuid, boolean) from public, anon;
revoke execute on function public.mark_deal_phase_seen(uuid, text) from public, anon;
grant execute on function public.find_firm_by_realtor_email(text) to authenticated;
grant execute on function public.create_client_user(text, text, text) to authenticated;
grant execute on function public.create_firm_and_admin(text, text, text) to authenticated;
grant execute on function public.set_house_favorite(uuid, boolean) to authenticated;
grant execute on function public.mark_deal_phase_seen(uuid, text) to authenticated;
