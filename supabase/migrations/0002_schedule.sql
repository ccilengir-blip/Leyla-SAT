-- Run the weekly analyst every Sunday at 18:00 UTC.
-- Before applying: enable the pg_cron and pg_net extensions, and store the project URL and
-- service role key in Vault as 'project_url' and 'service_role_key'.
select cron.schedule(
  'weekly-analyst',
  '0 18 * * 0',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/analyst',
    headers := jsonb_build_object('Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key'))
  );
  $$
);
