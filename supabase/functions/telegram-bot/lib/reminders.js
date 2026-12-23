// GENERATED from bot/src/reminders.js by bot/scripts/build-edge.mjs — edit the source file, then run `npm run build:edge` in bot/.
// Background work, run once a minute (Supabase cron → Edge Function, or a timer in the Node runner):
//  - the daily reminder, at each user's chosen local time
//  - article, transcription and pronunciation for words saved while the dictionary couldn't be reached
import { InlineKeyboard, GrammyError } from 'grammy';
import { t, LANGS } from './i18n.js';
import { mapLimit } from './translate.js';
import { formatClock } from './time.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * One reminder pass. Each user gets at most one reminder a day, at their reminder time (remind_minute,
 * local), if words are due for review or – when they haven't studied yet today – new words are waiting.
 * Returns { sent, failed }.
 * idleMin   – someone who used the bot in the last N minutes is studying already: wait until they stop
 * windowMin – how long after the reminder time it may still be sent (e.g. after such a wait)
 * test      – only synthetic test users (negative ids); real users otherwise
 */
export async function sendReminders(
  api,
  db,
  { now = Date.now(), idleMin = 20, windowMin = 180, limit = 150, test = false, pauseMs = 40 } = {},
) {
  const rows = await db.claimReminders(now, idleMin, windowMin, limit, test);
  let sent = 0;
  let failed = 0;
  for (const r of rows) {
    const lang = LANGS.includes(r.lang) ? r.lang : 'ru';
    const due = Number(r.due_count);
    const fresh = Number(r.new_count);
    try {
      await api.sendMessage(r.user_id, t(lang, 'reminder', due, fresh, formatClock(Number(r.remind_minute))), {
        parse_mode: 'HTML',
        reply_markup: new InlineKeyboard().text(t(lang, due ? 'btn_start_review' : 'btn_start_learning'), 'review'),
      });
      sent++;
    } catch (e) {
      failed++;
      if (e instanceof GrammyError && (e.error_code === 403 || (e.error_code === 400 && /chat not found|user is deactivated/i.test(e.description)))) {
        // The user blocked the bot or deleted their account: stop reminding them.
        await db.updateUser(r.user_id, { remind: false });
      } else {
        // Temporary problem: release the claim so the next pass retries.
        await db.updateUser(r.user_id, { last_notified_at: r.prev_notified_at ?? null });
        if (e instanceof GrammyError && e.error_code === 429) await sleep(Math.min(10, e.parameters?.retry_after ?? 3) * 1000);
        else console.error('Reminder failed for', r.user_id, e.message);
      }
    }
    if (pauseMs) await sleep(pauseMs); // stay well below Telegram's ~30 messages/second limit
  }
  return { sent, failed };
}

/**
 * Looks up article, transcription and pronunciation for cards that don't have them yet (sample words, edits that
 * couldn't be looked up). German nouns get their article ("Haus" → "das Haus"). Words without a dictionary entry are
 * marked done with empty values.
 */
export async function enrichCards(db, library, { limit = 100 } = {}) {
  const cards = await db.cardsToEnrich(limit);
  if (!cards.length) return { done: 0 };
  await mapLimit(await library.enrich(cards), 5, ({ id, ...patch }) => db.saveEnrichment(id, patch));
  return { done: cards.length };
}

/** Node runner helper: runs both jobs on a timer. Returns a stop function. */
export function startBackgroundLoop(api, db, { everySec = 60, idleMin, library }) {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const r = await sendReminders(api, db, { now: Date.now(), idleMin });
      if (r.sent) console.log(`Sent ${r.sent} reminder(s)`);
      await enrichCards(db, library);
    } catch (e) {
      console.error('Background pass failed:', e.message);
    } finally {
      running = false;
    }
  };
  const timer = setInterval(tick, everySec * 1000);
  tick();
  return () => clearInterval(timer);
}
