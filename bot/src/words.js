// The bot's own German ↔ Russian dictionary (table public.dictionary, built by scripts/dictionary).
// The database returns every entry that a typed word can belong to; this module picks the right one.
import { langOf, splitArticle } from './translate.js';

/** Search key of the dictionary table: lower case, for Russian also е for ё. */
export function dictionaryKey(word, lang = langOf(word)) {
  const w = String(word ?? '').normalize('NFC').replace(/[\u0300\u0301]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
  return lang === 'ru' ? w.replace(/ё/g, 'е') : w;
}

/**
 * Keys to search for: the word itself, then other spellings of it — "Strasse"/"grosses" (Swiss, no ß on the
 * keyboard) and "schoen"/"Maedchen" (no umlauts on the keyboard).
 */
export function dictionaryKeys(word, lang = langOf(word)) {
  const key = dictionaryKey(word, lang);
  if (lang !== 'de') return [key];
  const umlauts = key.replace(/ae/g, 'ä').replace(/oe/g, 'ö').replace(/(?<![aeq])ue/g, 'ü');
  return [...new Set([key, key.replace(/ss/g, 'ß'), umlauts, umlauts.replace(/ss/g, 'ß')])];
}

const isUpper = (s) => /^\p{Lu}/u.test(s);
const matches = (row, key) => row.key === key || (row.forms ?? []).includes(key);

/** How likely the typed text means this entry. `infinitive`: a verb with the same dictionary form is among the rows. */
function fit(row, typed, article, keys, infinitive) {
  let score = Math.max(row.weight, 0.001); // entries without a translation come last
  if (!keys.includes(row.key)) score *= 0.15; // an inflected form
  if (row.key !== keys[0] && row.matched !== keys[0] && !matches(row, keys[0])) score *= 0.5; // another spelling
  if (row.lang === 'de') {
    if (article) score *= row.cls !== 'n' ? 0.1 : row.article.split('/').includes(article) ? 10 : 1;
    // Nouns have a capital letter, but phones capitalise the first word of a message anyway ("Laufen").
    else if (row.cls === 'n') score *= !isUpper(typed) ? 0.4 : infinitive && row.article === 'das' ? 1.6 : 2;
  } else if (row.lemma.toLowerCase() === typed.toLowerCase()) score *= 3; // "все" and "всё" share a key
  return score;
}

/**
 * Sorts dictionary rows, the most likely entry for the typed text first. A row says which key it matched
 * (`matched`, from the database) or carries its `forms`.
 */
export function rankRows(rows, text, lang = langOf(text)) {
  const { article, rest } = lang === 'de' ? splitArticle(text) : { article: '', rest: String(text).trim() };
  const keys = dictionaryKeys(rest, lang);
  const infinitive = rows.some((r) => r.cls === 'v' && r.key === keys[0]);
  return rows
    .map((row) => ({ row, score: fit(row, rest, article, keys, infinitive) }))
    .sort((a, b) => b.score - a.score)
    .map((x) => x.row);
}

/** "банк; скамейка, скамья, лавка" → [['банк'], ['скамейка', 'скамья', 'лавка']] */
export const splitMeanings = (tr) =>
  String(tr ?? '')
    .split(';')
    .map((m) => m.split(',').map((w) => w.trim()).filter(Boolean))
    .filter((m) => m.length);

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
