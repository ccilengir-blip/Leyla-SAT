-- Ledger for the daily cloud pipeline (knowledge layer -> production layer). No question text here:
-- question_handoffs keeps each handoff's manifest (inputs, counts, source ids) and the production report;
-- source_files remembers every inbox file by sha256 so a file is processed once.
-- RLS on with no policies: only the service role (the pipeline) can read or write. The app never reads these.
create table if not exists public.question_handoffs (
  batch text primary key,
  contract text not null,
  manifest jsonb not null,
  status text not null default 'received' check (status in ('received', 'loaded', 'failed', 'rejected')),
  report jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.source_files (
  sha256 text primary key check (sha256 ~ '^[0-9a-f]{64}$'),
  source_key text not null,
  file_name text,
  batch text,
  status text not null default 'received' check (status in ('received', 'loaded', 'failed', 'rejected', 'skipped')),
  seen_at timestamptz not null default now()
);
alter table public.question_handoffs enable row level security;
alter table public.source_files enable row level security;
revoke all on public.question_handoffs, public.source_files from anon, authenticated;
