-- Hybrid search: Postgres full-text + pgvector, fused with Reciprocal Rank Fusion.
-- security invoker, so the caller's RLS applies (a user only ever searches their own team).
-- Scope: chunks of one deal (p_deal_id) plus, optionally, the fund's memory (deal_id is null).

create function public.hybrid_search(
  p_team_id uuid,
  query_text text,
  query_embedding extensions.vector(768),
  p_deal_id uuid default null,
  p_kinds text[] default null,
  p_include_fund_memory boolean default true,
  match_count int default 30,
  full_text_weight float default 1,
  semantic_weight float default 1,
  rrf_k int default 50
)
returns table (
  id uuid,
  document_id uuid,
  deal_id uuid,
  kind text,
  slide_number int,
  section text,
  text text,
  metadata jsonb,
  score float,
  fts_rank bigint,
  vec_rank bigint
)
language sql stable security invoker
set search_path = public, extensions
set hnsw.iterative_scan = relaxed_order -- keep finding neighbours after the team/deal filter
as $$
with q as (
  -- OR the query terms so long natural-language questions still match on keywords;
  -- ts_rank_cd ranks chunks that match more terms higher.
  select nullif(replace(plainto_tsquery('english', query_text)::text, '&', '|'), '')::tsquery as tsq
),
scope as (
  select c.id, c.fts, c.embedding
  from public.chunks c
  where c.team_id = p_team_id
    and (p_kinds is null or c.kind = any (p_kinds))
    and ((p_deal_id is not null and c.deal_id = p_deal_id) or (p_include_fund_memory and c.deal_id is null))
),
full_text as (
  select s.id, row_number() over (order by ts_rank_cd(s.fts, q.tsq) desc) as rank_ix
  from scope s, q
  where q.tsq is not null and s.fts @@ q.tsq
  order by rank_ix
  limit least(match_count, 30) * 2
),
semantic as (
  select s.id, row_number() over (order by s.embedding <=> query_embedding) as rank_ix
  from scope s
  where s.embedding is not null and query_embedding is not null
  order by rank_ix
  limit least(match_count, 30) * 2
)
select
  c.id, c.document_id, c.deal_id, c.kind, c.slide_number, c.section, c.text, c.metadata,
  coalesce(1.0 / (rrf_k + ft.rank_ix), 0.0) * full_text_weight
    + coalesce(1.0 / (rrf_k + sm.rank_ix), 0.0) * semantic_weight as score,
  ft.rank_ix as fts_rank,
  sm.rank_ix as vec_rank
from full_text ft
full outer join semantic sm on ft.id = sm.id
join public.chunks c on c.id = coalesce(ft.id, sm.id)
order by score desc
limit least(match_count, 30);
$$;

revoke all on function public.hybrid_search(uuid, text, extensions.vector, uuid, text[], boolean, int, float, float, int) from public, anon;
grant execute on function public.hybrid_search(uuid, text, extensions.vector, uuid, text[], boolean, int, float, float, int) to authenticated, service_role;
