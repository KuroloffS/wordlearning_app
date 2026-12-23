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

-- 3. Bring the table up to date in one step. Only entries that differ are written, so the table hardly grows (the free plan
--    allows 500 MB, and replacing everything would need twice the space for a moment) and the bot never sees a gap.
--    On the free plan this takes a few minutes. If the editor stops waiting for it, it goes on in the database: look at the
--    counts of part 4 a little later.
--    For the first load into an empty table, run this line before it and create the index again afterwards, that is much faster:
--      drop index if exists public.dictionary_forms_idx;
--      create index dictionary_forms_idx on public.dictionary using gin (forms);
begin;
set local statement_timeout = '20min';
set local work_mem = '32MB';
do $$ begin
  if exists (select 1 from public.dictionary_files f left join net._http_response r on r.id = f.request_id where r.status_code is distinct from 200) then
    raise exception 'Not all files have arrived';
  end if;
end $$;
create temporary table fresh on commit drop as
select v[1]::integer as id, v[2] as lang, v[3] as key, v[4] as lemma, v[5] as article, v[6] as cls, v[7] as ipa, v[8] as audio, v[9] as tr,
  v[10]::smallint as main, v[11]::real as weight, string_to_array(v[12], '|') as forms
from public.dictionary_files f
join net._http_response r on r.id = f.request_id,
  string_to_table(r.content, E'\n') line,
  string_to_array(line, E'\t') v
where line <> '';
create unique index on fresh (id);
analyze fresh;
-- Which entries differ? Checksums are compared, because joining the whole rows takes very long with little memory.
create temporary table changes on commit drop as
with wanted as materialized (
  select id, hashtextextended((lang, key, lemma, article, cls, ipa, audio, tr, main, weight, forms)::text, 0) as checksum from fresh
), present as materialized (
  select id, hashtextextended((lang, key, lemma, article, cls, ipa, audio, tr, main, weight, forms)::text, 0) as checksum from public.dictionary
)
select id, present.id is null as added, wanted.id is null as gone
from wanted full join present using (id)
where wanted.checksum is distinct from present.checksum;
analyze changes;
delete from public.dictionary d using changes c where c.id = d.id and c.gone;
update public.dictionary d
set lang = f.lang, key = f.key, lemma = f.lemma, article = f.article, cls = f.cls, ipa = f.ipa, audio = f.audio, tr = f.tr, main = f.main, weight = f.weight, forms = f.forms
from fresh f, changes c
where f.id = d.id and c.id = d.id and not c.added;
insert into public.dictionary (id, lang, key, lemma, article, cls, ipa, audio, tr, main, weight, forms)
select f.id, f.lang, f.key, f.lemma, f.article, f.cls, f.ipa, f.audio, f.tr, f.main, f.weight, f.forms
from fresh f join changes c on c.id = f.id where c.added;
commit;
analyze public.dictionary;

-- 4. Check, then clean up.
select lang, count(*) as entries, count(*) filter (where tr <> '') as translated from public.dictionary group by lang;
select public.dictionary_find(array['häuser']);
delete from net._http_response where id in (select request_id from public.dictionary_files);
drop table public.dictionary_files;
