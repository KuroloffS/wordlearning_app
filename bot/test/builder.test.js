// The program that makes the dictionary (scripts/dictionary): its rules and the hand-checked lists.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assignIds, commonsPath } from '../scripts/dictionary/export.mjs';
import { germanForms, russianNoun } from '../scripts/dictionary/inflect.mjs';
import { articleByRule, tidyGerman, tidyRussian, withAdjectives } from '../scripts/dictionary/merge.mjs';
import { applyArticles, applyReviewed, parseMeanings, parseReviewed, readArticles, readReviewed } from '../scripts/dictionary/review.mjs';
import { addProposedForms, decent, keyOf, mergeAbbreviations, proposeGermanForms } from '../scripts/dictionary/rows.mjs';
import { audioUrl, splitMeanings } from '../src/words.js';

const row = (article, lemma, tr, more = {}) => ({ lang: 'de', key: lemma.toLowerCase(), lemma, article, cls: article ? 'n' : 'o', ipa: '', audio: '', tr, main: 1, weight: 1, forms: [], ...more });
const seen = (rows) => rows.map((r) => `${r.article} ${r.lemma} = ${r.tr}`.trim());

test('hand-checked lines: meanings, word class, place, removal', () => {
  assert.deepEqual(parseMeanings('дуга, арка; лук | смычок; лист'), { tr: 'дуга, арка; лук; смычок; лист', main: 2 });
  assert.deepEqual(parseMeanings('дом'), { tr: 'дом', main: 1 });
  const [verb, first, last, gone] = parseReviewed('# note\n\nv:wissen = знать\ndas Gehalt = зарплата, оклад !\nder Gehalt = содержание ?\nмая = -');
  assert.deepEqual([verb.cls, verb.head, verb.tr], ['v', 'wissen', 'знать']);
  assert.deepEqual([first.first, first.last, first.tr], [true, false, 'зарплата, оклад']);
  assert.deepEqual([last.first, last.last], [false, true]);
  assert.equal(gone.remove, true);
  assert.throws(() => parseReviewed('der Laster: грузовик'), /Cannot read the line/);
});

test('hand-checked lists: every line can be read and is written in the right alphabet', () => {
  const mixed = /[a-zäöüß][а-яё]|[а-яё][a-zäöüß]/i;
  for (const lang of ['de', 'ru']) {
    const list = parseReviewed(readReviewed(lang));
    assert.ok(list.length > 2000);
    for (const e of list) {
      const what = `${e.head} = ${e.tr}`;
      assert.doesNotMatch(what, mixed);
      if (lang === 'de') assert.match(e.head, /[a-z]/i, what);
      else assert.match(e.head, /[а-яё]/i, what);
      if (e.remove) continue;
      assert.ok(e.tr && splitMeanings(e.tr).flat().every(Boolean), what);
      if (lang === 'de' && !/^(?:die CIA|das )/.test(e.head)) assert.match(e.tr, /[а-яё]/i, what);
    }
  }
});

test('hand-checked lines change, add, order and remove entries', () => {
  const rows = [
    row('der', 'Bogen', 'дуга; лук оружие', { weight: 3 }),
    row('der/das', 'Zoll', 'дюйм', { weight: 2 }),
    row('das', 'Bauer', 'крестьянин', { weight: 1 }),
    row('der', 'Bauer', 'крестьянин', { weight: 0.5 }),
    row('', 'mai', 'май'),
  ];
  const text = `der Bogen = дуга, арка; лук | смычок
der Zoll = таможня, пошлина; дюйм
der Bauer = крестьянин, фермер !
Mai = -
mai = -
drunten = внизу
drunten = внизу, там внизу
sich ärgern = сердиться, злиться`;
  const out = applyReviewed(rows, text, 'de', () => 4);
  assert.deepEqual(seen(out), [
    'der Bogen = дуга, арка; лук; смычок',
    'der/das Zoll = таможня, пошлина; дюйм',
    'das Bauer = крестьянин',
    'der Bauer = крестьянин, фермер',
    'drunten = внизу, там внизу', // the last line about a word counts, it is there only once
    'sich ärgern = сердиться, злиться',
  ]);
  assert.equal(out[0].main, 2);
  assert.ok(out[3].weight > out[2].weight); // "!"
  assert.equal(out[5].cls, 'v');
  assert.ok(out[4].weight > 0);
});

test('only the standard articles stay, for compounds, too', () => {
  const rows = [
    row('der/das', 'Bereich', 'область'),
    row('der/das', 'Arbeitsbereich', 'рабочая зона'),
    row('die/der/das', 'Butter', 'масло'),
    row('das', 'Butter', '?'), // an entry of its own is not touched
    row('das/der', 'Joghurt', 'йогурт'),
    row('der/das', 'Virus', 'вирус'), // not in the list
    row('der/das', 'Chor', 'хор'),
  ];
  applyArticles(rows, '# note, with a comma\nder Bereich, die Butter\n\nder/das Joghurt, der Chor');
  assert.deepEqual(rows.map((r) => r.article), ['der', 'der', 'die', 'das', 'der/das', 'der/das', 'der']);
  const real = [row('das/der', 'Taxi', 'такси'), row('das/der', 'Modem', 'модем'), row('der/das', 'Kilometer', 'километр')];
  applyArticles(real, readArticles());
  assert.deepEqual(real.map((r) => r.article), ['das', 'das/der', 'der']);
});

test('abbreviations: one entry, found in every spelling', () => {
  const rows = mergeAbbreviations([row('', 'z. B.', '', { weight: 1 }), row('', 'z.B.', 'напр.', { weight: 5 }), row('', 'Haus', 'дом')]);
  addProposedForms(rows);
  assert.deepEqual(seen(rows), ['z. B. = напр.', 'Haus = дом']);
  assert.equal(rows[0].weight, 5);
  assert.deepEqual(rows[0].forms, ['z.b.', 'z. b', 'z.b']);
  assert.deepEqual(rows[1].forms, []);
});

test('swear words do not translate ordinary words', () => {
  const vote = (word) => ({ word });
  assert.deepEqual(decent([vote('хлопать'), vote('трахать')], 'knallen', 'de'), [vote('хлопать')]);
  assert.deepEqual(decent([vote('трахаться')], 'ficken', 'de'), [vote('трахаться')]);
  assert.deepEqual(decent([vote('der Hintern'), vote('der Arsch')], 'зад', 'ru'), [vote('der Hintern')]);
  assert.deepEqual(decent([vote('застрахованный'), vote('сиська')], 'versichert', 'de'), [vote('застрахованный')]);
});

test('entry numbers and recordings', () => {
  assert.equal(commonsPath('de-Haus.ogg'), '7e/De-Haus.ogg');
  assert.equal(audioUrl(commonsPath('De-Haus.ogg')), 'https://upload.wikimedia.org/wikipedia/commons/transcoded/7/7e/De-Haus.ogg/De-Haus.ogg.mp3');
  assert.equal(commonsPath(''), '');
  // Buttons in old messages hold these numbers: they must not change.
  const rows = [row('das', 'Haus', 'дом'), { ...row('', 'дом', 'das Haus'), lang: 'ru', cls: '' }, row('das', 'Haus', 'дом')];
  assignIds(rows);
  assert.deepEqual(rows.map((r) => r.id), [561856437, -86056022, 561856438]);
});

test('articles and forms by rule', () => {
  const noun = (article) => [{ pos: 'Substantiv', article }];
  const german = new Map([
    ['Eis', noun('das')],
    ['Waffel', noun('die')],
    ['Beförderung', noun('die')],
    ['Amt', noun('das')],
    ['Samt', noun('der')],
    ['Band', [...noun('der'), ...noun('das')]],
    ['Musik', noun('die')],
    ['Tat', noun('die')],
    ['erwärmen', [{ pos: 'Verb', article: '' }]],
    ['nah', [{ pos: 'Adjektiv', article: '' }]],
    ['Osten', noun('der')],
  ]);
  const rule = (w) => articleByRule(w, german);
  assert.deepEqual(['Waffeleis', 'Beförderungsamt', 'Bändigerin', 'Wassererwärmer', 'Übersetzung'].map(rule), ['das', 'das', 'die', 'der', 'die']);
  assert.deepEqual(['Musikband', 'Diktat', 'USA'].map(rule), ['', '', '']); // better no article than a wrong one
  const bases = new Map([['naher', [{ lemma: 'nah', cls: 'o' }]]]);
  assert.deepEqual(withAdjectives('Naher Osten', 'der', ['Nahen Ostens', 'Nahe Osten'], { german, bases }), { article: 'der', phrase: 'Nahe Osten' });

  assert.ok(germanForms('kaufen', 'Verb', ['kaufte', 'gekauft']).includes('gekauften'));
  assert.ok(russianNoun('дом').includes('домами'));
  const rows = [
    row('der', 'Schluss', 'конец', { forms: ['schlusses', 'schlüsse', 'schlüssen'] }),
    row('der', 'Rückschluss', 'вывод'),
    row('die', 'Platzierung', 'размещение'),
  ];
  proposeGermanForms(rows, () => 1);
  addProposedForms(rows);
  assert.deepEqual(rows[1].forms, ['rückschlusses', 'rückschlüsse', 'rückschlüssen']);
  assert.ok(rows[2].forms.includes('platzierungen'));
});

test('translations from the sources are tidied', () => {
  assert.equal(tidyRussian('глиобластóма'), 'глиобластома'); // with a Latin ó
  assert.equal(tidyRussian('разг. сдача'), 'сдача');
  assert.equal(tidyRussian('(живое) существо'), 'живое существо');
  assert.equal(tidyRussian('букв. кошка в мешке'), '');
  assert.equal(tidyGerman('(tiefer) Einschnitt'), 'Einschnitt');
  assert.equal(tidyGerman('Schluß'), 'Schluss');
  assert.equal(tidyGerman('Fl a sche'), '');
  assert.equal(keyOf('Как дела?', 'ru'), 'как дела');
  assert.equal(keyOf('ещё', 'ru'), 'еще');
  assert.equal(keyOf("So geht’s!", 'de'), "so geht's");
});
