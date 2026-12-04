-- Core schema for Deal Analyst (PLAN.md section 6).
-- Every team table has RLS. Membership checks live in the unexposed `private` schema.

create extension if not exists vector with schema extensions;
create extension if not exists pgcrypto with schema extensions;

create schema if not exists private;
grant usage on schema private to authenticated, anon;

-- ---------------------------------------------------------------- teams
create table public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 120),
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.memberships (
  team_id uuid not null references public.teams (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('owner', 'member', 'viewer')),
  created_at timestamptz not null default now(),
  primary key (team_id, user_id)
);
create index memberships_user_idx on public.memberships (user_id);

-- Security definer so policies can check membership without recursing into memberships' own RLS.
create function private.is_member(t uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships m
    where m.team_id = t and m.user_id = (select auth.uid())
  );
$$;

create function private.can_write(t uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships m
    where m.team_id = t and m.user_id = (select auth.uid()) and m.role in ('owner', 'member')
  );
$$;

create function private.is_owner(t uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships m
    where m.team_id = t and m.user_id = (select auth.uid()) and m.role = 'owner'
  );
$$;

-- Storage paths are "<team_id>/..."; return null instead of erroring on junk.
create function private.try_uuid(s text) returns uuid
language plpgsql immutable set search_path = '' as $$
begin
  return s::uuid;
exception when others then
  return null;
end;
$$;

revoke all on function private.is_member(uuid), private.can_write(uuid), private.is_owner(uuid), private.try_uuid(text) from public;
grant execute on function private.is_member(uuid), private.can_write(uuid), private.is_owner(uuid), private.try_uuid(text) to authenticated, anon;

-- Creates a team and makes the caller its owner (used on first login, session 2.1).
create function public.create_team(team_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  new_id uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'not signed in';
  end if;
  insert into public.teams (name) values (team_name) returning id into new_id;
  insert into public.memberships (team_id, user_id, role) values (new_id, (select auth.uid()), 'owner');
  return new_id;
end;
$$;
revoke all on function public.create_team(text) from public, anon;
grant execute on function public.create_team(text) to authenticated;

-- ---------------------------------------------------------------- deals & documents
create table public.deals (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  company_name text not null,
  website text,
  stage text,
  sector text,
  geography text,
  status text not null default 'new',
  recommendation text check (recommendation in ('pursue', 'dig_deeper', 'pass')),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index deals_team_idx on public.deals (team_id, created_at desc);

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  deal_id uuid references public.deals (id) on delete cascade, -- null = fund memory (thesis, past memos)
  kind text not null check (kind in ('deck', 'bio', 'financials', 'past_memo', 'ic_note', 'thesis', 'web_page')),
  title text,
  url text,
  storage_path text,
  doc_date date,
  status text not null default 'pending',
  error text,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index documents_team_deal_idx on public.documents (team_id, deal_id);

create table public.theses (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  raw_doc_id uuid references public.documents (id) on delete set null,
  json jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
create index theses_team_idx on public.theses (team_id);

create table public.slides (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  document_id uuid not null references public.documents (id) on delete cascade,
  number int not null,
  title text,
  text text not null default '',
  tables jsonb,
  chart_values jsonb,
  image_heavy boolean not null default false,
  unique (document_id, number)
);
create index slides_team_idx on public.slides (team_id);

-- Retrieval unit. `kind` copies documents.kind so search can filter without a join.
-- embedding size must match EMBED_DIM (768).
create table public.chunks (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  document_id uuid not null references public.documents (id) on delete cascade,
  deal_id uuid references public.deals (id) on delete cascade,
  kind text not null,
  slide_number int,
  section text,
  text text not null,
  metadata jsonb not null default '{}'::jsonb, -- title, url, fetched_at … for citations
  embedding extensions.vector(768),
  fts tsvector generated always as (to_tsvector('english', coalesce(section, '') || ' ' || text)) stored,
  char_start int,
  char_end int,
  created_at timestamptz not null default now()
);
create index chunks_scope_idx on public.chunks (team_id, deal_id, kind);
create index chunks_document_idx on public.chunks (document_id);
create index chunks_fts_idx on public.chunks using gin (fts);
create index chunks_embedding_idx on public.chunks using hnsw (embedding extensions.vector_cosine_ops);

-- ---------------------------------------------------------------- analysis outputs
create table public.extractions (
  id uuid primary key default gen_random_uuid(),
  deal_id uuid not null references public.deals (id) on delete cascade,
  team_id uuid not null references public.teams (id) on delete cascade,
  json jsonb not null,
  edited_json jsonb,
  created_at timestamptz not null default now()
);
create index extractions_deal_idx on public.extractions (deal_id, created_at desc);

create table public.claims (
  id uuid primary key default gen_random_uuid(),
  deal_id uuid not null references public.deals (id) on delete cascade,
  team_id uuid not null references public.teams (id) on delete cascade,
  text text not null,
  category text,
  slide int,
  quote text,
  verdict text check (verdict in ('supported', 'contradicted', 'unverifiable')),
  rationale text,
  evidence jsonb not null default '[]'::jsonb
);
create index claims_deal_idx on public.claims (deal_id);

create table public.analyses (
  id uuid primary key default gen_random_uuid(),
  deal_id uuid not null references public.deals (id) on delete cascade,
  team_id uuid not null references public.teams (id) on delete cascade,
  dimension text not null,
  score int check (score between 1 and 5),
  confidence text,
  summary_md text,
  sources jsonb not null default '[]'::jsonb
);
create index analyses_deal_idx on public.analyses (deal_id);

create table public.memos (
  id uuid primary key default gen_random_uuid(),
  deal_id uuid not null references public.deals (id) on delete cascade,
  team_id uuid not null references public.teams (id) on delete cascade,
  body_md text not null,
  sources jsonb not null default '[]'::jsonb,
  recommendation text check (recommendation in ('pursue', 'dig_deeper', 'pass')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index memos_deal_idx on public.memos (deal_id, created_at desc);

create table public.analysis_runs (
  id uuid primary key default gen_random_uuid(),
  deal_id uuid not null references public.deals (id) on delete cascade,
  team_id uuid not null references public.teams (id) on delete cascade,
  stage text not null,
  status text not null default 'pending' check (status in ('pending', 'running', 'done', 'error')),
  error text,
  provider text,
  calls int not null default 0,
  started_at timestamptz,
  finished_at timestamptz
);
create index analysis_runs_deal_idx on public.analysis_runs (deal_id);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  deal_id uuid not null references public.deals (id) on delete cascade,
  team_id uuid not null references public.teams (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  role text not null check (role in ('user', 'assistant')),
  content jsonb not null,
  sources jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);
create index messages_deal_idx on public.messages (deal_id, created_at);

create table public.audit_log (
  id bigint generated always as identity primary key,
  team_id uuid references public.teams (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  action text not null,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index audit_log_team_idx on public.audit_log (team_id, created_at desc);

-- ---------------------------------------------------------------- quotas & cache (server only)
create table public.usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null default current_date,
  deals_run int not null default 0,
  questions int not null default 0,
  primary key (user_id, day)
);

create table public.usage_global (
  day date primary key default current_date,
  deals_run int not null default 0,
  llm_calls int not null default 0,
  search_credits int not null default 0
);

create table public.cache (
  key text primary key,
  body jsonb not null,
  fetched_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- triggers
create function private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
create trigger theses_touch before update on public.theses for each row execute function private.touch_updated_at();
create trigger memos_touch before update on public.memos for each row execute function private.touch_updated_at();

-- Audit log is insert-only for everyone, service role included. The one exception is a
-- cascade from deleting the whole team (or user), which runs inside a foreign-key trigger.
create function private.audit_log_immutable() returns trigger
language plpgsql set search_path = '' as $$
begin
  if pg_trigger_depth() > 1 then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  raise exception 'audit_log is insert-only';
end;
$$;
create trigger audit_log_no_update before update or delete on public.audit_log
  for each row execute function private.audit_log_immutable();
revoke update, delete, truncate on public.audit_log from anon, authenticated, service_role;

-- ---------------------------------------------------------------- RLS
alter table public.teams enable row level security;
alter table public.memberships enable row level security;
alter table public.deals enable row level security;
alter table public.documents enable row level security;
alter table public.theses enable row level security;
alter table public.slides enable row level security;
alter table public.chunks enable row level security;
alter table public.extractions enable row level security;
alter table public.claims enable row level security;
alter table public.analyses enable row level security;
alter table public.memos enable row level security;
alter table public.analysis_runs enable row level security;
alter table public.messages enable row level security;
alter table public.audit_log enable row level security;
alter table public.usage enable row level security;
alter table public.usage_global enable row level security; -- no policies: service role only
alter table public.cache enable row level security;        -- no policies: service role only

create policy "members read team" on public.teams for select to authenticated using (private.is_member(id));
create policy "owners update team" on public.teams for update to authenticated using (private.is_owner(id)) with check (private.is_owner(id));

create policy "members read memberships" on public.memberships for select to authenticated using (private.is_member(team_id));
create policy "owners add members" on public.memberships for insert to authenticated with check (private.is_owner(team_id));
create policy "owners change members" on public.memberships for update to authenticated using (private.is_owner(team_id)) with check (private.is_owner(team_id));
create policy "owners remove members" on public.memberships for delete to authenticated using (private.is_owner(team_id));

-- Standard team tables: members read; owners and members (not viewers) write.
do $$
declare
  t text;
begin
  foreach t in array array['deals', 'documents', 'theses', 'slides', 'chunks', 'extractions', 'claims', 'analyses', 'memos', 'analysis_runs']
  loop
    execute format('create policy "members read" on public.%I for select to authenticated using (private.is_member(team_id))', t);
    execute format('create policy "writers insert" on public.%I for insert to authenticated with check (private.can_write(team_id))', t);
    execute format('create policy "writers update" on public.%I for update to authenticated using (private.can_write(team_id)) with check (private.can_write(team_id))', t);
    execute format('create policy "writers delete" on public.%I for delete to authenticated using (private.can_write(team_id))', t);
  end loop;
end;
$$;

-- Chat: any member (demo viewers too) can ask; messages are not editable.
create policy "members read messages" on public.messages for select to authenticated using (private.is_member(team_id));
create policy "members add own messages" on public.messages for insert to authenticated
  with check (private.is_member(team_id) and user_id = (select auth.uid()));

create policy "members read audit" on public.audit_log for select to authenticated using (private.is_member(team_id));
create policy "members append audit" on public.audit_log for insert to authenticated
  with check (private.is_member(team_id) and user_id = (select auth.uid()));

create policy "own usage" on public.usage for select to authenticated using (user_id = (select auth.uid()));
