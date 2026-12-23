// Step 2 of the dictionary build: merges the sources into the rows of public.dictionary (see README.md).
//
//   node --max-old-space-size=6000 build.mjs de WORK_DIR OPENRUSSIAN_DIR [OUT_DIR]
//   node --max-old-space-size=6000 build.mjs ru WORK_DIR OPENRUSSIAN_DIR [OUT_DIR]
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { cardTranslation, dictionaryKeys, rankRows } from '../../src/words.js';
import { exportRows } from './export.mjs';
import { merge } from './merge.mjs';
import { applyArticles, applyReviewed, carryArticles, readArticles, readReviewed, removedKeys } from './review.mjs';
import {
  addPhrasePairs,
  addProposedForms,
  balanceLanguages,
  dropHidingForms,
  germanRows,
  mergeAbbreviations,
  mergePhrases,
  proposeGermanForms,
  proposeJoinedForms,
  proposePhraseForms,
  proposeRussianForms,
  russianRows,
} from './rows.mjs';
import { loadSources } from './sources.mjs';

/** All rows of one language, 'de' (German words with Russian translations) or 'ru'. */
export function buildRows(s, lang) {
  const merged = merge(s);
  const german = applyReviewed(
    germanRows(merged.de, s.bases, { zipf: s.zipf.de, titles: new Set(s.germanAtRussian.keys()), letterCase: s.letterCase, readings: s.readings.de }),
    readReviewed('de'),
    'de',
    s.zipf.de,
    s.letterCase,
  );
  applyArticles(german, readArticles());
  balanceLanguages(german);
  const russian = applyReviewed(
    russianRows(merged.ru, s.openRussianForms, { zipf: s.zipf.ru, sound: s.sound, headwords: s.russianHeadwords, bases: s.bases, german: merged.de, readings: s.readings.ru }),
    readReviewed('ru'),
    'ru',
    s.zipf.ru,
  );
  carryArticles(russian, german);
  let rows = mergePhrases(lang === 'ru' ? russian : german);
  addPhrasePairs(rows, lang === 'ru' ? german : russian, lang, removedKeys(readReviewed(lang), lang));
  if (lang === 'ru') proposeRussianForms(rows, s.openRussianForms, s.moreRussianForms, s.zipf.ru);
  else {
    dropHidingForms(rows, s.readings.de);
    proposeGermanForms(rows, s.zipf.de);
  }
  proposePhraseForms(rows);
  proposeJoinedForms(rows);
  rows = mergeAbbreviations(rows);
  addProposedForms(rows);
  return rows;
}

/** How many of the most common words of a language (inflected forms included) the bot finds with a translation. */
export function coverage(rows, lang, words, sizes = [1000, 5000, 10000, 20000]) {
  const index = new Map();
  for (const r of rows) for (const w of new Set([r.key, ...r.forms])) index.has(w) ? index.get(w).push(r) : index.set(w, [r]);
  const found = (w) => {
    const list = [...new Set(dictionaryKeys(w, lang).flatMap((k) => index.get(k) ?? []))];
    return Boolean(list.length && cardTranslation(rankRows(list, w, lang)[0]));
  };
  return sizes.map((n) => {
    const part = words.slice(0, n);
    return `${part.filter(found).length} of the first ${part.length}`;
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [, , lang, work, openRussian, out] = process.argv;
  if (!/^(?:de|ru)$/.test(lang ?? '') || !work || !openRussian) {
    console.error('Usage: node --max-old-space-size=6000 build.mjs de|ru WORK_DIR OPENRUSSIAN_DIR [OUT_DIR]');
    process.exit(1);
  }
  const rows = buildRows(loadSources(work, openRussian), lang);
  const words = Object.entries(JSON.parse(readFileSync(`${work}/words.${lang}.json`, 'utf8')))
    .filter(([w]) => (lang === 'ru' ? /^[а-яё][а-яё-]+$/ : /^\p{L}[\p{L}-]+$/u).test(w))
    .sort((a, b) => b[1] - a[1])
    .map(([w]) => w);
  console.log(`${lang}: ${rows.length} entries, ${rows.filter((r) => r.tr).length} translated, ${rows.reduce((n, r) => n + r.forms.length, 0)} forms`);
  console.log(`${lang}: found with a translation: ${coverage(rows, lang, words).join(', ')} words`);
  if (out) console.log(`${lang}: ${exportRows(rows, lang, out)} files written to ${out}`);
}
