-- Cadence SRM — Keyword search for the assistant. Matches any word and ranks by how many match, so a full
-- question still finds results. Row level security decides which private rows the caller can see.
create or replace function public.search_knowledge(p_query text, p_match_count int default 6)
returns table (
  source_type text,
  source_id text,
  source_url text,
  title text,
  content text,
  verified_at timestamptz,
  score real
)
language sql
stable
security invoker
set search_path = ''
as $$
  with q as (
    select nullif(replace(plainto_tsquery('english', left(p_query, 500))::text, ' & ', ' | '), '')::tsquery as any_word,
           plainto_tsquery('english', left(p_query, 500)) as all_words
  )
  select kc.source_type, kc.source_id, kc.source_url, kc.title, kc.content, kc.verified_at,
         (ts_rank_cd(kc.tsv, q.any_word) + case when kc.tsv @@ q.all_words then 1 else 0 end)::real as score
  from public.knowledge_chunks kc
  cross join q
  where kc.tsv @@ q.any_word
    and (kc.visibility = 'public' or kc.owner_id = (select auth.uid()))
  order by score desc, kc.verified_at desc
  limit greatest(1, least(p_match_count, 20));
$$;

grant execute on function public.search_knowledge(text, int) to anon, authenticated;
