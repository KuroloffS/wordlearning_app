# WordLearning Telegram bot

A Telegram bot for learning **German ↔ Russian** words with spaced repetition.

- Send it a German or Russian word in any form, and it finds the translation, the article (der/die/das), the transcription and a native pronunciation in its own dictionary.
- It **sends you a message when words are due for review**.

It runs entirely on Supabase:
- an Edge Function receives Telegram messages through a webhook;
- a scheduled database job calls it every minute to send reminders;
- the data and the dictionary live in Postgres.

There is no server to rent or maintain.

## ✅ Status

| Part | State |
|---|---|
| Database (project **WordLearning Bot**, org Kuroloff, region Frankfurt) | ✅ all migrations applied |
| Dictionary (table `dictionary`, about 200 MB) | ✅ 222,000 translated entries, German and Russian |
| Edge Function `telegram-bot` | ✅ deployed (version `2026-12-23.2`) and tested end to end |
| Every-minute background job (`wordlearning-bot-tick`) | ✅ running |
| `BOT_TOKEN` | ✅ connected; webhook, command menu and description set in Russian and German |

## What the bot does

**Only German ↔ Russian**
- **Interface:** Russian by default. Users whose Telegram is set to German get German. You can switch in ⚙️ → 🌐.
- **What you learn:** German by default. German speakers learn Russian by default. You can switch in ⚙️ → 🎓.
- The language you learn is always the "word" side of a card.

**Adding words**
- **Send just a word**, in German or Russian, in any form:

  | You send | Card |
  |---|---|
  | `Haus` | **das Haus** [haʊ̯s] — дом 🔊 |
  | `кошка` | **die Katze** [ˈkat͡sə] — кошка 🔊 |
  | `велосипед` | **das Fahrrad** [ˈfaːɐ̯ˌʁaːt] — велосипед 🔊 |
  | `ging` | **gehen** [ˈɡeːən] — идти, ходить 🔊 |
  | `Schmetterlinge` | **der Schmetterling** [ˈʃmɛtɐlɪŋ] — бабочка, мотылёк 🔊 |
  | `freut sich` | **sich freuen** — радоваться |
  | `Pause machen` | **Pause machen** — делать перерыв |

  - The bot adds a missing article and fixes a wrong one: `katze` and `der Katze` both become *die Katze*.
  - Plurals and other inflected forms are saved in their dictionary form, and the reply says so.
  - **🔀 Other meanings.** Many words have several meanings. The most common one goes on the card (`Bank` → банк; скамейка), and the button offers the others.
- **Send a list**, one word per line or separated by commas: `Hund, Katze, Maus`.
- **A misspelt word is not saved.** The bot suggests similar words as buttons: `Vorgesmack` → *der Vorgeschmack — предвкушение*. If the word is right after all, one button asks for a machine translation.
- **Compounds, phrases and sentences** that the dictionary doesn't have are translated by machine. They are marked 🤖, so that you check them: `Einführungsseminar`, `Ich habe heute keine Zeit`.
- **Or add your own translation**, one pair per line: `lernen - учить - Ich lerne Deutsch.`
  - You can send up to 500 lines at once, for example two columns copied from Excel.
  - A pair written the other way round, such as `кошка - die Katze`, is turned around automatically.
  - Your translation stays as it is. The bot adds the article, the transcription and the recording, and tells you about a probable typing mistake.
- Words you already have are skipped. A single one is shown with its progress.
- Automatic translation can be switched off in ⚙️ → 🔤.

**Learning**
- **🔊 Pronunciation.** The button sends a native recording from Wikimedia Commons as a voice message. You hear the German word if you learn German and the Russian word if you learn Russian. Each recording is uploaded to Telegram once, then reused.
- **Reviewing.** There are three modes:
  - **flashcards:** show the answer, then grade Again / Hard / Good / Easy, with the next interval shown on each button;
  - **multiple choice;**
  - **typing:** small typos are accepted, and a German noun with a missing or wrong article counts as "almost" (Hard).
- **Intervals.** 10 min → 1 day → 3 days → 7 days → 14 days → 1 month → 2 months → 4 months → 8 months.
  - **Again** restarts the word.
  - **Hard** repeats the current interval.
  - **Good** moves one step up.
  - **Easy** skips a step.
- **🔔 Daily reminder** at a time you choose, 09:00 by default: `/remind 19:30`, or ➖1h / ➕1h in ⚙️ Settings.
  - It comes once a day at that time, never later from one day to the next.
  - It is sent when words are due for review, or when new words are waiting and you haven't studied yet that day.
  - If you're using the bot right then, it waits until you have stopped for 20 minutes (at most 3 hours).
  - `/remind off` turns it off and `/remind on` turns it back on.
  - Words with an interval of a day or more become due at 04:00 on their day, so all of a day's words are in that day's reminder.
  - Times are in your time zone: UTC+5 by default for the Russian interface, UTC+1 for the German one. Change it in ⚙️ or with `/timezone +3`.
- **Daily limit for new words:** 20 by default, changeable in Settings.
- **📊 Stats.** Words by status, due now, today's reviews and accuracy, streak, and a 7-day forecast.

**Managing words**
- `/list` shows your words page by page.
- `/find word` lets you ✏️ edit, 🔄 reset or 🗑 delete a word.
- `/export` sends a CSV that opens correctly in Excel.
- **⚙️ Settings:** what you learn, automatic translation, mode, direction (word→translation, translation→word or mixed), new words per day, reminder on/off and its time, time zone, interface language, and "delete all my words".

Commands: `/review /add /list /find /stats /settings /remind /timezone /export /sample /help /cancel`

## Where the words come from

The bot has its **own dictionary** in the database: 125,000 German and 96,000 Russian entries with a translation, and 1.4 million forms (*Häuser*, *ging*, *кошкой*). It is built from these free sources:

| Source | Used for |
|---|---|
| [Wiktionary](https://www.wiktionary.org) (German, Russian, English) | Words, articles, forms, transcriptions, translations |
| [OpenRussian](https://en.openrussian.org) | Russian words with German translations and forms |
| [wordfreq](https://github.com/rspeer/wordfreq), [OpenCorpora](http://opencorpora.org), two [German treebanks](https://universaldependencies.org) | How common a word is, and which word a form belongs to |
| [Wikimedia Commons](https://commons.wikimedia.org) | Native pronunciation recordings. Commons serves MP3 versions that Telegram plays as voice messages. |
| [MyMemory](https://mymemory.translated.net) | Machine translation for what the dictionary doesn't have, such as sentences and rare compounds. These cards are marked 🤖. |

- About 10,700 entries are checked by hand, among them the most common words, common phrases and proverbs, and everyday topics such as offices, doctors, work, housing and travelling.
- **How complete it is.** Of the 10,000 most common German words and forms it finds 9,591 with a translation, of the 10,000 most common Russian ones 9,907. Most of the rest are names, English words and fragments.
- **How correct it is.** In the last random sample of 240 common words, 235 had an entry; none of these answers was wrong and about 5 were imprecise. Of 220 random phrases, about 3 were wrong and 10 imprecise. Rare words have more errors. No dictionary can know which meaning you need, so check the card, and use 🔀 or ✏️ if it isn't the right one.
- **To correct a word for everybody** or to refresh the dictionary, see [`scripts/dictionary`](scripts/dictionary/README.md).

No API keys are needed. MyMemory allows 5,000 characters a day per address. The database asks it, because the addresses of Edge Functions are shared and their quota is usually used up. For about 50,000 characters a day, add your email as the `MYMEMORY_EMAIL` secret (see Settings below).

**Licence.** The dictionary data is derived from Wiktionary and OpenRussian and is licensed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), see [`supabase/dictionary`](../supabase/dictionary/README.md). The `/help` text credits the sources.

## How it works

```
Telegram ──webhook──▶ Edge Function telegram-bot ──▶ Postgres (users, cards, review_log, dictionary)
                        ▲          │                     │
pg_cron (every minute) ─┘          │                     └──▶ MyMemory (machine translation, marked 🤖)
  ?action=tick                     └──▶ Wikimedia Commons (pronunciation recordings)
```

A word is looked up like this:
1. The text is brought into the form that the dictionary uses: small letters, *ё* as *е*, without article, stress marks and other extras.
2. `dictionary_find` returns all entries that it is the headword or a form of. The most probable one goes on the card. That depends on the article and the capital letter that were typed, and on how common the words are.
3. If there is none, the text is tried without spaces, hyphens and apostrophes: *wie gehts* finds *wie geht's*, *U Bahn* finds *die U-Bahn* and *кто то* finds *кто-то*.
4. If that doesn't help either, `dictionary_similar` and a search for typical typing mistakes find similar words to suggest.
5. Only phrases, compounds of known words and entries without a translation go to MyMemory, at most 10 per message.

Every minute the tick does three things:
- It adds articles and pronunciations to cards that don't have them yet: the sample words, and words saved while the dictionary couldn't be reached.
- It keeps the webhook connected. Once an hour it checks the connection and repairs it if needed. After an update that changes the command menu or descriptions (a new `SETUP_VERSION`), it sends them to Telegram again.
- It sends the daily reminders whose time has come (`claim_daily_reminders`). The query claims users atomically and at most once per day, so a user is never reminded twice.

**Security**
- Telegram requests are accepted only with a secret token derived from `BOT_TOKEN`.
- Background calls need a random secret stored in `public.app_state`.
- Row Level Security is on for every table, and the public API keys have no access at all. Only the function, with the project's secret key, reads and writes data.

### Checking that everything works

Run these in the Supabase **SQL Editor**:

```sql
-- Result of the last background run (webhook state, reminders sent, errors)
select value from app_state where key = 'tick_status';

-- Webhook bookkeeping (last Telegram delivery error, if any)
select value from app_state where key = 'webhook';

-- Scheduled job runs
select status, start_time from cron.job_run_details order by start_time desc limit 5;
```

The health check `GET https://givkncacizyipeipzzjl.supabase.co/functions/v1/telegram-bot` returns the deployed version.

The Edge Function logs are in the dashboard under **Edge Functions → telegram-bot → Logs**.

## Settings (Edge Function secrets)

| Secret | Default | Meaning |
|---|---|---|
| `BOT_TOKEN` | — | **Required.** Token from @BotFather |
| `MYMEMORY_EMAIL` | — | Your email for MyMemory. Raises the quota for machine translation from 5,000 to about 50,000 characters a day |
| `REMINDER_IDLE_MINUTES` | 20 | At the reminder time, wait until the user hasn't used the bot for N minutes |

Each user's reminder time is a setting in the bot (`/remind`), stored in `users.remind_minute`.

To switch to a different bot, put its token in the `BOT_TOKEN` secret:
- Open the [Supabase dashboard](https://supabase.com/dashboard), go to **WordLearning Bot** → **Edge Functions** → **Secrets**, and update `BOT_TOKEN`.
- The function notices the new token and connects the webhook, command menu and descriptions within a minute.

## Changing the code

The bot logic lives in `bot/src`. The Edge Function in `supabase/functions/telegram-bot` uses a generated copy of it in `lib/`.

1. Edit the files in `bot/src` (or `js/srs.js` for the scheduler).
2. Run the tests:
```bash
cd bot && npm install && npm test
```
3. Regenerate the function's copy. A test fails if you forget this step.
```bash
npm run build:edge
```
4. Deploy with the [Supabase CLI](https://supabase.com/docs/guides/cli), from the repository root:
```bash
supabase link --project-ref givkncacizyipeipzzjl
```
```bash
supabase functions deploy telegram-bot --no-verify-jwt
```
   Bump `VERSION` in `supabase/functions/telegram-bot/index.ts` so the health check shows the new version.

If you change the commands or the bot description, also bump `SETUP_VERSION` in `bot/src/setup.js`. The next tick then sends them to Telegram again.

Database changes go into a new file in `supabase/migrations/`. Apply it with `supabase db push`.

### Self-test without Telegram

The function has a protected `?action=simulate` endpoint. It sends updates from **test users** (negative ids) through the real bot code, database and dictionary, with a fake Telegram API. It returns every message the bot would have sent.

Run these from the SQL Editor:

```sql
select net.http_post(
  url := 'https://givkncacizyipeipzzjl.supabase.co/functions/v1/telegram-bot?action=simulate',
  body := '{"updates":[{"update_id":1,"message":{"message_id":1,"date":0,"chat":{"id":-1,"type":"private"},"from":{"id":-1,"is_bot":false,"first_name":"Test","language_code":"ru"},"text":"Haus"}}]}'::jsonb,
  headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',(select value->>'secret' from app_state where key='cron')));
-- a few seconds later:
select content from net._http_response order by id desc limit 1;
-- clean up the test user:
delete from users where id < 0;
```

`errors` in the answer lists what went wrong inside the bot. Adding `"reminders": true` to the body also runs a reminder pass for test users. Their reminder time must have come, so set it first, for example `update users set remind_minute = 600 where id < 0`. Adding `"enrich": true` runs the background lookup.

### Running locally (development only)

```bash
cd bot && cp .env.example .env
```
Fill in `.env`. Set `DB=memory` to try the bot without a database: it then reads the dictionary from `supabase/dictionary` (about 800 MB of memory) and forgets all cards when it stops. Then start it:
```bash
npm start
```

This uses long polling, which removes the Supabase webhook. **Don't run it with the production token**, or use a second test bot from @BotFather. The deployed function re-connects its webhook within an hour.

## Setting it up in a different Supabase project

1. Run the files in `supabase/migrations/` in order. Use the SQL Editor or `supabase db push`.
2. Load the dictionary: run the parts of [`supabase/dictionary/load.sql`](../supabase/dictionary/load.sql) in the SQL Editor. It takes about 200 MB of the 500 MB that the free plan allows.
3. Deploy the function with `supabase functions deploy telegram-bot --no-verify-jwt`.
4. Tell the scheduled job where the function is:
   ```sql
   insert into app_state (key, value)
   values ('tick', jsonb_build_object('url', 'https://<project-ref>.supabase.co/functions/v1/telegram-bot?action=tick'))
   on conflict (key) do update set value = excluded.value;
   ```
5. Add the `BOT_TOKEN` secret.

### Database notes

The columns used by the German ↔ Russian version are:
- `users.ui_lang`: the interface language, `ru` or `de`;
- `users.learn`: the language being learned, `de` or `ru`;
- `users.auto_translate`;
- `users.remind_minute`: the daily reminder time, in minutes after local midnight (540 = 09:00);
- `cards.audio_file_id`: Telegram's id of the uploaded recording.

The columns of `dictionary`:
- `lang` (`de` or `ru`), `lemma`, `article`, `cls` (`n` noun, `v` verb, `o` other, empty for Russian), `ipa`, `audio`;
- `tr`: the translations, `,` between synonyms and `;` between meanings; `main`: how many of the meanings go on the card;
- `key` and `forms`: how the word and its forms are found; `weight`: which entry comes first if several fit.

Left over from earlier versions, and no longer used by anything, so they can be dropped:
- the columns `users.lang`, `users.translate_to`, `users.quiet_start` and `users.quiet_end`;
- the functions `touch_user`, `claim_reminders` and `reminder_gap_passed`.

## Code layout

```
bot/src/bot.js            commands, buttons, review flow, settings
bot/src/library.js        turns a message into cards: dictionary entries, suggestions, machine translation
bot/src/words.js          rules for words: search keys, ranking, typing mistakes, compounds, lines of a message
bot/src/translate.js      German/Russian helpers and MyMemory
bot/src/audio.js          downloads pronunciation recordings
bot/src/i18n.js           all texts in Russian and German
bot/src/samples.js        German ↔ Russian starter words
bot/src/reminders.js      daily reminders and the completion of cards in the background
bot/src/setup.js          webhook, command menu and bot description setup
bot/src/time.js           time zones, reminder times, learning days, streak
bot/src/db/supabase.js    Supabase data access
bot/src/db/memory.js      the same interface in memory (tests, DB=memory)
bot/src/index.js          local long-polling runner
bot/scripts/build-edge.mjs   copies the code above into the Edge Function
bot/scripts/dictionary/   builds the dictionary from its sources, with the hand-checked lists
js/srs.js                 spaced-repetition scheduler (shared with the web app)
supabase/functions/telegram-bot/index.ts   Edge Function: webhook, tick, simulate
supabase/migrations/      database schema, functions and the scheduled job
supabase/dictionary/      the dictionary as text files, and the script that loads them
```

## Tests

```bash
cd bot && npm test
```

There are 103 tests. They drive the whole bot with simulated Telegram updates and about 200 real dictionary entries, covering:
- both interface languages, both learning directions, automatic cards and the article rules;
- inflected forms, spellings, abbreviations, reflexive verbs, phrases, lists on one line and other meanings;
- misspelt words and their suggestions, compounds, machine translation and what happens when the database can't be reached;
- the program that builds the dictionary, and that every hand-checked line can be read;
- pronunciation upload and reuse;
- every review mode, including article leniency when typing, and editing;
- settings and the daily reminder (same time every day even when a pass runs late, once a day, waiting while you study, new words only if you haven't studied, `/remind`, blocked users);
- webhook and profile setup, and a check that the Edge Function copy is up to date.
