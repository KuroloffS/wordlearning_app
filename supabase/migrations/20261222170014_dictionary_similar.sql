-- "Did you mean …?": entries with a similar spelling, e.g. 'vorgesmack' → 'Vorgeschmack'. Only entries with a translation.
create extension if not exists pg_trgm with schema extensions;

create index dictionary_similar_idx on public.dictionary using gin (key extensions.gin_trgm_ops) where tr <> '';

create function public.dictionary_similar(p_word text, p_lang text)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', d.id, 'lang', d.lang, 'key', d.key, 'lemma', d.lemma, 'article', d.article, 'cls', d.cls, 'ipa', d.ipa,
        'audio', d.audio, 'tr', d.tr, 'main', d.main, 'weight', d.weight, 'similarity', d.similarity
      )
    ),
    '[]'::jsonb
  )
  from (
    select e.*, extensions.similarity(e.key, p_word) as similarity
    from public.dictionary e
    where e.key operator(extensions.%) p_word and e.tr <> '' and e.lang = p_lang
    order by similarity desc, e.weight desc
    limit 20
  ) d;
$$;
revoke execute on function public.dictionary_similar(text, text) from public, anon, authenticated;
grant execute on function public.dictionary_similar(text, text) to service_role;
