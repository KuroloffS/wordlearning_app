-- Daily reminders at a fixed local time.
--
-- Before: a reminder was sent when words became due, then again 3 h (or, if ignored, 12 h) after the
-- previous one. Those gaps were measured from the last reminder with a strict "<" against a once-a-minute
-- job, so every ignored reminder slipped about a minute later – about 2 minutes a day.
-- Now: one reminder a day at the user's chosen time (users.remind_minute, minutes after local midnight).
--
-- Additive: claim_reminders() stays for the previous bot version until the new one is deployed.

alter table public.users add column if not exists remind_minute smallint not null default 540
  check (remind_minute between 0 and 1439);

-- Existing users keep getting reminded around the time they use the bot (their last activity), 07:00–21:00.
update public.users
   set remind_minute = 60 * least(21, greatest(7,
         extract(hour from (last_active_at at time zone 'UTC') + make_interval(mins => tz_offset_min))::integer))
 where last_active_at is not null;

-- Words with an interval of a day or more are now due at 04:00 local time on their due day (the bot does
-- this for new reviews). Move the existing ones the same way so they are part of that day's reminder.
update public.cards c
   set due = (date_trunc('day', (c.due at time zone 'UTC') + make_interval(mins => u.tz_offset_min - 240))
              - make_interval(mins => u.tz_offset_min - 240)) at time zone 'UTC'
  from public.users u
 where u.id = c.user_id and c.reps > 0 and c.stage >= 2;

-- Picks the users whose reminder time has come today and marks them as notified (at most once a day).
-- A reminder is sent if words are due for review, or if new words are waiting and the user hasn't studied
-- yet today. Users active in the last p_idle_min minutes are studying already: they are reminded once they
-- stop, as long as that is within p_window_min minutes of their reminder time.
create or replace function public.claim_daily_reminders(
  p_now timestamptz,
  p_idle_min integer,
  p_window_min integer,
  p_limit integer,
  p_test boolean default false
)
returns table (user_id bigint, due_count bigint, new_count bigint, lang text, prev_notified_at timestamptz, remind_minute integer)
language sql
set search_path = ''
as $$
  with base as (
    select u.id, u.ui_lang, u.new_per_day, u.remind_minute, u.last_notified_at,
           -- local midnight of today, as an instant
           (date_trunc('day', (p_now at time zone 'UTC') + make_interval(mins => u.tz_offset_min))
              - make_interval(mins => u.tz_offset_min)) at time zone 'UTC' as day_start
    from public.users u
    where u.remind
      and case when p_test then u.id < 0 else u.id > 0 end
      and (u.last_active_at is null or u.last_active_at < p_now - make_interval(mins => p_idle_min))
  ),
  marked as (
    select b.*, b.day_start + make_interval(mins => b.remind_minute) as mark
    from base b
  ),
  cand as (
    select m.id, m.ui_lang, m.remind_minute, m.mark,
           (select count(*) from public.cards c where c.user_id = m.id and c.reps > 0 and c.due <= p_now) as due_count,
           case when exists (select 1 from public.review_log r where r.user_id = m.id and r.reviewed_at >= m.day_start)
                then 0
                else least((select count(*) from public.cards c where c.user_id = m.id and c.reps = 0), greatest(m.new_per_day, 0))
           end as new_count
    from marked m
    where p_now >= m.mark
      and p_now < m.mark + make_interval(mins => p_window_min)
      and (m.last_notified_at is null or m.last_notified_at < m.mark)
  ),
  ready as (
    select * from cand where due_count > 0 or new_count > 0 order by mark limit p_limit
  ),
  locked as (
    select u.id, u.last_notified_at as prev
    from public.users u
    join ready on ready.id = u.id
    where u.last_notified_at is null or u.last_notified_at < ready.mark
    for update of u skip locked
  ),
  upd as (
    update public.users u
       set last_notified_at = p_now
      from locked
     where u.id = locked.id
    returning u.id, locked.prev
  )
  select upd.id, ready.due_count, ready.new_count, ready.ui_lang, upd.prev, ready.remind_minute::integer
  from upd
  join ready on ready.id = upd.id;
$$;

revoke all on function public.claim_daily_reminders(timestamptz, integer, integer, integer, boolean) from public, anon, authenticated;
grant execute on function public.claim_daily_reminders(timestamptz, integer, integer, integer, boolean) to service_role;
