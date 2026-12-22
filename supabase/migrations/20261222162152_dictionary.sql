-- The bot's own German ↔ Russian dictionary. Built by bot/scripts/dictionary, loaded with supabase/dictionary/load.sql.
create table public.dictionary (
  id integer primary key,                 -- stays the same between builds; Russian entries are negative
  lang text not null check (lang in ('de', 'ru')),
  key text not null,                      -- the headword in lower case, for Russian with е instead of ё
  lemma text not null,                    -- headword without article: 'Haus', 'sich freuen', 'ёжик'
  article text not null default '',       -- 'das', or 'der/das' when both are right
  cls text not null default '',           -- German: n noun, v verb, o other
  ipa text not null default '',           -- transcription; for Russian the word with its stress mark
  audio text not null default '',         -- recording on Wikimedia Commons: '7e/De-Haus.ogg'
  tr text not null default '',            -- 'банк; скамейка, скамья': meanings by ';', synonyms by ','
  main smallint not null default 1,       -- how many meanings go on the card
  weight real not null default 0,         -- decides between look-alikes
  forms text[] not null                   -- key and all inflected forms
);
comment on table public.dictionary is 'German-Russian dictionary derived from Wiktionary and OpenRussian (CC BY-SA 4.0)';

-- No policies on purpose: only the bot (service role) reads it.
alter table public.dictionary enable row level security;
revoke all on public.dictionary from anon, authenticated;

create index dictionary_forms_idx on public.dictionary using gin (forms);

-- All entries that one of the keys can belong to, as headword or as inflected form. One JSON value, because the API
-- returns at most 1,000 rows. "matched" says which of the keys an entry was found by.
create function public.dictionary_find(p_keys text[])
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
        'audio', d.audio, 'tr', d.tr, 'main', d.main, 'weight', d.weight,
        'matched', (select jsonb_agg(k) from unnest(p_keys) k where k = any (d.forms))
      )
    ),
    '[]'::jsonb
  )
  from public.dictionary d
  where d.forms && p_keys;
$$;
revoke execute on function public.dictionary_find(text[]) from public, anon, authenticated;
grant execute on function public.dictionary_find(text[]) to service_role;
