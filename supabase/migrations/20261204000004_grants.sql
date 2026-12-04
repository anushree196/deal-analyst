-- Table privileges for the API roles. Newer Supabase projects don't auto-grant tables created
-- by migrations, so grant exactly what each role needs. RLS still decides which rows.
-- anon (logged-out visitors) gets nothing.

grant select, insert, update, delete on
  public.teams, public.memberships, public.deals, public.documents, public.theses, public.slides,
  public.chunks, public.extractions, public.claims, public.analyses, public.memos, public.analysis_runs
to authenticated;

grant select, insert on public.messages, public.audit_log to authenticated;
grant select on public.usage to authenticated;
-- cache and usage_global: no grants to authenticated (server only).

grant select, insert, update, delete on all tables in schema public to service_role;
-- Keep the audit log insert-only for the service role too.
revoke update, delete, truncate on public.audit_log from service_role;

grant usage, select on all sequences in schema public to authenticated, service_role;

-- Same rules for tables added by later migrations.
alter default privileges in schema public grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public grant usage, select on sequences to authenticated, service_role;
