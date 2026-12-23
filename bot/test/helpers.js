// Test harness: the real bot with an in-memory database, a fake Telegram API, a fake machine translator and real
// dictionary entries (dictionary.tsv, made by scripts/dictionary/fixture.mjs).
import { readFileSync } from 'node:fs';
import { createBot } from '../src/bot.js';
import { createLibrary } from '../src/library.js';
import { createMemoryDb, parseEntries } from '../src/db/memory.js';

export const BOT_INFO = {
  id: 1,
  is_bot: true,
  first_name: 'WL',
  username: 'wl_bot',
  can_join_groups: false,
  can_read_all_group_messages: false,
  supports_inline_queries: false,
};

export const USERS = {
  ru: { id: 111, is_bot: false, first_name: 'Ольга', username: 'olga', language_code: 'ru' },
  de: { id: 222, is_bot: false, first_name: 'Hans', language_code: 'de' },
  uz: { id: 333, is_bot: false, first_name: 'Sardor', language_code: 'uz' }, // gets the Russian interface
};

/** Entries of the bot's dictionary. */
export const WORDS = parseEntries(readFileSync(new URL('./dictionary.tsv', import.meta.url), 'utf8'));

const COMMONS = 'https://upload.wikimedia.org/wikipedia/commons/transcoded';
export const AUDIO = {
  haus: `${COMMONS}/7/7e/De-Haus.ogg/De-Haus.ogg.mp3`,
  dom: `${COMMONS}/1/16/${encodeURIComponent('Ru-дом.ogg')}/${encodeURIComponent('Ru-дом.ogg')}.mp3`,
};

const TRANSLATIONS = {
  'das austauschprogramm|ru': 'программа обмена',
  'das einführungsseminar|ru': 'вводный семинар',
  'ich habe heute keine zeit|ru': 'У меня сегодня нет времени',
  'ich habe heute keine zeid|ru': 'У меня сегодня нет зейда',
  'qwzxv|ru': 'квзкв',
  'красивый дом|de': 'Schönes Haus',
};

/** Fake MyMemory: knows a few phrases; "boom" is a network error. */
export function fakeTranslator(calls = []) {
  return async (text, to) => {
    calls.push(`${text} → ${to}`);
    if (/boom/i.test(text)) throw new Error('network down');
    return TRANSLATIONS[`${text.toLowerCase()}|${to}`] ?? null;
  };
}

export function harness({ start = Date.UTC(2026, 0, 5, 9, 0), user = USERS.ru, failMethods = [], library } = {}) {
  const clock = { now: start };
  const db = createMemoryDb({ words: WORDS });
  const translatorCalls = [];
  const audioDownloads = [];
  const words = library ?? createLibrary({ db, translate: fakeTranslator(translatorCalls) });
  const bot = createBot('TEST:TOKEN', db, {
    library: words,
    clock: () => clock.now,
    botInfo: BOT_INFO,
    random: () => 0.9,
    fetchAudio: async (url) => {
      audioDownloads.push(url);
      return new Uint8Array([73, 68, 51]); // "ID3"
    },
    onError: (err) => {
      throw err.error;
    },
  });
  const calls = [];
  let msgId = 100;
  bot.api.config.use(async (_prev, method, payload) => {
    calls.push({ method, payload });
    if (failMethods.includes(method)) return { ok: false, error_code: 400, description: `Bad Request: ${method} failed` };
    let result = true;
    if (method.startsWith('send')) {
      result = { message_id: ++msgId, date: 0, chat: { id: payload.chat_id, type: 'private' }, text: payload.text };
      if (method === 'sendVoice') result.voice = { file_id: `VOICE-${msgId}`, file_unique_id: `u${msgId}`, duration: 1 };
    }
    return { ok: true, result };
  });
  let updateId = 0;
  let from = user;
  const chat = () => ({ id: from.id, type: 'private', first_name: from.first_name });
  const send = async (text, opts = {}) => {
    const entities = text.startsWith('/') ? [{ type: 'bot_command', offset: 0, length: text.split(' ')[0].length }] : undefined;
    await bot.handleUpdate({
      update_id: ++updateId,
      message: { message_id: ++msgId, date: 0, chat: opts.chat ?? chat(), from, text, entities },
    });
  };
  /** Presses a button; `payload` is the message it belongs to, if the bot looks at its other buttons. */
  const press = async (data, payload) => {
    const message = { message_id: 1, date: 0, chat: chat(), text: payload?.text ?? 'x', reply_markup: payload?.reply_markup };
    await bot.handleUpdate({ update_id: ++updateId, callback_query: { id: String(updateId), from, chat_instance: '1', data, message } });
  };
  const last = (method = 'sendMessage') => [...calls].reverse().find((c) => c.method === method)?.payload;
  const all = (method = 'sendMessage') => calls.filter((c) => c.method === method).map((c) => c.payload);
  const buttons = (payload) => (payload?.reply_markup?.inline_keyboard ?? []).flat().map((b) => b.callback_data);
  const labels = (payload) => (payload?.reply_markup?.inline_keyboard ?? []).flat().map((b) => b.text);
  /** Data of the button with this label (or a part of it). */
  const button = (payload, label) => (payload?.reply_markup?.inline_keyboard ?? []).flat().find((b) => b.text.includes(label))?.callback_data;
  const keyboard = (payload) => (payload?.reply_markup?.keyboard ?? []).flat().map((b) => (typeof b === 'string' ? b : b.text));
  const setUser = (u) => {
    from = u;
  };
  const cardByWord = (w) => db._state.cards.find((c) => c.word === w);
  const userState = (u = from) => db._state.users.get(u.id);
  return { bot, db, library: words, calls, send, press, last, all, buttons, labels, button, keyboard, clock, setUser, cardByWord, userState, translatorCalls, audioDownloads };
}
