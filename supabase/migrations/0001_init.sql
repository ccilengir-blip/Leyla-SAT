-- Leyla SAT practice app: initial schema.
-- Private to two people: Leyla (student) and Cengiz (parent). Add them to public.members after sign-up.

create table public.members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role text not null check (role in ('student', 'parent')),
  display_name text not null
);

create or replace function public.member_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.members where user_id = auth.uid()
$$;

-- Verified College Board questions. Only status = 'live' is ever served.
create table public.questions (
  id text primary key,
  source text not null default 'college-board-eqb',
  source_id text not null unique,
  section text not null check (section in ('RW', 'MATH')),
  domain text not null,
  skill text not null,
  difficulty text not null check (difficulty in ('Easy', 'Medium', 'Hard')),
  passage text,
  stem text not null,
  figure_url text,
  choices jsonb not null default '[]',
  answer jsonb not null,
  rationale text not null,
  explanations jsonb not null default '{}',
  diagram jsonb,
  status text not null default 'draft' check (status in ('draft', 'verified', 'live', 'retired', 'review')),
  review_note text,
  created_at timestamptz not null default now()
);
create index questions_serve on public.questions (domain, difficulty, status);

-- One 15-minute session. started_at is set by the server, so the clock can't be reset from the app.
create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) default auth.uid(),
  section text not null check (section in ('RW', 'MATH')),
  domain text not null,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  answered int,
  correct int,
  percent int,
  medium_hard_correct int,
  end_note text
);

create table public.attempts (
  id bigint generated always as identity primary key,
  session_id uuid not null references public.sessions (id) on delete cascade,
  user_id uuid not null references auth.users (id) default auth.uid(),
  question_id text not null references public.questions (id),
  response text not null,
  correct boolean not null,
  tier text not null,
  seconds int not null,
  is_follow_up boolean not null default false,
  follow_up_of text references public.questions (id),
  created_at timestamptz not null default now()
);
create index attempts_user_time on public.attempts (user_id, created_at desc);

-- Bluebook practice test scores (weekly checkpoints from the study plan).
create table public.checkpoints (
  id bigint generated always as identity primary key,
  taken_on date not null,
  rw_score int,
  math_score int,
  notes text
);

-- Domain weights written by the weekly analyst; read by the rotation.
create table public.domain_stats (
  domain text primary key,
  accuracy numeric,
  updated_at timestamptz not null default now()
);

create table public.weekly_notes (
  week_start date primary key,
  note text not null,
  created_at timestamptz not null default now()
);

-- Accuracy per skill and tier (the mastery model), computed from attempts.
create view public.skill_mastery with (security_invoker = true) as
select q.domain, q.skill, a.tier,
       count(*) as attempts,
       avg(case when a.correct then 1 else 0 end)::numeric(4,3) as accuracy,
       max(a.created_at) as last_seen
from public.attempts a join public.questions q on q.id = a.question_id
group by q.domain, q.skill, a.tier;

-- Starts a session with the server's clock and returns it.
create or replace function public.start_session(p_section text, p_domain text)
returns public.sessions language plpgsql security invoker as $$
declare s public.sessions;
begin
  insert into public.sessions (section, domain) values (p_section, p_domain) returning * into s;
  return s;
end $$;

create or replace function public.server_now() returns timestamptz language sql stable as $$ select now() $$;

-- Row-level security: only members can read; the student writes her own sessions and attempts.
alter table public.members enable row level security;
alter table public.questions enable row level security;
alter table public.sessions enable row level security;
alter table public.attempts enable row level security;
alter table public.checkpoints enable row level security;
alter table public.domain_stats enable row level security;
alter table public.weekly_notes enable row level security;

create policy members_self on public.members for select using (user_id = auth.uid() or public.member_role() = 'parent');
create policy questions_read_live on public.questions for select using (public.member_role() is not null and status = 'live');
create policy questions_parent_review on public.questions for select using (public.member_role() = 'parent');
create policy questions_parent_update on public.questions for update using (public.member_role() = 'parent');
create policy sessions_read on public.sessions for select using (user_id = auth.uid() or public.member_role() = 'parent');
create policy sessions_insert on public.sessions for insert with check (user_id = auth.uid() and public.member_role() = 'student');
-- She may only close her own session (ended_at, results); started_at stays as the server set it.
create policy sessions_finish on public.sessions for update using (user_id = auth.uid());
create policy attempts_read on public.attempts for select using (user_id = auth.uid() or public.member_role() = 'parent');
create policy attempts_insert on public.attempts for insert with check (user_id = auth.uid() and public.member_role() = 'student');
create policy checkpoints_read on public.checkpoints for select using (public.member_role() is not null);
create policy checkpoints_write on public.checkpoints for all using (public.member_role() = 'parent');
create policy domain_stats_read on public.domain_stats for select using (public.member_role() is not null);
create policy weekly_notes_parent on public.weekly_notes for select using (public.member_role() = 'parent');

-- Block edits to started_at after insert.
create or replace function public.lock_started_at() returns trigger language plpgsql as $$
begin
  new.started_at := old.started_at;
  return new;
end $$;
create trigger sessions_lock_start before update on public.sessions
for each row execute function public.lock_started_at();

-- Storage bucket for question figures (private; members read).
insert into storage.buckets (id, name, public) values ('figures', 'figures', false) on conflict do nothing;
create policy figures_read on storage.objects for select using (bucket_id = 'figures' and public.member_role() is not null);
