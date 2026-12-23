// GENERATED from bot/src/library.js by bot/scripts/build-edge.mjs — edit the source file, then run `npm run build:edge` in bot/.
// Turns what people send into cards: one word or a whole list, in any form ("Häuser", "freut sich"), German or
// Russian, with or without their own translation. The answers come from the bot's own dictionary. Machine translation
// only fills in for phrases, compounds and entries without a translation, and such cards are marked (`machine`).
// A single word that the dictionary doesn't know is never saved by itself: it is most likely misspelt.
import { BETWEEN_VARIANTS } from './srs.js';
import { langOf, splitArticle, stripArticle, isSentence } from './translate.js';
import {
  agrees,
  asOne,
  audioUrl,
  cardTranslation,
  compoundSplits,
  dictionaryKey,
  dictionaryKeys,
  headword,
  isOneTranslation,
  isRespelled,
  joined,
  nearKeys,
  rankRows,
  readLines,
  readings,
  reflexiveVerb,
  soundsLike,
  splitMeanings,
  typos,
  wordsOf,
} from './words.js';

const MAX_MACHINE = 10; // machine translations per message (the service has a daily limit)
const MAX_NEAR = 8; // unknown words per message for which similar ones are searched
const MAX_SUGGESTIONS = 5;
const MAX_OPTIONS = 8;
const LIKELY = 0.02; // "hausen" (haust, haus!) is no reason to ask what somebody means by "Haus"

const otherLang = (lang) => (lang === 'de' ? 'ru' : 'de');
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const NOTHING = { phonetic: '', audio_url: '' };
/** Transcription and recording of an entry. */
const sound = (row) => (row ? { phonetic: row.ipa, audio_url: audioUrl(row.audio) } : NOTHING);

/** Puts a manual "word - translation" pair the right way round: the word is in the language being learned. */
export function orient(item, learn) {
  if (langOf(item.word) !== learn && langOf(item.translation) === learn) return { ...item, word: item.translation, translation: item.word };
  return item;
}

/** Collects the keys of all words looked up at the same moment: a list of 500 words costs a few queries, not 500. */
function batched(find) {
  let open = null;
  return (keys) => {
    if (!open) {
      const batch = { keys: new Set() };
      batch.result = new Promise((resolve) => setTimeout(resolve)).then(async () => {
        open = null;
        const byKey = new Map();
        for (const row of batch.keys.size ? await find([...batch.keys]) : []) {
          for (const key of row.matched) byKey.set(key, [...(byKey.get(key) ?? []), row]);
        }
        return byKey;
      });
      open = batch;
    }
    for (const key of keys) open.keys.add(key);
    return open.result;
  };
}

/** At most `limit` calls of fn at a time; the others wait. */
function throttled(limit, fn) {
  let active = 0;
  const waiting = [];
  return async (...args) => {
    if (active >= limit) await new Promise((resolve) => waiting.push(resolve));
    active++;
    try {
      return await fn(...args);
    } finally {
      active--;
      waiting.shift()?.();
    }
  };
}

/**
 * `db` is db/supabase.js or db/memory.js, `translate` the machine translation (translate.js).
 * @param {{ db: any, translate?: ((text: string, to: string) => Promise<string | null>) | null }} options
 */
export function createLibrary({ db, translate = null }) {
  const find = batched((keys) => db.findEntries(keys));
  const askMachine = throttled(4, (text, to) => translate(text, to));
  const similarEntries = throttled(4, (key, lang) => db.similarEntries(key, lang));

  // ---------- looking up ----------

  /**
   * Entries that a text can mean: { rows, likely }. The most probable comes first, those without a translation last;
   * `likely` leaves out the far-fetched ones.
   */
  async function entries(text, lang = langOf(text)) {
    const ways = readings(text, lang);
    // "кто то", "U Bahn", "wie gehts": the same without spaces and hyphens. But "Haus, Katze" isn't die Hauskatze.
    const isList = /[,;/]|\s[—–-]\s/.test(text);
    const respelled = isList ? [] : ways.filter((w) => joined(w.keys[0]) !== w.keys[0]);
    const found = await find([...ways.flatMap((w) => w.keys), ...respelled.flatMap((w) => w.keys.map(joined))]);
    let untranslated = { rows: [], likely: [] };
    const attempts = [
      ...ways.map((way) => ({ way, list: way.keys.flatMap((k) => found.get(k) ?? []) })),
      ...respelled.map((way) => ({ way, list: way.keys.flatMap((k) => (found.get(joined(k)) ?? []).filter((r) => r.tr && isRespelled(r, k))) })),
    ];
    for (const { way, list } of attempts) {
      const all = list.filter((r) => r.lang === lang && (!way.only || r.cls === way.only));
      const rows = rankRows([...new Map(all.map((r) => [r.id, r])).values()], way.text, lang);
      if (!rows.length) continue;
      const result = { rows, likely: rankRows(rows, way.text, lang, LIKELY).filter((r) => r.tr).slice(0, 3) };
      if (rows[0].tr) return result;
      if (!untranslated.rows.length) untranslated = result;
    }
    return untranslated;
  }

  /**
   * The entry of exactly this word (not of another form of it) that has this translation. If no entry has it:
   * the only one there is, but no guess between several ("Band" has three articles).
   */
  async function exactEntry(word, translation) {
    const { rows } = await entries(word);
    const { article, rest } = splitArticle(word);
    const fitting = article ? rows.filter((r) => r.article.split('/').includes(article) || r.key.startsWith(`${article} `)) : rows;
    const spellings = new Set([dictionaryKey(word), ...dictionaryKeys(rest, langOf(word))].map(joined));
    const meant = fitting.find((r) => spellings.has(joined(r.key)) && agrees(r, translation));
    if (meant) return meant;
    const exact = fitting.filter((r) => r.key === dictionaryKey(rest) || r.key === dictionaryKey(word));
    return new Set(exact.map((r) => headword(r).toLowerCase())).size === 1 ? exact[0] : null;
  }

  /**
   * Translated entries that are spelled almost like `key`: [{ row, mistakes }], the most likely first. That depends on
   * the number of mistakes, how common the word is, and the first letter, which people rarely get wrong.
   */
  async function similar(key, lang) {
    const variants = key.length <= 20 ? nearKeys(key, lang) : [];
    const [alike, close] = await Promise.all([similarEntries(key, lang), find(variants)]);
    const allowed = key.length <= 4 ? 1 : key.length <= 8 ? 2 : 3;
    const best = new Map(); // key of the entry → { row, mistakes, score }; "mal" and "das Mal" need only one button
    const add = (row, spelling) => {
      const mistakes = typos(key, spelling);
      if (row.lang !== lang || !row.tr || mistakes > allowed) return;
      const score = mistakes - Math.log10(row.weight + 0.01) / 3 + (soundsLike(spelling[0], key[0]) ? 0 : 0.5);
      const id = row.key.replace(/ß/g, 'ss');
      if (!(best.get(id)?.score <= score)) best.set(id, { row, mistakes, score });
    };
    for (const row of alike) add(row, row.key);
    for (const v of variants) for (const row of close.get(v) ?? []) add(row, v);
    return [...best.values()].sort((a, b) => a.score - b.score);
  }

  /**
   * A compound that the dictionary doesn't have, if it knows both halves: the last one gives the article and the
   * dictionary form ("Austauschprogramme" → das Austauschprogramm).
   */
  async function compound(word) {
    const splits = compoundSplits(word);
    const found = await find(splits.flatMap((s) => [s.last, ...s.firsts]));
    const noun = /^\p{Lu}/u.test(word);
    const known = (key) => rankRows((found.get(key) ?? []).filter((r) => r.lang === 'de' && r.tr), noun ? capital(key) : key, 'de')[0];
    for (const { at, last, firsts } of splits) {
      const end = known(last);
      const start = end && firsts.map(known).find(Boolean);
      if (!start) continue;
      if (end.cls === 'n' ? !end.article : noun || last.length < 5) continue; // "Fernsehr" isn't fern + sehr
      const begin = word.normalize('NFC').slice(0, at);
      const lemma = begin + (begin.endsWith('-') ? end.lemma : end.lemma.toLowerCase());
      return { word: end.cls === 'n' ? `${end.article.split('/')[0]} ${capital(lemma)}` : lemma, parts: [start, end] };
    }
    return null;
  }

  // ---------- building cards ----------

  /**
   * What an entry puts on a card. `n` 0: its usual translation; 1, 2, …: only that meaning – or that word, if the
   * entry is in the other language. `typed` decides between two possible articles ("der/das Blog").
   */
  async function draft(row, learn, { typed = '', n = 0 } = {}) {
    if (row.lang === learn) {
      const translation = n ? splitMeanings(row.tr)[n - 1]?.slice(0, 3).join(', ') : cardTranslation(row);
      return translation ? { word: headword(row, typed), translation, ...sound(row) } : null;
    }
    const word = wordsOf(row)[Math.max(0, n - 1)];
    return word ? { word, translation: asOne(headword(row, typed)), ...sound(await exactEntry(word, asOne(headword(row)))) } : null;
  }

  /** The ways `rows` could fill the card, without the one it has now: [{ id, n, word, translation }]. */
  function choices(rows, learn, card) {
    const out = [];
    const seen = new Set([`${card.word}|${card.translation}`.toLowerCase()]);
    const add = (row, n, word, translation) => {
      const key = `${word}|${translation}`.toLowerCase();
      if (!seen.has(key)) out.push({ id: row.id, n, word, translation });
      seen.add(key);
    };
    for (const row of rows) {
      const meanings = splitMeanings(row.tr);
      if (row.lang !== learn) wordsOf(row).forEach((word, i) => add(row, i + 1, word, asOne(headword(row))));
      else if (meanings.length) {
        add(row, 0, headword(row), cardTranslation(row));
        if (meanings.length > 1) meanings.forEach((m, i) => add(row, i + 1, headword(row), m.slice(0, 3).join(', ')));
      }
    }
    return out.slice(0, MAX_OPTIONS);
  }

  /** Was the word saved in another form than typed ("Häuser", "der Haus")? */
  function renamed(typed, word) {
    const { article, rest } = splitArticle(word);
    const given = splitArticle(typed).article;
    if (article && given && given !== article) return true;
    const same = [rest, word].map((w) => joined(dictionaryKey(w)));
    return !readings(typed).some((r) => r.keys.some((k) => same.includes(joined(k))));
  }
  const withForm = (card, typed) => (langOf(typed) === langOf(card.word) && renamed(typed, card.word) ? { ...card, from: typed } : card);

  async function fromEntries(typed, { rows, likely }, learn, budget) {
    const [row] = rows;
    if (!row.tr) {
      // "mde" is rather a misspelt "müde" than the abbreviation MDE, and "muste" rather "musste" than a form of "musen".
      if (stripArticle(typed) !== row.lemma && !/\s/.test(stripArticle(typed)) && budget.near-- > 0) {
        const near = await similar(readings(typed).at(-1).keys[0], row.lang);
        if (near[0]?.mistakes <= 1) return { unknown: typed, near: near.slice(0, MAX_SUGGESTIONS).map((x) => x.row), parts: [] };
      }
      return translated(headword(row, typed), learn, budget, { typed, row });
    }
    const card = await draft(row, learn, { typed });
    const more = choices(likely, learn, card).length > 0;
    return withForm({ ...card, enriched: true, ...(more ? { ids: likely.map((r) => r.id) } : {}) }, typed);
  }

  /** Article and small or capital first letter for a machine translation into German. */
  async function inGerman(text, source) {
    if (!/\s/.test(stripArticle(text))) {
      const { rows } = await entries(text);
      const row = rows.find((r) => r.key === dictionaryKey(stripArticle(text)) && agrees(r, source)) ?? rows.find((r) => r.key === dictionaryKey(stripArticle(text)));
      return row ? headword(row, text) : ((await compound(stripArticle(text)))?.word ?? text);
    }
    if (isSentence(source)) return capital(text);
    const [first] = text.split(/\s+/);
    const { rows } = await entries(first);
    return rows.length && rows[0].cls !== 'n' ? text.charAt(0).toLowerCase() + text.slice(1) : text;
  }

  /** Card with a machine translation. `row`: the entry of `text`, if it has one (without a translation). */
  async function translated(text, learn, budget, { typed = text, row = null } = {}) {
    const lang = langOf(text);
    if (!translate || budget.machine <= 0) return { failed: typed };
    budget.machine--;
    let answer = null;
    try {
      answer = await askMachine(text, otherLang(lang));
    } catch (e) {
      console.warn('Machine translation failed:', e.message);
    }
    if (!answer) return { failed: typed };
    if (lang === 'ru') answer = await inGerman(answer, text);
    const [word, translation] = lang === learn ? [text, asOne(answer)] : [answer, asOne(text)];
    const entry = lang === learn ? row : /\s/.test(stripArticle(word)) ? null : await exactEntry(word, translation);
    return withForm({ word, translation, ...sound(entry), enriched: true, machine: true }, typed);
  }

  /** "freut sich" → sich freuen. Verbs without an entry of that kind: their -ся translations, else the machine. */
  async function reflexive(typed, verb, learn, budget) {
    const base = (await entries(verb)).rows.find((r) => r.cls === 'v');
    if (!base) return null;
    const name = `sich ${base.lemma}`;
    const own = await entries(name);
    if (own.rows[0]?.tr) return fromEntries(typed, own, learn, budget);
    const words = splitMeanings(base.tr).flat().filter((w) => /(?:ся|сь)$/.test(w)).slice(0, 2);
    if (!words.length) return translated(name, learn, budget, { typed });
    if (learn === 'de') return withForm({ word: name, translation: words.join(', '), ...NOTHING, enriched: true }, typed);
    return { word: words[0], translation: name, ...sound(await exactEntry(words[0], name)), enriched: true };
  }

  /** The words of a phrase that the dictionary doesn't know, not even as a compound: names or typing mistakes. */
  async function strangeWords(phrase, lang) {
    const words = phrase.match(/\p{L}[\p{L}'’-]+/gu) ?? [];
    const found = await find(words.flatMap((w) => dictionaryKeys(w, lang)));
    const strange = words.filter((w) => !dictionaryKeys(w, lang).some((k) => found.get(k)?.some((r) => r.lang === lang)));
    const compounds = await Promise.all(strange.map((w) => (lang === 'de' && w.length > 7 ? compound(w) : null)));
    return strange.filter((_, i) => !compounds[i]);
  }

  /** What to do with a text that has no entry. */
  async function unknown(text, learn, budget) {
    const lang = langOf(text);
    const verb = lang === 'de' ? reflexiveVerb(text) : '';
    const card = verb && (await reflexive(text, verb, learn, budget));
    if (card) return card;
    const plain = readings(text, lang).at(-1);
    const word = stripArticle(plain.text);
    const suggestions = (list) => list.slice(0, MAX_SUGGESTIONS).map((x) => x.row);
    if (/\s/.test(word)) {
      const strange = await strangeWords(word, lang);
      const near = strange.length && budget.near-- > 0 ? (await similar(plain.keys[0], lang)).filter((x) => x.mistakes <= 2) : [];
      if (near.length) return { unknown: text, near: suggestions(near), parts: [] }; // "Fahrrad fahrn"
      const result = await translated(/[([+]|\b(?:etw|jdn|jdm|jmdn|jmdm)\b/i.test(text) ? plain.text : text, learn, budget);
      return strange.length && !result.failed ? { ...result, strange } : result;
    }
    const near = budget.near-- > 0 ? await similar(plain.keys[0], lang) : [];
    const made = lang === 'de' && !(near[0]?.mistakes <= 1) ? await compound(word) : null;
    if (made) {
      const result = await translated(made.word, learn, budget, { typed: text });
      if (!result.failed) return result;
    }
    return { unknown: text, near: suggestions(near), parts: made?.parts ?? [] };
  }

  const settle = (text, found, learn, budget) => (found.rows.length ? fromEntries(text, found, learn, budget) : unknown(text, learn, budget));
  /** The entry that all these texts are forms of ("gehen", "ging", "gegangen"). */
  const commonEntry = (found) => found[0].rows.find((r) => r.tr && found.every((f) => f.rows.some((x) => x.id === r.id)));

  /** A line without a translation: a word, a phrase, forms of one word, or a list of words. */
  async function lookUp({ text, parts = [] }, learn, budget) {
    const [whole, ...each] = await Promise.all([text, ...parts].map((s) => entries(s)));
    // "klein, aber fein" is an entry, but "so, wie" are two words, although there is also an entry "so wie".
    const [best] = whole.rows;
    const listFirst = best?.key === dictionaryKey(text) && text.includes(',') && !/[,—–]/.test(best.lemma);
    if ((best && !listFirst) || !parts.length) return settle(text, whole, learn, budget);
    const one = commonEntry(each);
    if (one) return fromEntries(parts[0], { rows: [one], likely: [one] }, learn, budget);
    const known = each.filter((e) => e.rows.length).length;
    const longest = Math.max(...parts.map((s) => s.split(/\s+/).length));
    const isList = longest <= 3 && (known === parts.length || (parts.length > 2 ? known >= parts.length / 2 : known > 0 && longest === 1));
    return isList ? Promise.all(parts.map((s, i) => settle(s, each[i], learn, budget))) : settle(text, whole, learn, budget);
  }

  /** The user's own pair, completed with article, transcription and recording. */
  async function own({ word, translation, example = '' }, budget = { near: 0 }) {
    const [row, back] = await Promise.all([exactEntry(word, translation), langOf(translation) === 'de' ? exactEntry(translation, word) : null]);
    // The headword also corrects capital letters and spelling ("strasse"), but never an article that the user typed.
    let meaning = translation;
    if (back && (back.lemma.includes(',') || !translation.includes(','))) meaning = asOne(headword(back, translation));
    else if (row && isOneTranslation(row, translation)) meaning = asOne(translation); // "мал, да удал"
    const card = { word: row ? headword(row, word) : word, translation: meaning, example, ...sound(row), enriched: true };
    const bare = stripArticle(word);
    if (row || /\s/.test(bare)) return card;
    const known = (await entries(word)).rows.length > 0;
    if (!known && bare === word && langOf(word) === 'de') {
      const made = await compound(word); // "Einführungsseminar" → das Einführungsseminar
      if (made && dictionaryKey(stripArticle(made.word)) === dictionaryKey(word)) return { ...card, word: made.word };
    }
    if (budget.near <= 0) return card;
    const right = bare !== word && (await exactEntry(bare, translation)); // "der Haus"
    if (right) return { ...card, typo: headword(right) };
    if (known) return card;
    budget.near--;
    const [near] = await similar(readings(word).at(-1).keys[0], langOf(word));
    return near && near.mistakes <= (bare.length > 7 ? 2 : 1) ? { ...card, typo: headword(near.row) } : card;
  }

  async function pair(item, learn, budget) {
    if (item.parts) {
      const [whole, ...each] = await Promise.all([item.line, ...item.parts].map((s) => entries(s)));
      if (whole.rows[0]?.tr) return fromEntries(item.line, whole, learn, budget); // "поживём — увидим"
      const one = commonEntry(each);
      if (one) return fromEntries(item.parts[0], { rows: [one], likely: [one] }, learn, budget);
    }
    return own(orient(item, learn), budget);
  }

  return {
    /**
     * Reads the lines of a message for somebody who learns `learn`. Without `auto` only the user's own pairs are used.
     *   cards    ready for db.addCards, with notes for the reply:
     *            `machine` translated by machine; `from` typed in this other form; `ids` entries with other meanings;
     *            `typo` the word that was probably meant (only in the user's own pairs); `strange` words of a phrase
     *            that the dictionary doesn't know
     *   unknown  [{ text, near, parts }] words that aren't in the dictionary: similar entries, halves of a compound
     *   failed   texts that couldn't be translated; `skipped`: texts left out because of `auto`
     */
    async read(lines, learn, { auto = true } = {}) {
      const budget = { machine: MAX_MACHINE, near: MAX_NEAR };
      const results = await Promise.all(
        readLines(lines).map((item) => {
          if (item.text === undefined) return pair(item, learn, budget);
          return auto ? lookUp(item, learn, budget) : { skipped: item.text };
        }),
      );
      const cards = new Map(); // two lines about one word ("Bank - банк", "Bank - скамейка") make one card
      const out = { unknown: [], failed: [], skipped: [] };
      for (const r of results.flat()) {
        if (r.unknown) out.unknown.push({ text: r.unknown, near: r.near, parts: r.parts });
        else if (r.failed) out.failed.push(r.failed);
        else if (r.skipped) out.skipped.push(r.skipped);
        else {
          const key = r.word.toLowerCase();
          const before = cards.get(key);
          if (!before) cards.set(key, r);
          else {
            if (!before.translation.toLowerCase().includes(r.translation.toLowerCase())) before.translation += `; ${r.translation}`;
            before.example ||= r.example;
          }
        }
      }
      return { cards: [...cards.values()], ...out };
    },

    /** Completes one pair that the user wrote or changed. */
    complete: (item) => own(item),

    /** Article, transcription and recording for saved cards: [{ id, word, phonetic, audio_url }]. */
    enrich: (cards) =>
      Promise.all(
        cards.map(async (c) => {
          const { word, phonetic, audio_url } = await own(c);
          return { id: c.id, word, phonetic, audio_url };
        }),
      ),

    /** Other ways to fill a card. `ids`: the entries it could be about; without them its word is looked up again. */
    async options(card, ids = []) {
      const learn = langOf(card.word);
      const rows = ids.length ? await db.entriesById(ids) : [];
      if (rows.length) return choices(rows, learn, card);
      const word = await entries(card.word);
      if (word.likely.length) return choices(word.likely, learn, card);
      return choices((await entries(card.translation.split(BETWEEN_VARIANTS)[0])).likely, learn, card);
    },

    /** The card for option `n` of an entry (0: the usual one), or null. */
    async choose(id, n, learn) {
      const [row] = await db.entriesById([id]);
      const card = row?.tr ? await draft(row, learn, { n }) : null;
      return card && { ...card, enriched: true };
    },

    /** A machine translation because the user asked for it: a card, or null if the service has no answer. */
    async translate(text, learn) {
      const card = await translated(text, learn, { machine: 1 });
      return card.failed ? null : card;
    },
  };
}
