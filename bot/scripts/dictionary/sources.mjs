// Loads everything the dictionary is made of.
import { readFileSync } from 'node:fs';
import { readFrequencies } from './frequencies.mjs';
import { ARTICLES } from './known-forms.mjs';
import { russianKey, wordClass } from './merge.mjs';
import { readOpenRussian } from './openrussian.mjs';

/**
 * @param {string} work folder with the results of extract.mjs, frequencies.py and lemmas.py
 * @param {string} openRussianDir a clone of github.com/Badestrand/russian-dictionary
 */
export function loadSources(work, openRussianDir) {
  const lines = (name) => readFileSync(`${work}/${name}.jsonl`, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const german = new Map(); // title → entries
  const bases = new Map(); // inflected form or old spelling → dictionary forms
  for (const o of lines('german')) {
    if (ARTICLES.has(o.t)) for (const e of o.entries) if (wordClass(e.pos) === 'n') e.article = ARTICLES.get(o.t);
    if (o.entries.length) german.set(o.t, o.entries);
    if (o.bases.length) bases.set(o.t, o.bases);
  }
  const russian = lines('russian');
  const openRussian = readOpenRussian(openRussianDir);
  const russianKinds = new Map();
  for (const { t, kind } of openRussian.list) {
    const key = russianKey(t);
    if (!russianKinds.has(key)) russianKinds.set(key, new Set());
    russianKinds.get(key).add(kind);
  }
  const moreRussianForms = new Map(); // key → other forms of the word that occur in texts
  for (const [word, list] of Object.entries(JSON.parse(readFileSync(`${work}/forms.ru.json`, 'utf8')))) {
    const key = russianKey(word);
    moreRussianForms.set(key, [...(moreRussianForms.get(key) ?? []), ...list]);
  }
  const readings = (lang) => {
    const list = new Map(Object.entries(JSON.parse(readFileSync(`${work}/readings.${lang}.json`, 'utf8'))));
    return (form) => (list.has(form) ? Object.entries(list.get(form)) : null);
  };
  const capitals = new Map(Object.entries(JSON.parse(readFileSync(`${work}/capitals.json`, 'utf8'))));
  return {
    german,
    bases,
    germanAtRussian: new Map(lines('german-at-russian').map((o) => [o.t, o.s])),
    russianAtRussian: russian.filter((o) => o.s.length),
    russianAtGerman: lines('russian-at-german'),
    english: lines('english'),
    openRussian: openRussian.list,
    openRussianForms: openRussian.forms,
    moreRussianForms,
    russianKinds,
    russianHeadwords: [...russian.map((o) => o.t), ...openRussian.list.map((o) => o.t)],
    russianTitles: new Set(russian.map((o) => o.t)),
    sound: new Map(russian.filter((o) => o.a || o.f).map((o) => [o.t.toLowerCase(), { ipa: o.a ?? '', audio: o.f ?? '' }])),
    letterCase: (word) => capitals.get(word) ?? [0, 0],
    readings: { de: readings('de'), ru: readings('ru') },
    zipf: { de: readFrequencies(`${work}/words.de.json`), ru: readFrequencies(`${work}/words.ru.json`) },
  };
}
