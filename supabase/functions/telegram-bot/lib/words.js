// GENERATED from bot/src/words.js by bot/scripts/build-edge.mjs — edit the source file, then run `npm run build:edge` in bot/.
// The bot's own German ↔ Russian dictionary (table public.dictionary, built by scripts/dictionary).
// Pure helpers: taking apart what people send, what to search for, which entry they mean, what goes on the card.
// library.js does the lookups.
import { BETWEEN_VARIANTS, parseBulk } from './srs.js';
import { langOf, splitArticle, stripArticle } from './translate.js';

/** What people leave out of phrases or type differently: "klein, aber fein", "sowohl … als auch", "поживём — увидим", «ИЛИ». */
const PUNCTUATION = /,(?=\s|$)|…|\.{3}|["„“”«»]|(?<=\s)[—–-](?=\s)/g;
export const withoutPunctuation = (s) => s.replace(PUNCTUATION, ' ').replace(/\s+/g, ' ').trim();

/**
 * Search key of the dictionary table: small letters, one kind of apostrophe, no punctuation between words, no "!" or "?"
 * at the end, for Russian also е for ё.
 */
export function dictionaryKey(word, lang = langOf(word)) {
  const w = withoutPunctuation(
    String(word ?? '')
      .normalize('NFC')
      .replace(/[\u0300\u0301]/g, '') // stress marks
      .replace(/[’‘ʼ`´]/g, "'"),
  )
    .replace(/(?<=\S)\s*[!?]+$/, '')
    .toLowerCase();
  return lang === 'ru' ? w.replace(/ё/g, 'е') : w;
}

/**
 * Keys to search for: the word itself, then other spellings of it — "Strasse"/"grosses" (Swiss, no ß on the
 * keyboard), "Schloß" (before 1996) and "schoen"/"Maedchen" (no umlauts on the keyboard).
 */
export function dictionaryKeys(word, lang = langOf(word)) {
  const key = dictionaryKey(word, lang);
  if (lang !== 'de') return [key];
  const umlauts = key.replace(/ae/g, 'ä').replace(/oe/g, 'ö').replace(/(?<![aeq])ue/g, 'ü');
  return [...new Set([key, umlauts].flatMap((k) => [k, k.replace(/ss/g, 'ß'), k.replace(/ß/g, 'ss')]))];
}

/** A search key without spaces, hyphens and apostrophes: the same for "wie gehts" and "wie geht's", "кто то" and "кто-то". */
export const joined = (key) => key.replace(/[\s'-]+/g, '');

const PREPOSITION = /^(?:ab|an|auf|aus|bei|durch|für|gegen|hinter|in|mit|nach|neben|ohne|über|um|unter|von|vor|zu|в|во|на|с|со|к|ко|о|об|у|за|из|по|от|до|для|при|под|над|без|про) /;

/**
 * Is `row` the word or phrase with this search key, only with other spaces, hyphens or apostrophes: "U Bahn", "ни кто",
 * "auf garkeinen fall"? But "mit Gefühl" isn't das Mitgefühl, "на то" isn't НАТО and "не мой" isn't немой.
 */
export function isRespelled(row, key) {
  if (joined(row.key) !== row.key) return true; // it was found, and only such entries are listed in a joined spelling
  return row.key === joined(key) && !key.startsWith('не ') && !(PREPOSITION.test(key) && /\p{Lu}/u.test(row.lemma));
}

// ---------- which entry is meant ----------

const isUpper = (s) => /^\p{Lu}/u.test(s);

/** "Bekannter" is what "der Bekannte" is called without "der": as good a dictionary form as "Bekannte". */
const withoutThe = (row, typed) => row.cls === 'n' && row.article.startsWith('der') && typed === `${row.lemma}r`;

/** How likely the typed text means this entry. `infinitive`: a verb with the same dictionary form is among the rows. */
function fit(row, typed, article, keys, infinitive) {
  let score = Math.max(row.weight, 0.001); // entries without a translation come last
  if (!keys.includes(row.key) && !withoutThe(row, typed)) score *= 0.15; // an inflected form
  if (row.key !== keys[0] && !(row.matched ?? row.forms ?? []).includes(keys[0])) score *= 0.5; // another spelling
  if (row.lang === 'de') {
    if (article) score *= row.cls !== 'n' ? 0.1 : row.article.split('/').includes(article) ? 10 : 1;
    // Nouns have a capital letter, but phones capitalise the first word of a message anyway ("Laufen").
    else if (row.cls === 'n') score *= !isUpper(typed) ? 0.4 : infinitive && row.article === 'das' ? 1.6 : 2;
  } else if (row.lemma.toLowerCase() === typed.toLowerCase()) score *= 3; // "все" and "всё" share a key
  return score;
}

/**
 * Sorts dictionary rows, the most likely entry for the typed text first. A row says which keys it `matched`
 * (from the database) or carries all its `forms`. `share`: leave out rows that are less than this likely compared
 * with the first one.
 */
export function rankRows(rows, text, lang = langOf(text), share = 0) {
  const { article, rest } = lang === 'de' ? splitArticle(text) : { article: '', rest: String(text).trim() };
  const keys = dictionaryKeys(rest, lang);
  const infinitive = rows.some((r) => r.cls === 'v' && r.key === keys[0]);
  const scored = rows.map((row) => ({ row, score: fit(row, rest, article, keys, infinitive) })).sort((a, b) => b.score - a.score);
  if (lang === 'de' && !article && !isUpper(rest)) {
    // "weg", "arm" and "deutsch" are words of their own: they come before "der Weg", even if that is more frequent.
    const noun = scored.find((x) => x.row.cls === 'n');
    const small = scored.find((x) => x.row.key === keys[0] && x.row.cls !== 'n' && !isUpper(x.row.lemma));
    if (noun && small && noun.score > small.score && noun.score < small.score * 5) {
      [noun.score, small.score] = [small.score, noun.score];
      scored.sort((a, b) => b.score - a.score);
    }
  }
  return scored.filter((x) => x.score >= scored[0].score * share).map((x) => x.row);
}

// ---------- what goes on the card ----------

/** Marks a text as one translation, whatever commas it has: in "klein, aber fein" the comma gets a no-break space. */
export const asOne = (text) => text.replace(/,\s+/g, ',\u00a0');
export const plainSpaces = (text) => text.replace(/\u00a0/g, ' ');

/** "банк; скамейка, скамья, лавка" → [['банк'], ['скамейка', 'скамья', 'лавка']] */
export const splitMeanings = (tr) =>
  String(tr ?? '')
    .split(';')
    .map((m) => m.split(/,(?!\u00a0)/).map((w) => w.trim()).filter(Boolean))
    .filter((m) => m.length);

/** The same as one list of words the way they stand on a card. */
export const wordsOf = (row) => splitMeanings(row.tr).flat().map(plainSpaces);

/** What goes on the card: the main meanings with at most two words each, "банк; скамейка, скамья". */
export const cardTranslation = (row) =>
  splitMeanings(row.tr)
    .slice(0, Math.max(1, row.main ?? 1))
    .map((m) => m.slice(0, 2).join(', '))
    .join('; ');

/** "das Haus"; with two possible articles ("der/das Blog") the typed one, else the usual one. */
export function headword(row, typed = '') {
  const articles = (row.article ?? '').split('/');
  const { article } = splitArticle(typed);
  return articles[0] ? `${articles.includes(article) ? article : articles[0]} ${row.lemma}` : row.lemma;
}

/** Does the entry have (one of) these translations? "лента" → das Band, "группа" → die Band. */
export function agrees(row, translation) {
  const bare = (w) => joined(dictionaryKey(stripArticle(w)));
  const words = new Set(splitMeanings(row.tr).flat().map(bare));
  const text = String(translation ?? '');
  return [text, ...text.split(BETWEEN_VARIANTS)].some((w) => words.has(bare(w)));
}

/** Does the entry have this text with a comma as one translation, "мал, да удал"? */
export const isOneTranslation = (row, text) => splitMeanings(row.tr).flat().some((w) => w.includes('\u00a0') && dictionaryKey(w) === dictionaryKey(text));

/** "7e/De-Haus.ogg" → the MP3 version of the recording on Wikimedia Commons (Telegram can't play Ogg Vorbis files). */
export function audioUrl(audio) {
  const [, folder, name] = String(audio ?? '').match(/^([0-9a-f]{2})\/(.+)$/) ?? [];
  if (!name) return '';
  const file = encodeURIComponent(name);
  const path = /\.mp3$/i.test(name) ? `${folder[0]}/${folder}/${file}` : `transcoded/${folder[0]}/${folder}/${file}/${file}.mp3`;
  const url = `https://upload.wikimedia.org/wikipedia/commons/${path}`;
  return url.length <= 500 ? url : '';
}

// ---------- what to search for ----------

const GENDER = { m: 'der', f: 'die', n: 'das' };

/** Drops what word lists add to a word: "warten (auf + Akk.)", "das Haus, -¨er", "etw. machen", "Lehrer/in", "Haus!". */
function withoutExtras(text, lang) {
  let s = text.replace(/\s*\([^()]*\)|\s*\[[^\]]*\]/g, ' ').replace(/\s*\+\s*\p{L}+\.?/gu, ' ');
  if (lang === 'de') {
    s = s
      .replace(/^(?:der|die|das)(?:\s*\/\s*(?:der|die|das))+\s+/i, '') // der/die Angestellte
      .replace(/(^|\s)(?:(?:etw|jdn|jdm|jds|jmdn|jmdm|jmds|jmd)\.?\/?)+(?=\s|$)/gi, '$1')
      .replace(/^(?:etwas|jemande[nm]|jemand)\s+(?=\S)/i, '')
      .replace(/[\s,;]+[-–¨\u0308"~=]+\s*\p{Ll}{0,4}$/u, '') // endings of the plural
      .replace(/[/:*_]-?in(?:nen)?$/i, '');
  } else {
    s = s.replace(/(^|\s)\p{L}+-(?:либо|нибудь|[лн](?!\p{L})\.?)(?=[\s,/]|$)/gu, '$1'); // что-л., кого-либо
  }
  return s.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '').replace(/\s+/g, ' ');
}

/**
 * Ways to understand a word or phrase, the most literal first. Each has the `keys` to look up, the `text` to rank
 * the entries with, and `only` if just nouns ('n') or verbs ('v') make sense.
 */
export function readings(text, lang = langOf(text)) {
  const out = [];
  const add = (s, only = '') => {
    const { rest } = lang === 'de' ? splitArticle(s) : { rest: s };
    // Some entries begin with an article themselves: "das heißt", "die Nase voll haben".
    for (const words of new Set([s, rest])) {
      const keys = dictionaryKeys(words, lang);
      if (keys[0] && !out.some((r) => r.keys[0] === keys[0] && r.only === only && r.text === s)) out.push({ text: s, keys, only });
    }
  };
  let typed = String(text ?? '').trim();
  add(typed);
  const numbered = typed.match(/^\d{1,3}[.)]\s*(\p{L}.*)$/su); // "1. Haus" from a list, but "1. Mai" has an entry
  if (numbered) {
    typed = numbered[1];
    add(typed);
  }
  if (lang === 'de') {
    const last = typed.match(/^(.*\p{L})[\s,(]+(der|die|das|[mfn](?=[.)]*$))[.)]*$/iu); // "Haus, das", "Haus (n)"
    if (last) {
      typed = `${GENDER[last[2]] ?? last[2].toLowerCase()} ${stripArticle(last[1])}`;
      add(typed);
    }
  }
  const plain = withoutExtras(typed, lang);
  add(plain);
  if (lang === 'de') {
    const noun = plain.match(/^(?:eine?|eine[nmrs]|de[nms])\s+(\S.*)$/i); // ein Haus, den Hund
    if (noun) add(noun[1], 'n');
    const verb = plain.match(/^(?:um\s+)?zu\s+(\S+)$/i); // zu gehen
    if (verb) add(verb[1], 'v');
  }
  return out;
}

/** The verb of a reflexive phrase as it stands in a text: "sich freuen", "freut sich", "freue mich"; '' if it isn't one. */
export function reflexiveVerb(text) {
  const m = String(text ?? '').trim().match(/^(?:(mich|dich|sich|uns|euch)\s+(\p{L}+)|(\p{L}+)\s+(mich|dich|sich|uns|euch))$/iu);
  if (!m) return '';
  const verb = m[2] ?? m[3];
  const ending = { mich: /e$/, dich: /st$/, sich: /./, uns: /n$/, euch: /t$/ }[(m[1] ?? m[4]).toLowerCase()];
  return ending.test(verb.toLowerCase()) ? verb : '';
}

// ---------- words that aren't in the dictionary ----------

const LETTERS = { de: 'abcdefghijklmnopqrstuvwxyzäöüß', ru: 'абвгдежзийклмнопрстуфхцчшщъыьэюя' };
// Letters that are easily confused, because they sound alike or need an extra key on the keyboard.
const ALIKE = ['aä', 'oö', 'uü', 'eä', 'yü', 'iy', 'dt', 'bp', 'gk', 'ck', 'fv', 'vw', 'sz', 'ао', 'еи', 'ея', 'иы', 'еэ', 'дт', 'бп', 'гк', 'гв', 'вф', 'зс', 'жш', 'щш', 'ьъ'];
const alike = new Map([...ALIKE.join('')].map((c) => [c, new Set(ALIKE.filter((p) => p.includes(c)).join(''))]));

/** Are these two letters easily confused? */
export const soundsLike = (a, b) => a === b || Boolean(alike.get(a)?.has(b));

/** Russian spellings that sound the same: unstressed vowels ("малако" → "молоко") and the last consonant ("превед" → "привет"). */
function soundAlikes(key) {
  const VOWELS = { а: ['а', 'о'], о: ['о', 'а'], е: ['е', 'и'], и: ['и', 'е'] };
  const LAST = { б: ['б', 'п'], п: ['п', 'б'], в: ['в', 'ф'], ф: ['ф', 'в'], г: ['г', 'к'], к: ['к', 'г'], д: ['д', 'т'], т: ['т', 'д'], ж: ['ж', 'ш'], ш: ['ш', 'ж'], з: ['з', 'с'], с: ['с', 'з'] };
  let out = [''];
  [...key].forEach((c, i) => {
    const letters = (i === key.length - 1 && LAST[c]) || (out.length < 64 && VOWELS[c]) || [c];
    out = out.flatMap((w) => letters.map((x) => w + x));
  });
  return out;
}

/** Spellings that are one typing mistake away (a letter missing, too many, wrong, or two letters swapped) or sound the same. */
export function nearKeys(key, lang) {
  const out = new Set(lang === 'ru' ? soundAlikes(key) : []);
  // "regelässig" is one letter away from "regelmässig", but the dictionary writes "regelmäßig".
  for (const k of new Set([key, key.replace(/ss/g, 'ß'), key.replace(/ß/g, 'ss')])) {
    for (let i = 0; i <= k.length; i++) {
      const before = k.slice(0, i);
      const after = k.slice(i);
      if (after) out.add(before + after.slice(1));
      if (after.length > 1) out.add(before + after[1] + after[0] + after.slice(2));
      for (const c of LETTERS[lang]) {
        out.add(before + c + after);
        if (after) out.add(before + c + after.slice(1));
      }
    }
  }
  out.delete(key);
  return [...out];
}

/**
 * Number of typing mistakes between two words. A swap of neighbours counts as one, a letter that is easily confused
 * with the right one as half, ss for ß as none.
 */
export function typos(one, other) {
  const [a, b] = [one, other].map((w) => w.replace(/ß/g, 'ss'));
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...new Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const wrong = a[i - 1] === b[j - 1] ? 0 : alike.get(a[i - 1])?.has(b[j - 1]) ? 0.5 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + wrong);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

const LINKS = ['s', 'es', 'n', 'en', 'nen', 'er', 'e', 'ens', 'ns'];

/**
 * Possible halves of a German compound, the longest second half first: "austauschprogramm" →
 * { last: 'programm', firsts: ['austausch', …] }. `firsts` are the first half as it stands, without a linking letter
 * ("Einführung-s-seminar") and with a missing ending ("Schul-", "Fahr-"). `at`: where the second half begins.
 */
export function compoundSplits(word) {
  const key = dictionaryKey(word, 'de');
  const out = [];
  for (let i = 3; i <= key.length - 4; i++) {
    if (key[i] === '-') continue;
    const first = key.slice(0, i).replace(/-$/, '');
    if (first.length < 3) continue;
    const stems = LINKS.filter((x) => first.endsWith(x) && first.length - x.length >= 3).map((x) => first.slice(0, -x.length));
    out.push({ at: i, last: key.slice(i), firsts: [...new Set([first, ...stems, `${first}e`, `${first}en`, `${first}n`])] });
  }
  return out;
}

// ---------- what people send ----------

/** A line that could be a word, phrase or short sentence to look up. */
export function looksLikeWord(line) {
  return line.length <= 100 && line.split(/\s+/).length <= 12 && /\p{L}/u.test(line) && !/https?:\/\//i.test(line);
}

/** "Haus (дом)" → ['Haus', 'дом']: the pieces of a line in German and Russian letters. */
function scriptRuns(text) {
  const pieces = text.match(/\p{Script=Cyrillic}[^\p{Script=Latin}]*|\p{Script=Latin}[^\p{Script=Cyrillic}]*/gu) ?? [];
  return pieces.map((p) => {
    const s = p.replace(/[\s,;:=|/([«„–—-]+$/u, '');
    return s.includes(')') && !s.includes('(') ? s.replace(/\)/g, '').trim() : s;
  });
}

/**
 * Understands one line of a message:
 *   { text }                         a word or phrase to look up ("Haus", "Ich habe keine Zeit")
 *   { text, parts }                  the same, but it may also be a list ("Haus, Katze") or forms of one word
 *   { word, translation, example }   the user's own pair ("Haus - дом", "Haus дом"); `parts` and `line` if both sides are
 *                                    in the same language ("gehen - ging - gegangen", "поживём — увидим")
 *   null                             nothing to learn here
 */
export function readLine(line) {
  const text = line
    .trim()
    .replace(/^[-–—•*·▪●○►✓✅☑]+\s+/u, '')
    .replace(/^(?:"([^"]+)"|«([^»]+)»|„([^“”]+)[“”]|“([^”]+)”)$/u, '$1$2$3$4')
    .trim();
  if (!/\p{L}/u.test(text)) return null;
  const separated = /\t| [—–-] |=/.test(text); // unlike commas, these always stand between a word and its translation
  const [pair] = separated ? parseBulk(text) : [];
  const mixed = /\p{Script=Cyrillic}/u.test(text) && /\p{Script=Latin}/u.test(text);
  if (mixed && !/^\p{Lu}+-\p{Script=Cyrillic}+$/u.test(text)) {
    if (pair && langOf(pair.word) !== langOf(pair.translation)) return pair;
    const runs = scriptRuns(text);
    if (runs.length === 2 || runs.length === 3) return { word: runs[0], translation: runs[1], example: runs[2] ?? '' };
  }
  if (pair) return { ...pair, line: text, parts: [pair.word, pair.translation, pair.example].filter(Boolean) };
  if (!looksLikeWord(text)) return null;
  const parts = /^(?:der|die|das)\s*\//i.test(text)
    ? []
    : text
        .split(/[,;]|(?<=\p{L}{3})\/(?=\p{L}{3})/u)
        .map((s) => s.trim())
        .filter((s) => /^[^-–¨~]*\p{L}/u.test(s)); // "das Haus, -er": the ending isn't a word
  return parts.length > 1 ? { text, parts } : { text };
}

/** All lines of a message; the numbers of a numbered list are dropped. */
export function readLines(lines) {
  const NUMBER = /^\s*\d{1,3}[.)]\s+/;
  const numbered = lines.filter((l) => NUMBER.test(l)).length > 1;
  return lines.map((l) => readLine(numbered ? l.replace(NUMBER, '') : l)).filter(Boolean);
}
