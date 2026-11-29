-- Open access (Cengiz, 2026-11-29): no sign-in. The app uses the public anon key, and everyone who
-- opens it is Leyla's single profile. The anon key ships in the app, so anyone with the link can read
-- live questions and her progress, and add sessions. Nothing here lets them edit or delete questions.
-- The signed-in policies from 0001 stay in place and still work.

-- The 0001 policies call member_role(), which anon may not run; limit them to signed-in users.
alter policy members_self on public.members to authenticated;
alter policy questions_read_live on public.questions to authenticated;
alter policy questions_parent_review on public.questions to authenticated;
alter policy questions_parent_update on public.questions to authenticated;
alter policy sessions_read on public.sessions to authenticated;
alter policy sessions_insert on public.sessions to authenticated;
alter policy sessions_finish on public.sessions to authenticated;
alter policy attempts_read on public.attempts to authenticated;
alter policy attempts_insert on public.attempts to authenticated;
alter policy checkpoints_read on public.checkpoints to authenticated;
alter policy checkpoints_write on public.checkpoints to authenticated;
alter policy domain_stats_read on public.domain_stats to authenticated;
alter policy weekly_notes_parent on public.weekly_notes to authenticated;
alter policy figures_read on storage.objects to authenticated;

alter table public.sessions alter column user_id drop not null;
alter table public.attempts alter column user_id drop not null;

create policy questions_open_read on public.questions for select to anon
  using (status in ('live', 'review'));

create policy sessions_open_read on public.sessions for select to anon using (true);
create policy sessions_open_insert on public.sessions for insert to anon with check (true);
-- Only an open session can be closed; started_at stays locked by sessions_lock_start.
create policy sessions_open_finish on public.sessions for update to anon
  using (ended_at is null) with check (true);

create policy attempts_open_read on public.attempts for select to anon using (true);
create policy attempts_open_insert on public.attempts for insert to anon
  with check (exists (select 1 from public.sessions s where s.id = session_id and s.ended_at is null));

create policy checkpoints_open_read on public.checkpoints for select to anon using (true);
create policy domain_stats_open_read on public.domain_stats for select to anon using (true);
create policy weekly_notes_open_read on public.weekly_notes for select to anon using (true);
create policy figures_open_read on storage.objects for select to anon using (bucket_id = 'figures');

-- Parent review of flagged questions: keep (live) or retire, and only for rows in 'review'.
create or replace function public.review_question(p_id text, p_keep boolean) returns void
language sql security definer set search_path = public as $$
  update public.questions set status = case when p_keep then 'live' else 'retired' end
  where id = p_id and status = 'review'
$$;
revoke execute on function public.review_question(text, boolean) from public;
grant execute on function public.review_question(text, boolean) to anon, authenticated;
