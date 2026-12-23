// GENERATED from bot/src/bot.js by bot/scripts/build-edge.mjs — edit the source file, then run `npm run build:edge` in bot/.
import { Bot, InlineKeyboard, Keyboard, InputFile, GrammyError } from 'grammy';
import {
  BETWEEN_VARIANTS,
  GRADES,
  DAY,
  DEFAULT_INTERVALS,
  schedule,
  previewIntervals,
  isNew,
  cardStatus,
  gradeTypedAnswer,
  normalizeAnswer,
  HOUR,
} from './srs.js';
import {
  startOfLocalDay,
  localTime,
  formatOffset,
  parseOffset,
  streakFromDays,
  dueOnDay,
  formatClock,
  parseClock,
  REMIND_MIN,
  REMIND_MAX,
  DEFAULT_REMIND_MINUTE,
} from './time.js';
import {
  t,
  tRaw,
  esc,
  LANGS,
  LEARN,
  LANG_NAMES,
  LANG_FLAGS,
  MENU,
  menuLabels,
  isMenuLabel,
  pickLang,
  pickLearn,
  fmtInterval,
  weekday,
} from './i18n.js';
import { samplesFor } from './samples.js';
import { langOf, stripArticle } from './translate.js';
import { cardTranslation, headword, readLine, readLines } from './words.js';
import { orient } from './library.js';

const INTERVALS = DEFAULT_INTERVALS;
const MAX_STAGE = INTERVALS.length;
const PAGE_SIZE = 20;
export const MAX_IMPORT = 500;
const GRADE_ICONS = ['❌', '😐', '✅', '🚀'];
const MODES = ['flip', 'choice', 'type'];
const DIRS = ['forward', 'reverse', 'mixed'];
const ID = '([0-9a-f-]{36})';

export function mainKeyboard(lang) {
  const m = MENU[lang] ?? MENU.ru;
  return new Keyboard().text(m.review).text(m.add).row().text(m.stats).text(m.list).text(m.settings).resized().persistent();
}

function shuffle(arr, random) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

const truncate = (s, n) => (String(s).length > n ? String(s).slice(0, n - 1) + '…' : String(s));
const lineOf = (c) => `${c.word} - ${c.translation}${c.example ? ` - ${c.example}` : ''}`;

/** Numbers of dictionary entries in button data, which may have at most 64 bytes. */
const toCode = (id) => id.toString(36);
const fromCode = (code) => parseInt(code, 36);
const CODE = '-?[0-9a-z]+';
const fitsButton = (data) => new TextEncoder().encode(data).length <= 64;

/** How the database compares words: a user has every word only once. */
const wordKey = (word) => word.trim().slice(0, 200).toLowerCase();

/** Typed answers: a German noun without (or with the wrong) article and a verb without its "sich" count as "almost". */
export function gradeAnswer(input, expected) {
  const g = gradeTypedAnswer(input, expected);
  if (g !== GRADES.AGAIN) return g;
  const bare = (s) => normalizeAnswer(stripArticle(s).replace(/^sich\s+/i, ''));
  const variants = String(expected).split(BETWEEN_VARIANTS).map(bare).filter(Boolean);
  return variants.includes(bare(input)) ? GRADES.HARD : g;
}

/**
 * Builds the bot. `db` is db/supabase.js or db/memory.js, `library` the dictionary (library.js).
 * @param {string} token
 * @param {any} db
 * @param {{
 *   library: any,
 *   clock?: () => number,
 *   botInfo?: any,
 *   random?: () => number,
 *   fetchAudio?: ((url: string) => Promise<Uint8Array>) | null,
 *   onError?: (err: any) => void,
 * }} options
 */
export function createBot(token, db, { library, clock = Date.now, botInfo, random = Math.random, fetchAudio = null, onError }) {
  const bot = new Bot(token, botInfo ? { botInfo } : undefined);

  const T = (ctx, key, ...a) => t(ctx.lang, key, ...a);
  const HTML = { parse_mode: 'HTML', link_preview_options: { is_disabled: true } };
  const reply = (ctx, text, extra = {}) => ctx.reply(text, { ...HTML, ...extra });
  const learnOf = (ctx) => (ctx.user.learn === 'ru' ? 'ru' : 'de');
  /** Daily reminder time, minutes after local midnight. */
  const remindMinute = (u) => (Number.isInteger(u.remind_minute) ? u.remind_minute : DEFAULT_REMIND_MINUTE);

  /** Edits the message with the pressed button; if Telegram refuses (e.g. too old), sends a new one. */
  async function safeEdit(ctx, text, extra = {}) {
    try {
      await ctx.editMessageText(text, { ...HTML, ...extra });
    } catch (e) {
      if (e instanceof GrammyError && /not modified/i.test(e.description)) return;
      if (e instanceof GrammyError) return reply(ctx, text, extra);
      throw e;
    }
  }

  // ---------- load the user on every update ----------
  bot.use(async (ctx, next) => {
    if (!ctx.from || ctx.from.is_bot) return;
    if (ctx.chat && ctx.chat.type !== 'private') {
      if (ctx.message?.text?.startsWith('/start')) await ctx.reply(t(pickLang(ctx.from.language_code), 'private_only'));
      return;
    }
    const lang = pickLang(ctx.from.language_code);
    ctx.user = await db.touchUser(ctx.from, clock(), { lang, learn: pickLearn(lang), tz_offset_min: lang === 'de' ? 60 : 300 });
    ctx.lang = LANGS.includes(ctx.user.lang) ? ctx.user.lang : 'ru';
    // Leaving a question (typed answer / edit) by pressing a menu button or sending a command cancels it.
    const text = ctx.message?.text;
    if (ctx.user.pending && text && (text.startsWith('/') || isMenuLabel(text))) await setPending(ctx, null);
    await next();
  });

  async function setPending(ctx, pending) {
    ctx.user.pending = pending;
    await db.updateUser(ctx.user.id, { pending });
  }

  // ---------- card rendering ----------
  const wordLine = (c) => `<b>${esc(c.word)}</b>${c.phonetic ? ` <i>${esc(c.phonetic)}</i>` : ''}`;
  const front = (c, rev) => (rev ? `<b>${esc(c.translation)}</b>` : wordLine(c));
  function cardText(c, rev) {
    let s = `${front(c, rev)}\n${rev ? wordLine(c) : esc(c.translation)}`;
    if (c.example) s += `\n\n<i>${esc(c.example)}</i>`;
    return s;
  }
  const audioKb = (c) => (c.audio_url ? new InlineKeyboard().text('🔊', `p:${c.id}`) : undefined);

  // ---------- start / help ----------
  bot.command('start', async (ctx) => {
    await reply(ctx, `${T(ctx, 'greet', ctx.from.first_name || '🙂')}\n\n${T(ctx, 'help')}`, { reply_markup: mainKeyboard(ctx.lang) });
    const { total } = await db.listCards(ctx.user.id, { limit: 1 });
    if (total === 0) {
      await reply(ctx, T(ctx, 'first_words'), { reply_markup: new InlineKeyboard().text(T(ctx, 'btn_samples'), 'sample') });
    }
  });

  bot.command('help', (ctx) => reply(ctx, T(ctx, 'help'), { reply_markup: mainKeyboard(ctx.lang) }));
  bot.command('cancel', (ctx) => reply(ctx, T(ctx, 'cancelled'), { reply_markup: mainKeyboard(ctx.lang) }));

  const addHelp = (ctx) => reply(ctx, T(ctx, 'add_help', MAX_IMPORT));
  bot.command('add', addHelp);
  bot.hears(menuLabels('add'), addHelp);

  // ---------- sample words ----------
  async function addSamples(ctx) {
    const added = await db.addCards(ctx.user.id, samplesFor(learnOf(ctx)), clock());
    return reply(ctx, T(ctx, 'samples_added', added.length), {
      reply_markup: new InlineKeyboard().text(T(ctx, 'btn_start_learning'), 'review'),
    });
  }
  bot.command('sample', addSamples);
  bot.callbackQuery('sample', async (ctx) => {
    await ctx.answerCallbackQuery();
    await addSamples(ctx);
  });

  // ---------- review ----------
  const startReview = (ctx) => sendNextCard(ctx);
  bot.command('review', startReview);
  bot.hears(menuLabels('review'), startReview);
  bot.callbackQuery('review', async (ctx) => {
    await ctx.answerCallbackQuery();
    await sendNextCard(ctx);
  });

  function pickReverse(user) {
    if (user.direction === 'reverse') return true;
    if (user.direction === 'mixed') return random() < 0.5;
    return false;
  }

  async function sendNextCard(ctx) {
    const user = ctx.user;
    const now = clock();
    const learnedToday = await db.countNewLearnedSince(user.id, startOfLocalDay(now, user.tz_offset_min));
    const newLeft = Math.max(0, user.new_per_day - learnedToday);
    const card = await db.getNextCard(user.id, now, newLeft > 0);

    if (!card) {
      if (user.pending) await setPending(ctx, null);
      return reply(ctx, await doneText(ctx, now, newLeft), { reply_markup: mainKeyboard(ctx.lang) });
    }

    const rev = pickReverse(user);
    const dueCount = await db.countDue(user.id, now);
    const left = dueCount + (isNew(card) ? Math.min(newLeft, await db.countNew(user.id)) : 0);
    const prompt = `${T(ctx, isNew(card) ? 'head_new' : 'head_review')} · ${T(ctx, 'left', left)}\n\n${front(card, rev)}`;
    const kb = new InlineKeyboard();
    const sound = () => {
      // In "translation → word" direction the sound would give the answer away.
      if (card.audio_url && !rev) kb.text('🔊', `p:${card.id}`);
    };

    let mode = MODES.includes(user.mode) ? user.mode : 'flip';
    let options;
    if (mode === 'choice') {
      const field = rev ? 'word' : 'translation';
      const correct = card[field];
      const others = [...new Set(await db.recentAnswers(user.id, card.id, field))].filter((a) => a !== correct);
      if (others.length < 2) mode = 'flip';
      else options = shuffle([correct, ...shuffle(others, random).slice(0, 3)], random);
    }
    // A question left over from typing mode (or an unfinished edit) must not swallow the next message.
    if (mode !== 'type' && user.pending) await setPending(ctx, null);

    if (mode === 'choice') {
      const correctIdx = options.indexOf(rev ? card.word : card.translation);
      options.forEach((o, i) => kb.text(truncate(o, 60), `c:${card.id}:${card.reps}:${+rev}:${i}:${correctIdx}`).row());
      kb.text(T(ctx, 'btn_dont_know'), `k:${card.id}:${card.reps}:${+rev}`);
      sound();
      return reply(ctx, `${prompt}\n\n${T(ctx, rev ? 'choose_word' : 'choose_translation')}`, { reply_markup: kb });
    }

    if (mode === 'type') {
      await setPending(ctx, { type: 'answer', card_id: card.id, reps: card.reps, rev });
      kb.text(T(ctx, 'btn_dont_know'), `k:${card.id}:${card.reps}:${+rev}`);
      sound();
      return reply(ctx, `${prompt}\n\n${T(ctx, rev ? 'type_word' : 'type_translation')}`, { reply_markup: kb });
    }

    kb.text(T(ctx, 'btn_show'), `s:${card.id}:${card.reps}:${+rev}`);
    sound();
    return reply(ctx, prompt, { reply_markup: kb });
  }

  async function doneText(ctx, now, newLeft) {
    const user = ctx.user;
    const [nextDue, newCount] = await Promise.all([db.nextDueAt(user.id, now), db.countNew(user.id)]);
    if (!nextDue && newCount === 0) return T(ctx, 'no_words_yet');
    const lines = [T(ctx, 'all_done')];
    if (newCount > 0 && newLeft === 0) lines.push(T(ctx, 'limit_reached', user.new_per_day, newCount, MENU[ctx.lang].settings));
    if (nextDue) lines.push(T(ctx, 'next_review_in', fmtInterval(ctx.lang, nextDue - now)));
    return lines.join('\n\n');
  }

  /** Loads the card from callback data and checks that the button is not stale. */
  async function cardFromCallback(ctx, id, reps) {
    const card = await db.getCard(ctx.user.id, id);
    if (!card) {
      await ctx.answerCallbackQuery({ text: T(ctx, 'word_deleted') });
      return null;
    }
    if (card.reps !== Number(reps)) {
      await ctx.answerCallbackQuery({ text: T(ctx, 'already_answered') });
      return null;
    }
    return card;
  }

  /**
   * Saves a review; returns the updated card plus the `interval` to show ("again in 1 day"), or null if it was
   * already answered. Intervals of a day or more end at the start of the due day (04:00 local time), so the
   * word is part of that day's reminder instead of coming back a few minutes later every day.
   */
  async function applyGrade(ctx, card, grade) {
    const now = clock();
    const next = schedule(card, grade, now, INTERVALS);
    const interval = next.due - now;
    const due = interval >= DAY ? dueOnDay(now, ctx.user.tz_offset_min, Math.round(interval / DAY)) : next.due;
    const updated = { ...next, due, last_reviewed: now };
    const saved = await db.saveReview(updated, card.reps, grade, isNew(card), now);
    return saved ? { ...updated, interval } : null;
  }

  const resultLine = (ctx, g, interval) => `${GRADE_ICONS[g]} ${T(ctx, `grade_${g}`)} · ${T(ctx, 'next_in', fmtInterval(ctx.lang, interval))}`;

  // Show answer (flashcards)
  bot.callbackQuery(new RegExp(`^s:${ID}:(\\d+):([01])$`), async (ctx) => {
    const [, id, reps, rev] = ctx.match;
    const card = await cardFromCallback(ctx, id, reps);
    if (!card) return;
    await ctx.answerCallbackQuery();
    const previews = previewIntervals(card, INTERVALS);
    const kb = new InlineKeyboard();
    [GRADES.AGAIN, GRADES.HARD, GRADES.GOOD, GRADES.EASY].forEach((g, i) => {
      kb.text(`${GRADE_ICONS[g]} ${T(ctx, `grade_${g}`)} · ${fmtInterval(ctx.lang, previews[g])}`, `g:${card.id}:${card.reps}:${rev}:${g}`);
      if (i % 2 === 1) kb.row();
    });
    if (card.audio_url) kb.text('🔊', `p:${card.id}`);
    await safeEdit(ctx, `${isNew(card) ? '🆕' : '🔁'} ${cardText(card, rev === '1')}\n\n${T(ctx, 'how_well')}`, { reply_markup: kb });
  });

  // Grade (flashcards)
  bot.callbackQuery(new RegExp(`^g:${ID}:(\\d+):([01]):([0-3])$`), async (ctx) => {
    const [, id, reps, rev, g] = ctx.match;
    const card = await cardFromCallback(ctx, id, reps);
    if (!card) return;
    await ctx.answerCallbackQuery();
    const result = await applyGrade(ctx, card, Number(g));
    if (!result) return;
    await safeEdit(ctx, `${cardText(card, rev === '1')}\n\n${resultLine(ctx, Number(g), result.interval)}`, { reply_markup: audioKb(card) });
    await sendNextCard(ctx);
  });

  // Multiple choice answer
  bot.callbackQuery(new RegExp(`^c:${ID}:(\\d+):([01]):(\\d):(\\d)$`), async (ctx) => {
    const [, id, reps, rev, chosen, correct] = ctx.match;
    const card = await cardFromCallback(ctx, id, reps);
    if (!card) return;
    const ok = chosen === correct;
    await ctx.answerCallbackQuery({ text: T(ctx, ok ? 'correct_toast' : 'wrong_toast') });
    const g = ok ? GRADES.GOOD : GRADES.AGAIN;
    const result = await applyGrade(ctx, card, g);
    if (!result) return;
    const picked = ctx.callbackQuery.message?.reply_markup?.inline_keyboard?.[Number(chosen)]?.[0]?.text ?? '?';
    const verdict = ok ? T(ctx, 'verdict_correct') : T(ctx, 'verdict_chose', picked);
    await safeEdit(ctx, `${cardText(card, rev === '1')}\n\n${verdict} · ${T(ctx, 'next_in', fmtInterval(ctx.lang, result.interval))}`, {
      reply_markup: audioKb(card),
    });
    await sendNextCard(ctx);
  });

  // "Don't know" (choice / typing)
  bot.callbackQuery(new RegExp(`^k:${ID}:(\\d+):([01])$`), async (ctx) => {
    const [, id, reps, rev] = ctx.match;
    const card = await cardFromCallback(ctx, id, reps);
    if (!card) return;
    await ctx.answerCallbackQuery();
    if (ctx.user.pending) await setPending(ctx, null);
    const result = await applyGrade(ctx, card, GRADES.AGAIN);
    if (!result) return;
    await safeEdit(ctx, `${cardText(card, rev === '1')}\n\n${T(ctx, 'ask_again')}`, { reply_markup: audioKb(card) });
    await sendNextCard(ctx);
  });

  // Pronunciation: reuse Telegram's copy if we have one, otherwise download the recording and upload it.
  bot.callbackQuery(new RegExp(`^p:${ID}$`), async (ctx) => {
    const card = await db.getCard(ctx.user.id, ctx.match[1]);
    if (!card?.audio_url) return ctx.answerCallbackQuery({ text: T(ctx, 'no_audio') });
    await ctx.answerCallbackQuery();
    if (card.audio_file_id) {
      try {
        await ctx.replyWithVoice(card.audio_file_id);
        return;
      } catch {
        // stale file id: upload again below
      }
    }
    try {
      const bytes = fetchAudio ? await fetchAudio(card.audio_url) : null;
      const file = bytes ? new InputFile(bytes, 'pronunciation.mp3') : card.audio_url;
      try {
        const msg = await ctx.replyWithVoice(file);
        const fileId = msg?.voice?.file_id;
        if (fileId) await db.saveAudioFileId(card.id, fileId);
      } catch {
        await ctx.replyWithAudio(bytes ? new InputFile(bytes, `${card.word}.mp3`) : card.audio_url, { title: card.word });
      }
    } catch (e) {
      console.warn('Pronunciation failed:', e.description ?? e.message);
      await reply(ctx, T(ctx, 'no_audio'));
    }
  });

  // ---------- word list / find / edit / delete ----------
  async function sendList(ctx, page, edit = false) {
    const { cards, total } = await db.listCards(ctx.user.id, { offset: page * PAGE_SIZE, limit: PAGE_SIZE });
    if (total === 0) return reply(ctx, T(ctx, 'list_empty'));
    const pages = Math.ceil(total / PAGE_SIZE);
    const now = clock();
    const icon = { new: '🆕', learning: '📖', known: '✅', mastered: '🏆' };
    const lines = cards.map((c) => {
      const s = cardStatus(c, INTERVALS);
      const when = isNew(c) ? '' : c.due <= now ? ` · <b>${T(ctx, 'due_mark')}</b>` : ` · ${fmtInterval(ctx.lang, c.due - now)}`;
      return `${icon[s]} <b>${esc(truncate(c.word, 40))}</b> — ${esc(truncate(c.translation, 60))}${when ? `<i>${when}</i>` : ''}`;
    });
    const text = `${T(ctx, 'list_head', total, page + 1, pages)}\n\n${lines.join('\n')}\n\n${T(ctx, 'list_legend')}`;
    const kb = new InlineKeyboard();
    if (page > 0) kb.text(T(ctx, 'btn_prev'), `l:${page - 1}`);
    if (page < pages - 1) kb.text(T(ctx, 'btn_next'), `l:${page + 1}`);
    return edit ? safeEdit(ctx, text, { reply_markup: kb }) : reply(ctx, text, { reply_markup: kb });
  }
  bot.command('list', (ctx) => sendList(ctx, 0));
  bot.hears(menuLabels('list'), (ctx) => sendList(ctx, 0));
  bot.callbackQuery(/^l:(\d+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    await sendList(ctx, Number(ctx.match[1]), true);
  });

  /**
   * Buttons under a card. `added`: it is new, so there is nothing to reset yet.
   * `more`: ":id.id" the entries its other meanings are in, "" look them up by the word, null there are none.
   */
  function cardButtons(ctx, c, { added = false, more = '' } = {}) {
    const kb = new InlineKeyboard().text(T(ctx, 'btn_edit'), `e:${c.id}`);
    if (!added) kb.text(T(ctx, 'btn_reset'), `z:${c.id}`);
    kb.text(T(ctx, 'btn_delete'), `d:${c.id}`).row();
    if (more !== null) kb.text(T(ctx, 'btn_meanings'), `m:${c.id}${more}`);
    if (c.audio_url) kb.text('🔊', `p:${c.id}`);
    return added ? kb.row().text(T(ctx, 'btn_start_learning'), 'review') : kb;
  }

  function cardState(ctx, c) {
    const now = clock();
    const when = isNew(c) ? T(ctx, 'when_new') : c.due <= now ? T(ctx, 'when_due') : T(ctx, 'when_next', fmtInterval(ctx.lang, c.due - now));
    return T(ctx, 'card_state', T(ctx, `status_${cardStatus(c, INTERVALS)}`), c.stage, MAX_STAGE, when);
  }

  /** A saved card with its progress and all buttons. */
  const cardView = (ctx, c, more) => [`${cardText(c, false)}\n\n<i>${cardState(ctx, c)}</i>`, { reply_markup: cardButtons(ctx, c, { more }) }];

  bot.command('find', async (ctx) => {
    const q = ctx.match.trim();
    if (!q) return reply(ctx, T(ctx, 'find_usage'));
    const { cards, total } = await db.listCards(ctx.user.id, { search: q, limit: 5 });
    if (!total) return reply(ctx, T(ctx, 'find_none', q));
    for (const c of cards) await reply(ctx, ...cardView(ctx, c));
    if (total > cards.length) await reply(ctx, T(ctx, 'find_more', total - cards.length));
  });

  bot.callbackQuery(new RegExp(`^d:${ID}$`), async (ctx) => {
    const ok = await db.deleteCard(ctx.user.id, ctx.match[1]);
    await ctx.answerCallbackQuery({ text: T(ctx, ok ? 'deleted_toast' : 'already_deleted') });
    if (ok) await safeEdit(ctx, T(ctx, 'deleted_msg'));
  });

  bot.callbackQuery(new RegExp(`^z:${ID}$`), async (ctx) => {
    const ok = await db.resetCard(ctx.user.id, ctx.match[1], clock());
    await ctx.answerCallbackQuery({ text: T(ctx, ok ? 'reset_toast' : 'not_found_toast') });
    if (!ok) return;
    const card = await db.getCard(ctx.user.id, ctx.match[1]);
    if (card) await safeEdit(ctx, ...cardView(ctx, card));
  });

  bot.callbackQuery(new RegExp(`^e:${ID}$`), async (ctx) => {
    const card = await db.getCard(ctx.user.id, ctx.match[1]);
    if (!card) return ctx.answerCallbackQuery({ text: T(ctx, 'not_found_toast') });
    await ctx.answerCallbackQuery();
    await setPending(ctx, { type: 'edit', card_id: card.id, at: clock() });
    await reply(ctx, T(ctx, 'edit_prompt', lineOf(card)));
  });

  async function handleEdit(ctx, pending, text) {
    const old = await db.getCard(ctx.user.id, pending.card_id);
    if (!old) {
      await setPending(ctx, null);
      return reply(ctx, T(ctx, 'word_deleted'));
    }
    const line = readLine(text.split(/\r?\n/)[0]);
    const onlyTranslation = line?.text && langOf(line.text) !== langOf(old.word);
    if (!line?.word && !onlyTranslation) return reply(ctx, T(ctx, 'edit_bad'));
    let item = onlyTranslation ? { word: old.word, translation: line.text, example: old.example } : orient(line, learnOf(ctx));
    try {
      item = await library.complete(item);
    } catch (e) {
      console.error('Dictionary lookup failed:', e); // the background job completes the card later
    }
    const res = await db.updateCardText(ctx.user.id, old.id, item);
    if (res === 'duplicate') return reply(ctx, T(ctx, 'edit_duplicate', item.word));
    await setPending(ctx, null);
    const card = res === 'ok' && (await db.getCard(ctx.user.id, old.id));
    if (!card) return reply(ctx, T(ctx, 'word_deleted'));
    return reply(ctx, `${T(ctx, 'edit_saved')}\n\n${cardText(card, false)}`, { reply_markup: cardButtons(ctx, card) });
  }

  // ---------- other meanings of a word ----------
  // "Bank" is банк or скамейка, "Band" has three articles: the usual meaning goes on the card, the others are one tap away.
  const MORE = `(?::(${CODE}(?:\\.${CODE})*))?`;
  const moreIds = (ids) => (ids?.length ? `:${ids.map(toCode).join('.')}` : null);

  bot.callbackQuery(new RegExp(`^m:${ID}${MORE}$`), async (ctx) => {
    const [, id, codes] = ctx.match;
    const card = await db.getCard(ctx.user.id, id);
    if (!card) return ctx.answerCallbackQuery({ text: T(ctx, 'word_deleted') });
    const options = await library.options(card, codes?.split('.').map(fromCode));
    if (!options.length) return ctx.answerCallbackQuery({ text: T(ctx, 'no_other_meanings') });
    await ctx.answerCallbackQuery();
    const kb = new InlineKeyboard();
    for (const o of options) {
      const label = o.word === card.word ? o.translation : o.translation === card.translation ? o.word : `${o.word} — ${o.translation}`;
      kb.text(truncate(label, 60), `w:${card.id}:${toCode(o.id)}:${o.n}`).row();
    }
    kb.text(T(ctx, 'btn_keep'), `v:${card.id}${codes ? `:${codes}` : ''}`);
    await safeEdit(ctx, `${cardText(card, false)}\n\n${T(ctx, 'choose_meaning')}`, { reply_markup: kb });
  });

  bot.callbackQuery(new RegExp(`^w:${ID}:(${CODE}):(\\d+)$`), async (ctx) => {
    const [, id, code, n] = ctx.match;
    const old = await db.getCard(ctx.user.id, id);
    if (!old) return ctx.answerCallbackQuery({ text: T(ctx, 'word_deleted') });
    const item = await library.choose(fromCode(code), Number(n), langOf(old.word));
    if (!item) return ctx.answerCallbackQuery({ text: T(ctx, 'inactive_btn') });
    const res = await db.updateCardText(ctx.user.id, id, { ...item, example: old.example });
    if (res === 'duplicate') return ctx.answerCallbackQuery({ text: tRaw(ctx.lang, 'already_have', truncate(item.word, 100)), show_alert: true });
    await ctx.answerCallbackQuery();
    const card = await db.getCard(ctx.user.id, id);
    if (card) await safeEdit(ctx, `${T(ctx, 'edit_saved')}\n\n${cardText(card, false)}`, { reply_markup: cardButtons(ctx, card, { added: isNew(card) }) });
  });

  bot.callbackQuery(new RegExp(`^v:${ID}${MORE}$`), async (ctx) => {
    const [, id, codes] = ctx.match;
    await ctx.answerCallbackQuery();
    const card = await db.getCard(ctx.user.id, id);
    if (card) await safeEdit(ctx, cardText(card, false), { reply_markup: cardButtons(ctx, card, { added: isNew(card), more: codes ? `:${codes}` : '' }) });
  });

  // ---------- stats ----------
  async function sendStats(ctx) {
    const u = ctx.user;
    const now = clock();
    const s = await db.stats(u.id, now, u.tz_offset_min, MAX_STAGE);
    if (!s.total) return reply(ctx, T(ctx, 'stats_empty'));
    const pct = (a, b) => (b ? Math.round((a / b) * 100) + '%' : '—');
    const max = Math.max(1, ...s.forecast);
    const label = (n) => (n === 0 ? T(ctx, 'today') : weekday(ctx.lang, new Date(now + u.tz_offset_min * 60000 + n * 86400000).getUTCDay()));
    const width = Math.max(...s.forecast.map((_, n) => label(n).length));
    const bars = s.forecast
      .map((v, n) => `<code>${esc(label(n).padEnd(width))} ${'▇'.repeat(Math.round((v / max) * 10)).padEnd(10, ' ')} ${v}</code>`)
      .join('\n');
    const text = tRaw(ctx.lang, 'stats', {
      total: s.total,
      new: s.new,
      learning: s.learning,
      known: s.known,
      mastered: s.mastered,
      due: s.due,
      reviews_today: s.reviews_today,
      pct_today: pct(s.correct_today, s.reviews_today),
      new_today: s.new_today,
      streak: streakFromDays(s.days, now, u.tz_offset_min),
      accuracy: pct(s.correct_total, s.reviews_total),
      bars,
    });
    return reply(ctx, text, { reply_markup: s.due ? new InlineKeyboard().text(T(ctx, 'btn_review_now'), 'review') : undefined });
  }
  bot.command('stats', sendStats);
  bot.hears(menuLabels('stats'), sendStats);

  // ---------- settings ----------
  function settingsView(ctx) {
    const u = ctx.user;
    const L = ctx.lang;
    const mode = t(L, `mode_${MODES.includes(u.mode) ? u.mode : 'flip'}`);
    const dir = t(L, `dir_${DIRS.includes(u.direction) ? u.direction : 'forward'}`);
    const learn = t(L, `learn_${learnOf(ctx)}`);
    const remindAt = formatClock(remindMinute(u));
    const text = tRaw(L, 'settings', {
      learn,
      mode,
      dir,
      perDay: u.new_per_day,
      remind: u.remind ? t(L, 'remind_daily', remindAt) : t(L, 'off'),
      tz: formatOffset(u.tz_offset_min),
      time: localTime(clock(), u.tz_offset_min),
      translate: t(L, u.auto_translate ? 'on' : 'off'),
      lang: LANG_NAMES[L],
    });
    const kb = new InlineKeyboard()
      .text(`🎓 ${learn}`, 'set:learn')
      .text(t(L, u.auto_translate ? 'btn_translate_on' : 'btn_translate_off'), 'set:tr')
      .row()
      .text(`🎴 ${mode}`, 'set:mode')
      .text(`🔀 ${dir}`, 'set:dir')
      .row()
      .text('➖5', 'set:new:-5')
      .text(`🆕 ${t(L, 'per_day', u.new_per_day)}`, 'set:noop')
      .text('➕5', 'set:new:5')
      .row()
      .text(t(L, u.remind ? 'btn_reminders_on' : 'btn_reminders_off'), 'set:remind')
      .row()
      .text('➖1h', 'set:at:-60')
      .text(`🕘 ${remindAt}`, 'set:noop')
      .text('➕1h', 'set:at:60')
      .row()
      .text('➖1h', 'set:tz:-60')
      .text(`🌍 ${formatOffset(u.tz_offset_min)}`, 'set:noop')
      .text('➕1h', 'set:tz:60')
      .row()
      .text(`🌐 ${LANG_FLAGS[L]} ${LANG_NAMES[L]}`, 'set:lang')
      .row()
      .text(t(L, 'btn_wipe'), 'wipe');
    return { text, kb };
  }

  async function sendSettings(ctx) {
    const { text, kb } = settingsView(ctx);
    return reply(ctx, text, { reply_markup: kb });
  }
  async function showSettings(ctx) {
    const { text, kb } = settingsView(ctx);
    return safeEdit(ctx, text, { reply_markup: kb });
  }
  bot.command('settings', sendSettings);
  bot.hears(menuLabels('settings'), sendSettings);

  const cycle = (list, cur) => list[(list.indexOf(cur) + 1) % list.length];

  bot.callbackQuery(/^set:(learn|tr|mode|dir|new|remind|at|tz|noop)(?::(-?\d+))?$/, async (ctx) => {
    const u = ctx.user;
    const [, key, arg] = ctx.match;
    const patch = {};
    if (key === 'learn') patch.learn = cycle(LEARN, learnOf(ctx));
    else if (key === 'tr') patch.auto_translate = !u.auto_translate;
    else if (key === 'mode') patch.mode = cycle(MODES, u.mode);
    else if (key === 'dir') patch.direction = cycle(DIRS, u.direction);
    else if (key === 'new') patch.new_per_day = Math.max(0, Math.min(500, u.new_per_day + Number(arg)));
    else if (key === 'remind') patch.remind = !u.remind;
    else if (key === 'at') patch.remind_minute = Math.max(REMIND_MIN, Math.min(REMIND_MAX, remindMinute(u) + Number(arg)));
    else if (key === 'tz') patch.tz_offset_min = Math.max(-720, Math.min(840, u.tz_offset_min + Number(arg)));
    await ctx.answerCallbackQuery();
    if (!Object.keys(patch).length) return;
    await db.updateUser(u.id, patch);
    Object.assign(u, patch);
    await showSettings(ctx);
  });

  bot.callbackQuery('set:back', async (ctx) => {
    await ctx.answerCallbackQuery();
    await showSettings(ctx);
  });

  bot.callbackQuery('set:lang', async (ctx) => {
    await ctx.answerCallbackQuery();
    const kb = new InlineKeyboard();
    for (const l of LANGS) kb.text(`${l === ctx.lang ? '✓ ' : ''}${LANG_FLAGS[l]} ${LANG_NAMES[l]}`, `lang:${l}`).row();
    kb.text(T(ctx, 'btn_back'), 'set:back');
    await safeEdit(ctx, T(ctx, 'choose_lang'), { reply_markup: kb });
  });

  bot.callbackQuery(/^lang:(ru|de)$/, async (ctx) => {
    const lang = ctx.match[1];
    await db.updateUser(ctx.user.id, { lang });
    ctx.user.lang = lang;
    ctx.lang = lang;
    await ctx.answerCallbackQuery();
    await showSettings(ctx);
    await reply(ctx, T(ctx, 'lang_set'), { reply_markup: mainKeyboard(lang) });
  });

  bot.command('timezone', async (ctx) => {
    const off = parseOffset(ctx.match);
    if (off === null) return reply(ctx, T(ctx, 'tz_usage'));
    await db.updateUser(ctx.user.id, { tz_offset_min: off });
    await reply(ctx, T(ctx, 'tz_set', formatOffset(off), localTime(clock(), off)));
  });

  // /remind 19:30 – daily reminder time; /remind off|on; /remind alone shows the current setting.
  bot.command(['remind', 'reminder'], async (ctx) => {
    const u = ctx.user;
    const arg = ctx.match.trim().toLowerCase();
    if (/^(off|выкл|aus|stop|стоп)$/.test(arg)) {
      await db.updateUser(u.id, { remind: false });
      return reply(ctx, T(ctx, 'remind_off'));
    }
    const minute = /^(on|вкл|an)$/.test(arg) ? remindMinute(u) : arg ? parseClock(arg) : null;
    if (minute === null) {
      return reply(ctx, T(ctx, 'remind_usage', u.remind ? t(ctx.lang, 'remind_daily', formatClock(remindMinute(u))) : t(ctx.lang, 'off')));
    }
    await db.updateUser(u.id, { remind: true, remind_minute: minute });
    return reply(ctx, T(ctx, 'remind_set', formatClock(minute)));
  });

  bot.callbackQuery('wipe', async (ctx) => {
    await ctx.answerCallbackQuery();
    await reply(ctx, T(ctx, 'wipe_confirm'), {
      reply_markup: new InlineKeyboard().text(T(ctx, 'btn_wipe_yes'), 'wipe:yes').text(T(ctx, 'btn_cancel'), 'wipe:no'),
    });
  });
  bot.callbackQuery('wipe:yes', async (ctx) => {
    await db.deleteAllCards(ctx.user.id);
    await ctx.answerCallbackQuery({ text: T(ctx, 'deleted_toast') });
    await safeEdit(ctx, T(ctx, 'wiped'));
  });
  bot.callbackQuery('wipe:no', async (ctx) => {
    await ctx.answerCallbackQuery();
    await safeEdit(ctx, T(ctx, 'wipe_cancelled'));
  });

  // ---------- export ----------
  bot.command('export', async (ctx) => {
    const cards = await db.allCards(ctx.user.id);
    if (!cards.length) return reply(ctx, T(ctx, 'export_none'));
    const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [['word', 'translation', 'example', 'transcription', 'status', 'step', 'next_review'].join(',')];
    for (const c of cards) {
      rows.push(
        [c.word, c.translation, c.example, c.phonetic, cardStatus(c, INTERVALS), c.stage, isNew(c) ? '' : new Date(c.due).toISOString()]
          .map(q)
          .join(','),
      );
    }
    // The BOM makes Excel open UTF-8 (Cyrillic, umlauts) correctly.
    const bytes = new TextEncoder().encode('\ufeff' + rows.join('\n'));
    await ctx.replyWithDocument(new InputFile(bytes, 'my-words.csv'), { caption: T(ctx, 'export_caption', cards.length) });
  });

  // ---------- free text: typed answers, edits, new words ----------
  async function handleTypedAnswer(ctx, pending, text) {
    await setPending(ctx, null);
    const card = await db.getCard(ctx.user.id, pending.card_id);
    if (card && card.reps === pending.reps) {
      const expected = pending.rev ? card.word : card.translation;
      const g = gradeAnswer(text, expected);
      const result = await applyGrade(ctx, card, g);
      if (result) {
        const verdict = g === GRADES.GOOD ? T(ctx, 'typed_correct') : g === GRADES.HARD ? T(ctx, 'typed_almost', expected) : T(ctx, 'typed_wrong', expected);
        const next = T(ctx, 'next_review_short', fmtInterval(ctx.lang, result.interval));
        await reply(ctx, `${verdict}\n\n${cardText(card, pending.rev)}\n\n<i>${next}</i>`, { reply_markup: audioKb(card) });
      }
    }
    return sendNextCard(ctx);
  }

  /** Looks up the lines of a message. If the dictionary can't be reached, the user's own pairs are kept as they are. */
  async function readWords(lines, learn, auto) {
    try {
      return { ...(await library.read(lines, learn, { auto })), later: [] };
    } catch (e) {
      console.error('Dictionary lookup failed:', e);
      const items = readLines(lines);
      const isPair = (i) => i.word && !i.parts;
      return {
        cards: items.filter(isPair).map((i) => orient(i, learn)),
        unknown: [],
        failed: [],
        skipped: [],
        later: items.filter((i) => !isPair(i)).map((i) => i.text ?? i.parts.join(', ')),
      };
    }
  }

  const list = (words, max = 10) => words.slice(0, max).map((w) => truncate(w, 60)).join(', ') + (words.length > max ? ', …' : '');

  /** What the user should know about how the cards came about. */
  function notes(ctx, items) {
    const forms = items.filter((i) => i.from).map((i) => `${i.from} → ${i.word}`);
    const typos = items.filter((i) => i.typo).map((i) => `${i.word} → ${i.typo}`);
    const strange = items.flatMap((i) => i.strange ?? []);
    return [
      forms.length && T(ctx, 'form_note', list(forms)),
      items.some((i) => i.machine) && T(ctx, items.length > 1 ? 'machine_note_many' : 'machine_note'),
      strange.length && T(ctx, 'strange_note', list(strange)),
      typos.length && T(ctx, 'typo_note', list(typos)),
    ].filter(Boolean);
  }

  /** Message about one new card; `item` is what the dictionary said about it. */
  const addedView = (ctx, card, item) => [
    [tRaw(ctx.lang, 'added_one', wordLine(card), esc(card.translation)), ...notes(ctx, [item])].join('\n'),
    { reply_markup: cardButtons(ctx, card, { added: true, more: moreIds(item.ids) }) },
  ];

  async function addWordsFromText(ctx, text) {
    const lines = text
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter((s) => s && !s.startsWith('#'));
    if (lines.length > MAX_IMPORT) return reply(ctx, T(ctx, 'too_many', lines.length, MAX_IMPORT));
    const { cards: items, unknown, failed, skipped, later } = await readWords(lines, learnOf(ctx), ctx.user.auto_translate);

    const added = await db.addCards(ctx.user.id, items, clock());
    const itemOf = new Map(items.map((i) => [wordKey(i.word), i]));
    const newItems = added.map((c) => itemOf.get(wordKey(c.word)) ?? {});
    const had = items.filter((i) => !newItems.includes(i));
    const hadNote = had.length ? T(ctx, 'skipped_dups', list(had.map((i) => i.word))) : '';

    const message = [];
    let extra = {};
    if (added.length === 1) {
      const [view, buttons] = addedView(ctx, added[0], newItems[0]);
      message.push([view, hadNote].filter(Boolean).join('\n'));
      extra = buttons;
    } else if (added.length) {
      const shown = added
        .slice(0, 15)
        .map((c, i) => `• ${wordLine({ ...c, word: truncate(c.word, 40) })} — ${esc(truncate(c.translation, 60))}${newItems[i].machine ? ' 🤖' : ''}`);
      if (added.length > 15) shown.push('…');
      message.push(T(ctx, 'added_n', added.length), shown.join('\n'), [...notes(ctx, newItems), hadNote].filter(Boolean).join('\n'));
      extra = { reply_markup: new InlineKeyboard().text(T(ctx, 'btn_start_learning'), 'review') };
    } else if (had.length) {
      // The only word is there already: show it, the user may have forgotten what it means.
      const { cards } = had.length === 1 ? await db.listCards(ctx.user.id, { search: had[0].word, limit: 50 }) : { cards: [] };
      const card = cards.find((c) => wordKey(c.word) === wordKey(had[0].word));
      if (card) {
        const [view, buttons] = cardView(ctx, card, moreIds(had[0].ids) ?? '');
        message.push(`${T(ctx, 'have_already')}\n${view}`);
        extra = buttons;
      } else message.push(`${T(ctx, 'nothing_new')}\n${hadNote}`);
    }
    if (failed.length) message.push(T(ctx, 'not_translated', list(failed)));
    if (later.length) message.push(T(ctx, 'dictionary_down', list(later)));
    if (skipped.length) message.push(T(ctx, 'translate_off_hint'));

    if (message.length) await reply(ctx, message.filter(Boolean).join('\n\n'), extra);
    if (unknown.length) await askAboutUnknown(ctx, unknown);
    if (!message.length && !unknown.length) await reply(ctx, T(ctx, 'nothing_parsed'));
  }

  // ---------- words that the dictionary doesn't know ----------
  // They are most likely misspelt, so they are never saved by themselves: the user picks a similar word, asks for a
  // machine translation or sends a translation.
  async function askAboutUnknown(ctx, unknown) {
    const single = unknown.length === 1;
    const line = (row) => `${headword(row)} — ${cardTranslation(row)}`;
    const kb = new InlineKeyboard();
    unknown.slice(0, 8).forEach(({ text, near }, i) => {
      const [n, mark] = single ? [0, ''] : [i + 1, `${i + 1}. `];
      for (const row of near.slice(0, single ? 5 : 3)) kb.text(truncate(mark + line(row), 60), `u:${toCode(row.id)}:${n}`).row();
      const data = `t:${n}:${text}`;
      if ((single || !near.length) && fitsButton(data)) kb.text(mark + T(ctx, 'btn_machine'), data).row();
    });
    const message = [];
    if (single) {
      const [{ text, parts }] = unknown;
      message.push(T(ctx, 'unknown_one', text));
      if (parts.length) message.push(T(ctx, 'compound_note', parts.map(line).join(' + ')));
      message.push(T(ctx, 'add_own', text));
    } else {
      const numbered = unknown.slice(0, 50).map(({ text }, i) => `${i + 1}. ${truncate(text, 60)}`);
      message.push(T(ctx, 'unknown_many', numbered.join('\n') + (unknown.length > 50 ? '\n…' : '')), T(ctx, 'add_own_many'));
    }
    if (unknown.some((u) => u.near.length)) message.push(T(ctx, 'did_you_mean'));
    return reply(ctx, message.join('\n\n'), { reply_markup: kb });
  }

  /** Saves the card behind a button of askAboutUnknown and removes the buttons of that word (`n`, 0: the only one). */
  async function addUnknown(ctx, item, n) {
    const [card] = await db.addCards(ctx.user.id, [item], clock());
    if (!card) return ctx.answerCallbackQuery({ text: tRaw(ctx.lang, 'already_have', truncate(item.word, 100)), show_alert: true });
    await ctx.answerCallbackQuery();
    if (n === '0') return safeEdit(ctx, ...addedView(ctx, card, item));
    const rows = ctx.callbackQuery.message?.reply_markup?.inline_keyboard ?? [];
    const isDone = (data) => data.startsWith(`t:${n}:`) || (data.startsWith('u:') && data.endsWith(`:${n}`));
    await ctx.editMessageReplyMarkup({ reply_markup: { inline_keyboard: rows.filter(([b]) => !isDone(b?.callback_data ?? '')) } }).catch((e) => {
      if (!(e instanceof GrammyError)) throw e; // too old to change: the buttons stay
    });
    return reply(ctx, ...addedView(ctx, card, item));
  }

  bot.callbackQuery(new RegExp(`^u:(${CODE}):(\\d+)$`), async (ctx) => {
    const item = await library.choose(fromCode(ctx.match[1]), 0, learnOf(ctx));
    if (!item) return ctx.answerCallbackQuery({ text: T(ctx, 'inactive_btn') });
    return addUnknown(ctx, item, ctx.match[2]);
  });

  bot.callbackQuery(/^t:(\d+):(.+)$/s, async (ctx) => {
    const item = await library.translate(ctx.match[2], learnOf(ctx));
    if (!item) return ctx.answerCallbackQuery({ text: T(ctx, 'no_translation_now'), show_alert: true });
    return addUnknown(ctx, item, ctx.match[1]);
  });

  bot.on('message:text', async (ctx) => {
    const text = ctx.message.text;
    if (text.startsWith('/')) return reply(ctx, T(ctx, 'unknown_cmd'));
    const pending = ctx.user.pending;
    if (pending?.type === 'answer') return handleTypedAnswer(ctx, pending, text);
    if (pending?.type === 'edit') {
      if (clock() - pending.at < HOUR) return handleEdit(ctx, pending, text);
      await setPending(ctx, null); // pressed "edit" and left: this is a new word
    }
    return addWordsFromText(ctx, text);
  });

  // Photos, stickers, voice messages…: explain what the bot understands.
  bot.on('message', (ctx) => reply(ctx, T(ctx, 'nothing_parsed')));

  // Any other button (e.g. from an old message after an update).
  bot.on('callback_query:data', (ctx) => ctx.answerCallbackQuery({ text: T(ctx, 'inactive_btn') }));

  bot.catch((err) => {
    const e = err.error;
    if (e instanceof GrammyError && /message is not modified/.test(e.description)) return;
    if (onError) onError(err);
    else console.error(`Error while handling update ${err.ctx?.update?.update_id}:`, e);
  });

  return bot;
}
