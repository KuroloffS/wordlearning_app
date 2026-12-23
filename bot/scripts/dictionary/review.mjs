// Applies the hand-checked translations (reviewed.de.txt, reviewed.ru.txt) and articles (articles.de.txt) to the
// dictionary rows.
import { readFileSync } from 'node:fs';
import { stripArticle } from '../../src/translate.js';
import { headword, splitMeanings, withoutPunctuation } from '../../src/words.js';
import { GERMAN_FORMS, RUSSIAN_FORMS } from './known-forms.mjs';
import { keyOf, takeApart, weigh } from './rows.mjs';

const KNOWN_FORMS = { de: GERMAN_FORMS, ru: RUSSIAN_FORMS };
const plain = (w) => withoutPunctuation(w.toLowerCase()).replace(/\s*[!?]+$/, '');
const isUpper = (w) => /^\p{Lu}/u.test(w);

/** "a, b; c | d" → { tr: 'a, b; c; d', main: 2 }; "klein\, aber fein" is one translation. */
export function parseMeanings(text) {
  const [card, rest = ''] = text.replace(/\\,\s*/g, ',\u00a0').split('|').map((x) => x.trim());
  const split = (x) => x.split(';').map((m) => m.trim()).filter(Boolean);
  return { tr: [...split(card), ...split(rest)].join('; '), main: split(card).length };
}

export function parseReviewed(text) {
  const out = [];
  for (const raw of text.split('\n')) {
    const line = raw.replace(/^#.*$/, '').trim();
    if (!line) continue;
    const m = line.match(/^(?:([vo]):)?(.+?) = (.*?)(?:\s+([!?]))?$/);
    if (!m) throw new Error(`Cannot read the line "${line}"`);
    const [, cls = '', head, value, place = ''] = m;
    out.push({ cls, head: head.trim(), remove: value.trim() === '-', first: place === '!', last: place === '?', ...parseMeanings(value.trim()) });
  }
  return out;
}

/** Search keys of the entries that a list removes. */
export const removedKeys = (text, lang) => new Set(parseReviewed(text).filter((e) => e.remove).map((e) => keyOf(e.head, lang)));

/**
 * Changes `rows` in place and returns the new list. Words that are missing are added; `zipf` tells how common they are,
 * `letterCase` how often as a noun: most of the time "grünen" is a form of grün and not the party "die Grünen".
 */
export function applyReviewed(rows, text, lang, zipf, letterCase = () => [0, 0]) {
  const frequency = (lemma, noun) => {
    const [capital, small] = lemma.includes(' ') ? [0, 0] : letterCase(keyOf(lemma, lang));
    return capital + small ? Math.max(0, zipf(lemma) + 2 * Math.log10(((noun ? capital : small) + 0.3) / (capital + small + 0.6))) : zipf(lemma);
  };
  const index = new Map();
  const id = (article, lemma) => `${article}|${lemma}`;
  const remember = (r) => {
    const k = id(r.article.split('/')[0], r.lemma);
    index.has(k) ? index.get(k).push(r) : index.set(k, [r]);
  };
  for (const r of rows) remember(r);
  const removed = new Set();
  const byKey = new Map();
  for (const r of rows) byKey.has(r.key) ? byKey.get(r.key).push(r) : byKey.set(r.key, [r]);
  let inflected; // form → rows with another dictionary form; without the forms that dropHidingForms takes away
  const usersOf = (form) => {
    if (!inflected) {
      inflected = new Map();
      for (const r of rows) for (const f of r.forms) if (f !== r.key && !r.weak?.has(f)) inflected.has(f) ? inflected.get(f).push(r) : inflected.set(f, [r]);
    }
    return inflected.get(form) ?? [];
  };
  const list = parseReviewed(text);
  const heads = new Set(list.map((e) => e.head));
  for (const e of list) {
    // Some entries have the article in their name: "die ganze Zeit", "das Eis brechen".
    const phrase = lang === 'ru' || (byKey.get(keyOf(e.head, lang)) ?? []).some((r) => r.lemma === e.head);
    const { article, lemma, forms } = phrase ? { article: '', lemma: e.head, forms: [] } : takeApart(e.head);
    const key = keyOf(lemma, lang);
    let found = (index.get(id(article, lemma)) ?? []).filter((r) => !e.cls || (e.cls === 'v') === (r.cls === 'v'));
    // An entry whose usual article differs from the first one listed ("der Meter" for "das/der Meter") or that has none.
    if (!found.length && article) found = (byKey.get(key) ?? []).filter((r) => r.lemma === lemma && (r.article ? r.article.split('/').includes(article) : r.cls === 'n' || /^\p{Lu}{2}/u.test(lemma)));
    // "ТВ" corrects the entry "тв" and "в чём дело?" the entry without the mark, unless the list has a line for that, too
    // ("Вена", "вена") or puts the word after look-alikes ("Горький ?" is not "горький").
    if (!found.length && !article && !e.remove && !e.last) found = (byKey.get(key) ?? []).filter((r) => !r.article && !r.checked && !heads.has(r.lemma) && plain(r.lemma) === plain(lemma) && !removed.has(r));
    // A wrong article: "die gelber Tee".
    if (!found.length && !article && e.remove) found = (byKey.get(keyOf(stripArticle(e.head), lang)) ?? []).filter((r) => headword(r) === e.head);
    let row = found.sort((a, b) => b.weight - a.weight)[0];
    if (e.remove) {
      for (const r of found) if (!article || r.article.split('/')[0] === article) removed.add(r);
      continue;
    }
    if (!row || removed.has(row)) {
      // An entry of the same kind, or the one this line replaces ("der Napoleon = -", then "Napoleon = …").
      const like = row ?? (byKey.get(key) ?? []).find((r) => (r.cls === 'n') === Boolean(article) || (removed.has(r) && r.lemma === lemma));
      row = { lang, key, lemma, article, cls: article ? 'n' : e.cls || (/^sich \S+$/.test(lemma) ? 'v' : 'o'), ipa: like?.ipa ?? '', audio: like?.audio ?? '', tr: '', main: 1, weight: like?.weight ?? 0, forms: [...(like?.forms ?? KNOWN_FORMS[lang][lemma]?.split(' ') ?? forms)], weak: like?.weak };
      rows.push(row);
      remember(row); // a later line about the same word replaces this one
      byKey.has(key) ? byKey.get(key).push(row) : byKey.set(key, [row]);
    } else if (article && row.article.split('/')[0] !== article) row.article = [article, ...row.article.split('/').filter((a) => a && a !== article)].join('/');
    Object.assign(row, { lemma, tr: e.tr, main: e.main, checked: true, first: false });
    if (article) row.cls = 'n';
    if (!row.weight) row.weight = weigh(1.5, frequency(lemma, row.cls === 'n')); // the dictionaries had no translation
    if (e.first) {
      row.first = true;
      // First when it is typed the way it is written: "Fest" is das Fest, "fest" and "festen" stay the adjective; "fernsehen"
      // is the verb, "Fernsehen" das Fernsehen. The factors follow rankRows in src/words.js, where the capital letter counts
      // and an inflected form counts less: "Stand" is der Stand, "stand" a form of stehen.
      const noun = row.cls === 'n';
      const gap = (r, form) => (lang !== 'de' ? 8 : noun === (r.cls === 'n') ? 2 : noun ? (form ? 1 : 0.7) : form || isUpper(lemma) ? 8 : 0.1);
      const top = Math.max(0, ...byKey.get(key).map((r) => (r === row ? 0 : r.weight * gap(r))), ...usersOf(key).map((r) => r.weight * 0.15 * gap(r, true)));
      row.weight = Math.max(row.weight, Number(top.toPrecision(3)));
    } else if (e.last) row.weight = Number((row.weight * 0.01).toPrecision(3));
  }
  return rows.filter((r) => !removed.has(r));
}

/** Keeps the standard articles of the nouns in `text` ("der Bereich, das/der Modem") and of their compounds. */
export function applyArticles(rows, text) {
  const standard = new Map();
  for (const noun of text.replace(/^#.*$/gm, '').split(/[,\n]/).map((x) => x.trim()).filter(Boolean)) {
    const [, articles, lemma] = noun.match(/^((?:der|die|das)(?:\/(?:der|die|das))*) (.+)$/);
    standard.set(lemma.toLowerCase(), articles.split('/'));
  }
  for (const r of rows) {
    if (r.cls !== 'n' || !r.article.includes('/')) continue;
    const word = r.lemma.toLowerCase();
    let end = word;
    for (let i = 1; !standard.has(end) && i <= word.length - 5; i++) end = word.slice(i);
    const articles = standard.get(end);
    if (articles?.every((a) => r.article.split('/').includes(a))) r.article = articles.join('/');
  }
}

/**
 * "километр" is der Kilometer, although some source says "das": in Russian entries (`rows`) a noun gets the first article of
 * its German entry (`german`). Only if it has one entry: "der See" and "die See" are two words. And not in place of "die",
 * which may be the plural, nor for nouns like "der Bekannte".
 */
export function carryArticles(rows, german) {
  const usual = new Map(); // noun → article, '' if there are several
  for (const r of german) if (r.cls === 'n' && r.article) usual.set(r.lemma, usual.has(r.lemma) ? '' : r.article.split('/')[0]);
  const corrected = (word) => {
    const [, article, noun] = word.match(/^(der|das) (\p{Lu}\S*[^e\s])$/u) ?? [];
    return article && usual.get(noun) ? `${usual.get(noun)} ${noun}` : word;
  };
  for (const r of rows) {
    if (r.checked || !/(?:der|das) /.test(r.tr)) continue;
    const given = splitMeanings(r.tr);
    const seen = new Set(given.flat());
    const list = given.map((words) => words.map((w) => (corrected(w) === w ? w : seen.has(corrected(w)) ? '' : (seen.add(corrected(w)), corrected(w)))).filter(Boolean));
    r.main = list.slice(0, r.main).filter((words) => words.length).length;
    r.tr = list.filter((words) => words.length).map((words) => words.join(', ')).join('; ');
  }
}

export const readReviewed = (lang) => readFileSync(new URL(`./reviewed.${lang}.txt`, import.meta.url), 'utf8');
export const readArticles = () => readFileSync(new URL('./articles.de.txt', import.meta.url), 'utf8');
