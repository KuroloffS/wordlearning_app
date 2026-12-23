import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GrammyError } from 'grammy';
import { harness, USERS } from './helpers.js';
import { sendReminders, enrichCards } from '../src/reminders.js';
import { ensureWebhook, SETUP_VERSION } from '../src/setup.js';
import { createMemoryDb } from '../src/db/memory.js';
import { DAY, HOUR, MINUTE } from '../../js/srs.js';

async function learnOneWord(h, text = 'die Sonne - солнце') {
  await h.send('/start');
  await h.send(text);
  await h.send('/review');
  await h.press(h.buttons(h.last())[0]);
  await h.press(h.buttons(h.last('editMessageText'))[3]); // Easy → back the next day
}

// Local time in UTC+5 (the default for the Russian interface) → timestamp. The harness starts on Jan 5, 14:00.
const at = (day, hh, mm, ms = 0) => Date.UTC(2026, 0, day, hh - 5, mm, 0, ms);

test('daily reminder: once a day at the same time, never drifting', async () => {
  const h = harness();
  await learnOneWord(h);
  // "Easy" on Jan 5 at 14:00 → due at the start of Jan 6 (04:00 local), shown to the user as "1 day"
  assert.equal(h.cardByWord('die Sonne').due, at(6, 4, 0));
  assert.match(h.last('editMessageText').text, /Легко · снова через 1 д/);

  const opts = (now) => ({ now, pauseMs: 0 });
  assert.equal((await sendReminders(h.bot.api, h.db, opts(at(6, 8, 59)))).sent, 0); // default time: 09:00
  assert.equal((await sendReminders(h.bot.api, h.db, opts(at(6, 9, 0, 1200)))).sent, 1);
  assert.match(h.last().text, /Время учить слова!/);
  assert.match(h.last().text, /Повторить: <b>1 слово<\/b>/);
  assert.match(h.last().text, /Напоминаю каждый день в 09:00/);
  assert.deepEqual(h.buttons(h.last()), ['review']);
  assert.equal((await sendReminders(h.bot.api, h.db, opts(at(6, 9, 1)))).sent, 0); // once a day
  assert.equal((await sendReminders(h.bot.api, h.db, opts(at(6, 20, 0)))).sent, 0);

  // Still not reviewed: the next reminders come at 09:00 again – a pass that ran late one day
  // must not push the next day's reminder later (that was the "2 more minutes every day" bug).
  assert.equal((await sendReminders(h.bot.api, h.db, opts(at(7, 9, 0, 300)))).sent, 1);
  assert.equal((await sendReminders(h.bot.api, h.db, opts(at(8, 9, 0, 100)))).sent, 1);
  // A pass more than 3 hours after the reminder time (e.g. the job was down) skips the day.
  assert.equal((await sendReminders(h.bot.api, h.db, opts(at(9, 12, 1)))).sent, 0);
});

test('daily reminder: waits while you study, German text, new words only if you have not studied today', async () => {
  // German interface: UTC+1, reminder at 09:00 local = 08:00 UTC
  const g = harness({ user: USERS.de });
  await learnOneWord(g, 'дом - das Haus');
  g.clock.now = Date.UTC(2026, 0, 6, 7, 55);
  await g.send('/stats'); // using the bot at 08:55
  assert.equal((await sendReminders(g.bot.api, g.db, { now: Date.UTC(2026, 0, 6, 8, 0), pauseMs: 0 })).sent, 0);
  assert.equal((await sendReminders(g.bot.api, g.db, { now: Date.UTC(2026, 0, 6, 8, 16), pauseMs: 0 })).sent, 1);
  assert.match(g.last().text, /Zeit zum Lernen!/);
  assert.match(g.last().text, /Wiederholen: <b>1 Wort<\/b>/);
  assert.match(g.last().text, /Ich erinnere dich täglich um 09:00/);

  const h = harness();
  await h.send('/start');
  await h.send('/sample');
  await h.send('/remind 19:30');
  assert.equal(h.userState().remind_minute, 19 * 60 + 30);
  assert.match(h.last().text, /каждый день в <b>19:30<\/b>/);
  const opts = (now) => ({ now, pauseMs: 0 });
  assert.equal((await sendReminders(h.bot.api, h.db, opts(at(5, 19, 29)))).sent, 0);
  assert.equal((await sendReminders(h.bot.api, h.db, opts(at(5, 19, 30)))).sent, 1);
  assert.match(h.last().text, /Новых: <b>12 слов<\/b>/);
  assert.doesNotMatch(h.last().text, /Повторить/);

  // Studied in the morning (and nothing is due): no reminder that evening.
  h.clock.now = at(6, 8, 0);
  await h.send('/review');
  await h.press(h.buttons(h.last())[0]);
  await h.press(h.buttons(h.last('editMessageText'))[3]);
  assert.equal((await sendReminders(h.bot.api, h.db, opts(at(6, 19, 30)))).sent, 0);

  await h.send('/remind off');
  assert.equal(h.userState().remind, false);
  assert.equal((await sendReminders(h.bot.api, h.db, opts(at(7, 19, 30)))).sent, 0);
  await h.send('/remind');
  assert.match(h.last().text, /Напоминание: <b>выкл<\/b>/);
  await h.send('/remind on');
  assert.equal(h.userState().remind, true);
  assert.equal(h.userState().remind_minute, 19 * 60 + 30);
  await h.send('/remind 3:00');
  assert.match(h.last().text, /с 04:00 до 23:59/);
  assert.equal(h.userState().remind_minute, 19 * 60 + 30);
});

test('reminders: blocked users are switched off, temporary errors are retried, test users are separate', async () => {
  const h = harness();
  await learnOneWord(h);
  const now = at(6, 9, 0);
  assert.equal((await sendReminders(h.bot.api, h.db, { now, test: true, pauseMs: 0 })).sent, 0);
  const blocked = {
    sendMessage: async () => {
      throw new GrammyError('x', { ok: false, error_code: 403, description: 'Forbidden: bot was blocked by the user' }, 'sendMessage', {});
    },
  };
  assert.deepEqual(await sendReminders(blocked, h.db, { now, pauseMs: 0 }), { sent: 0, failed: 1 });
  assert.equal(h.userState().remind, false);

  const h2 = harness();
  await learnOneWord(h2);
  const now2 = at(6, 9, 0);
  await sendReminders({ sendMessage: async () => Promise.reject(new Error('socket hang up')) }, h2.db, { now: now2, pauseMs: 0 });
  assert.equal(h2.userState().last_notified_at, null);
  assert.equal((await sendReminders(h2.bot.api, h2.db, { now: now2 + MINUTE, pauseMs: 0 })).sent, 1);
});

test('background: cards from before are completed with article and sound', async () => {
  const h = harness();
  await h.send('/start');
  const old = (word, translation) => ({ word, translation, example: '' }); // not `enriched`, like the cards of older versions
  await h.db.addCards(USERS.ru.id, ['das Haus - дом', 'Haus - дом (2)', 'Katze - кошка', 'lernen - учить', 'qwzxv - бессмыслица'].map((p) => old(...p.split(' - '))), h.clock.now);
  assert.equal(h.cardByWord('Katze').enriched, false);
  assert.deepEqual(await enrichCards(h.db, h.library, { limit: 2 }), { done: 2 });
  assert.deepEqual(await enrichCards(h.db, h.library), { done: 3 });
  assert.deepEqual(await enrichCards(h.db, h.library), { done: 0 });
  assert.equal(h.cardByWord('die Katze').phonetic, '[ˈkat͡sə]');
  assert.equal(h.cardByWord('Haus').phonetic, '[haʊ̯s]'); // keeps its name, because "das Haus" already exists
  assert.equal(h.cardByWord('lernen').phonetic, '[ˈlɛʁnən]');
  assert.deepEqual([h.cardByWord('qwzxv').translation, h.cardByWord('qwzxv').enriched], ['бессмыслица', true]);

  // Without a connection to the dictionary nothing is marked as done.
  await h.db.addCards(USERS.ru.id, [old('Hund', 'собака')], h.clock.now);
  h.db.findEntries = async () => {
    throw new Error('connection lost');
  };
  await assert.rejects(enrichCards(h.db, h.library), /connection lost/);
  assert.equal(h.cardByWord('Hund').enriched, false);
});

test('webhook setup: once per token, hourly checks, profile refresh on new version, legacy texts removed', async () => {
  const db = createMemoryDb();
  const calls = [];
  let webhookUrl = '';
  const api = new Proxy(
    {},
    {
      get: (_t, method) => async (...args) => {
        calls.push([method, args]);
        if (method === 'getWebhookInfo') return { url: webhookUrl, pending_update_count: 0 };
        if (method === 'setWebhook') webhookUrl = args[0];
        return true;
      },
    },
  );
  const names = () => calls.map((c) => c[0]);
  const url = 'https://ref.supabase.co/functions/v1/telegram-bot';
  const now = Date.UTC(2026, 0, 5);

  let r = await ensureWebhook(api, db, { url, secretToken: 's1', tokenId: 'a', now });
  assert.equal(r.action, 'set');
  assert.equal(names().filter((n) => n === 'setMyCommands').length, 3);
  assert.equal(names().filter((n) => n === 'deleteMyCommands').length, 2);
  assert.deepEqual(calls.filter((c) => c[0] === 'deleteMyCommands').map((c) => c[1][0].language_code), ['uz', 'en']);
  assert.equal(calls.find((c) => c[0] === 'setMyCommands')[1][0][0].description, 'Повторить слова');
  assert.equal((await db.getAppState('webhook')).version, SETUP_VERSION);

  calls.length = 0;
  assert.equal((await ensureWebhook(api, db, { url, secretToken: 's1', tokenId: 'a', now: now + 10 * MINUTE })).action, 'none');
  assert.equal(calls.length, 0);

  assert.equal((await ensureWebhook(api, db, { url, secretToken: 's1', tokenId: 'a', now: now + 2 * HOUR })).action, 'checked');
  assert.deepEqual(names(), ['getWebhookInfo']);

  // An older bot version stored state: texts are refreshed, the webhook is not touched.
  calls.length = 0;
  await db.setAppState('webhook', { ...(await db.getAppState('webhook')), version: SETUP_VERSION - 1 });
  assert.equal((await ensureWebhook(api, db, { url, secretToken: 's1', tokenId: 'a', now: now + 3 * HOUR })).action, 'set');
  assert.ok(!names().includes('setWebhook'));
  assert.ok(names().includes('setMyCommands'));

  webhookUrl = ''; // someone removed the webhook (e.g. ran the bot locally with long polling)
  calls.length = 0;
  await db.setAppState('webhook', { ...(await db.getAppState('webhook')), checked_at: 0 });
  assert.equal((await ensureWebhook(api, db, { url, secretToken: 's1', tokenId: 'a', now: now + 5 * HOUR })).action, 'set');
  assert.deepEqual(names(), ['getWebhookInfo', 'setWebhook']);

  calls.length = 0;
  assert.equal((await ensureWebhook(api, db, { url, secretToken: 's2', tokenId: 'b', now: now + 5 * HOUR + MINUTE })).action, 'set');
  assert.ok(names().includes('setWebhook') && names().includes('setMyCommands'));
});
