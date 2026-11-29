-- Hardening from the Supabase security advisor (applied to the live project on 2026-11-29).
alter function public.start_session(text, text) set search_path = public;
alter function public.server_now() set search_path = public;
alter function public.lock_started_at() set search_path = public;
revoke execute on function public.member_role() from anon, public;
grant execute on function public.member_role() to authenticated;
