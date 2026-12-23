-- Machine translation for what the dictionary doesn't have (phrases, rare compounds). The bot asks MyMemory through the
-- database, because the addresses that Edge Functions share have usually used up the free daily quota.
create extension if not exists http with schema extensions;

create function public.machine_translate(p_text text, p_from text, p_to text, p_email text default null)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  answer extensions.http_response;
begin
  if p_from not in ('de', 'ru') or p_to not in ('de', 'ru') or p_from = p_to or char_length(p_text) not between 1 and 300 then
    return jsonb_build_object('status', 400);
  end if;
  perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '5000');
  answer := extensions.http_get(
    'https://api.mymemory.translated.net/get?langpair=' || p_from || '%7C' || p_to || '&q=' || extensions.urlencode(p_text)
      || coalesce('&de=' || extensions.urlencode(p_email), '')
  );
  return jsonb_build_object('status', answer.status, 'body', answer.content);
exception when others then
  return jsonb_build_object('status', 0, 'error', sqlerrm);
end;
$$;
revoke execute on function public.machine_translate(text, text, text, text) from public, anon, authenticated;
grant execute on function public.machine_translate(text, text, text, text) to service_role;
