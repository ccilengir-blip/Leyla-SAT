-- Julian's voice-over for each explanation note: { "<choice id or default>": { "url": "...", "v": <VOICE_VERSION> } }.
-- Read through the existing questions policies; written by the parent or the import pipeline.
alter table public.questions add column if not exists explanation_audio jsonb not null default '{}'::jsonb;
