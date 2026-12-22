-- Loads the dictionary files of this folder into public.dictionary. Run the parts one after another in the SQL Editor.
-- The database downloads the files itself (extension pg_net), so nothing has to be uploaded by hand.

-- 1. Ask for the files. Replace 'main' by the commit or branch that has them; adjust the numbers of files.
create table if not exists public.dictionary_files (name text primary key, request_id bigint not null);
alter table public.dictionary_files enable row level security;
truncate public.dictionary_files;
insert into public.dictionary_files (name, request_id)
select f, net.http_get('https://raw.githubusercontent.com/KuroloffS/wordlearning_app/' || 'main' || '/supabase/dictionary/' || f || '.tsv', timeout_milliseconds := 60000)
from (select 'de.' || n from generate_series(1, 7) n union all select 'ru.' || n from generate_series(1, 5) n) t(f);

-- 2. Half a minute later: every file must have arrived (status 200, no error).
select f.name, r.status_code, r.error_msg, length(r.content) as characters
from public.dictionary_files f left join net._http_response r on r.id = f.request_id order by 1;

-- 3. Replace the old entries. Both parts belong together, so that the bot never sees an empty dictionary.
begin;
drop index if exists public.dictionary_forms_idx; -- building the index at the end is much faster
truncate public.dictionary;
insert into public.dictionary (id, lang, key, lemma, article, cls, ipa, audio, tr, main, weight, forms)
select v[1]::integer, v[2], v[3], v[4], v[5], v[6], v[7], v[8], v[9], v[10]::smallint, v[11]::real, string_to_array(v[12], '|')
from public.dictionary_files f
join net._http_response r on r.id = f.request_id and r.status_code = 200,
  string_to_table(r.content, E'\n') line,
  string_to_array(line, E'\t') v
where line <> '';
create index dictionary_forms_idx on public.dictionary using gin (forms);
commit;
analyze public.dictionary;

-- 4. Check, then clean up.
select lang, count(*) as entries, count(*) filter (where tr <> '') as translated from public.dictionary group by lang;
select public.dictionary_find(array['häuser']);
delete from net._http_response where id in (select request_id from public.dictionary_files);
drop table public.dictionary_files;
