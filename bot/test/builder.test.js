// The program that makes the dictionary (scripts/dictionary): its rules and the hand-checked lists.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assignIds, commonsPath } from '../scripts/dictionary/export.mjs';
import { germanForms, russianNoun } from '../scripts/dictionary/inflect.mjs';
import { articleByRule, compoundArticle, isAdjectivalNoun, merge, smallLetter, tidyGerman, tidyRussian, withAdjectives } from '../scripts/dictionary/merge.mjs';
import { applyArticles, applyReviewed, carryArticles, parseMeanings, parseReviewed, readArticles, readReviewed } from '../scripts/dictionary/review.mjs';
import {
  addPhrasePairs,
  addProposedForms,
  balanceLanguages,
  decent,
  dropHidingForms,
  dropRareReadings,
  keyOf,
  mergeAbbreviations,
  mergePhrases,
  proposeGermanForms,
  proposeJoinedForms,
  proposePhraseForms,
  takeApart,
} from '../scripts/dictionary/rows.mjs';
import { parseGermanPage } from '../scripts/dictionary/wiktionary.mjs';
import { audioUrl, headword, rankRows, splitMeanings } from '../src/words.js';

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
  // "\\," is a comma inside one translation
  assert.deepEqual(splitMeanings(parseMeanings('мал\\, да удал, хорош').tr), [['мал,\u00a0да удал', 'хорош']]);
});

test('hand-checked lists: every line can be read and is written in the right alphabet', () => {
  const mixed = /[a-zäöüß][а-яё]|[а-яё][a-zäöüß]/i;
  for (const lang of ['de', 'ru']) {
    const list = parseReviewed(readReviewed(lang));
    assert.ok(list.length > 2000);
    for (const e of list) {
      const what = `${e.head} = ${e.tr}`;
      assert.doesNotMatch(what, mixed);
      if (lang === 'de') assert.match(e.head, /[a-z\d]/i, what); // also "1."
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

test('hand-checked lines: a word of its own before a form of another word', () => {
  const rows = [
    row('', 'mindern', 'уменьшать', { cls: 'v', weight: 5, forms: ['mindern', 'minder'] }),
    row('', 'minder', 'менее', { weight: 0.1 }),
    row('das', 'x', 'икс'),
    row('das', 'X', 'икс'),
  ];
  const out = applyReviewed(rows, 'minder = менее, меньше !\ndas x = -', 'de', () => 4);
  assert.equal(headword(rankRows(out.filter((r) => [r.key, ...r.forms].includes('minder')), 'minder')[0]), 'minder');
  assert.deepEqual(seen(out), ['mindern = уменьшать', 'minder = менее, меньше', 'das X = икс']);
});

test('hand-checked lines: a noun and a form of a verb', () => {
  const rows = [row('', 'stehen', 'стоять', { cls: 'v', weight: 6, forms: ['stand', 'steht'] }), row('der', 'Stand', 'стенд', { weight: 0.2 })];
  const first = (word) => headword(rankRows(applyReviewed(rows, 'der Stand = состояние, положение; стенд !', 'de', () => 4), word)[0]);
  assert.equal(first('Stand'), 'der Stand');
  assert.equal(first('stand'), 'stehen'); // "ich stand"
});

test('hand-checked lines: other spellings of the same word', () => {
  const russian = (lemma, tr, weight) => ({ ...row('', lemma, tr, { weight }), lang: 'ru', cls: '' });
  const rows = [russian('тв', 'der Fernseher', 1), russian('горький', 'bitter', 1)];
  const out = applyReviewed(rows, 'ТВ = das Fernsehen\nГорький = Gorki ?', 'ru', () => 4);
  assert.deepEqual(seen(out), ['ТВ = das Fernsehen', 'горький = bitter', 'Горький = Gorki']); // the writer does not replace the adjective
  assert.equal(rankRows(out.slice(1), 'горький')[0].tr, 'bitter');
});

test('hand-checked lines: an entry that replaces another keeps its forms', () => {
  const rows = [row('der', 'Napoleon', 'Наполеон', { weight: 3, ipa: 'naˈpoːleɔn', forms: ['napoleons'] }), row('der', 'Horst', 'гнездо', { weight: 2, forms: ['horste'] })];
  const out = applyReviewed(rows, 'der Napoleon = -\nNapoleon = Наполеон\nHorst = Хорст !', 'de', () => 4);
  assert.deepEqual(seen(out), ['der Horst = гнездо', 'Napoleon = Наполеон', 'Horst = Хорст']);
  assert.deepEqual([out[1].forms, out[1].ipa, out[1].weight], [['napoleons'], 'naˈpoːleɔn', 3]);
  assert.deepEqual(out[2].forms, []); // the first name has nothing to do with the nest
});

test('hand-checked lines: a marked word comes first when it is typed the way it is written', () => {
  const forms = ['feste', 'festen'];
  const rows = [row('das', 'Fest', 'праздник', { weight: 7, forms }), row('', 'fest', 'твёрдый', { weight: 27, forms }), row('das', 'Fernsehen', 'телевидение', { weight: 15 }), row('', 'fernsehen', 'смотреть телевизор', { cls: 'v', weight: 1 }), row('der', 'Horst', 'гнездо', { weight: 9 })];
  const out = applyReviewed(rows, 'das Fest = праздник !\nv:fernsehen = смотреть телевизор !\nHorst = Хорст !', 'de', () => 1);
  const first = (word) => headword(rankRows(out.filter((r) => [r.key, ...r.forms].includes(word.toLowerCase())), word)[0]);
  assert.deepEqual(['Fest', 'fest', 'Festen', 'festen', 'feste'].map(first), ['das Fest', 'fest', 'das Fest', 'fest', 'fest']);
  assert.deepEqual(['Fernsehen', 'fernsehen', 'Horst'].map(first), ['das Fernsehen', 'fernsehen', 'Horst']);
});

test('a language and its adjective: the capital letter decides', () => {
  const forms = ['türkischen', 'türkische'];
  const rows = [row('das', 'Türkisch', 'турецкий язык', { weight: 4.6, forms }), row('', 'türkisch', 'турецкий', { weight: 1.7, forms }), row('das', 'Englisch', 'английский язык', { weight: 6 }), row('', 'englisch', 'английский', { weight: 17 }), row('das', 'Gotisch', 'готский язык', { weight: 0.08 }), row('', 'gotisch', 'готический', { weight: 0.8 }), row('das', 'Gemisch', 'смесь'), row('das', 'Irisch', '', { weight: 0 }), row('', 'irisch', 'ирландский', { weight: 2 })];
  balanceLanguages(rows);
  const first = (word) => headword(rankRows(rows.filter((r) => [r.key, ...r.forms].includes(word.toLowerCase())), word)[0]);
  assert.deepEqual(['türkischen', 'türkisch', 'Türkisch', 'englisch', 'Englisch', 'Gotisch'].map(first), ['türkisch', 'türkisch', 'das Türkisch', 'englisch', 'das Englisch', 'gotisch']);
  assert.deepEqual(rows.slice(4).map((r) => r.weight), [0.08, 0.8, 1, 0, 2]); // a language of the past; no adjective; no translation
});

test('forms that hide a word of their own', () => {
  const noun = (article, lemma, weight, forms, weak = []) => row(article, lemma, '…', { weight, forms: [...forms, ...weak], weak: new Set(weak) });
  const verb = (lemma, weight, forms = []) => row('', lemma, '…', { cls: 'v', weight, forms });
  const rows = [
    noun('das', 'Dach', 4, ['dächer'], ['dachs', 'daches', 'dächern']),
    noun('der', 'Dachs', 0.5, ['dachse']),
    noun('der', 'Krieg', 6, ['kriege'], ['kriegs', 'kriegen']),
    verb('kriegen', 3, ['kriegt']),
    noun('das', 'Rad', 5, ['räder'], ['rads', 'rädern']),
    verb('rädern', 0.01),
    noun('das', 'Rädern', 2, []),
    noun('der', 'Fall', 7, ['fälle'], ['falls', 'fällen']),
    verb('fällen', 2),
    noun('der', 'Mai', 5, [], ['mais']),
    { ...noun('der', 'Mais', 0.01, []), first: true },
    verb('leben', 6, ['lebt', 'lebend', 'lebende']),
    row('', 'lebend', 'живой', { weight: 0.5, forms: ['lebende'] }),
  ];
  const texts = { fällen: [['n:fall', 900], ['v:fällen', 40]] };
  dropHidingForms(rows, (form) => texts[form] ?? null);
  const forms = Object.fromEntries(rows.map((r) => [r.lemma, r.forms]));
  assert.deepEqual(forms.Dach, ['dächer', 'daches', 'dächern']); // "Dachs" is the badger
  assert.deepEqual(forms.Krieg, ['kriege', 'kriegs']);
  assert.deepEqual(forms.Rad, ['räder', 'rads', 'rädern']); // "auf Rädern", and nobody looks up the medieval punishment
  assert.deepEqual(forms.Fall, ['fälle', 'falls', 'fällen']); // "in vielen Fällen" in texts
  assert.deepEqual(forms.Mai, []); // checked by hand
  assert.deepEqual(forms.leben, ['lebt']);
});

test('a page of the German Wiktionary', () => {
  const page = `== Dach ({{Sprache|Deutsch}}) ==
=== {{Wortart|Substantiv|Deutsch}}, {{n}} ===

{{Deutsch Substantiv Übersicht
|Genus=n
|Nominativ Singular=Dach
|Nominativ Plural=Dächer
|Genitiv Singular=Dachs
|Genitiv Singular*=Daches
|Genitiv Plural=Dächer
|Dativ Singular=Dach
|Dativ Plural=Dächern
|Akkusativ Singular=Dach
|Akkusativ Plural=Dächer
}}

{{Aussprache}}
:{{IPA}} {{Lautschrift|dax}}
:{{Hörbeispiele}} {{Audio|De-Dach.ogg}}

{{Bedeutungen}}
:[1] oberer Abschluss eines Gebäudes
:[2] {{K|ugs.|veraltet}} der Kopf

==== {{Übersetzungen}} ====
{{Ü-Tabelle|Ü-Liste=
*{{en}}: [1] {{Ü|en|roof}}
*{{ru}}: [1] {{Ü|ru|крыша}}
}}
`;
  const { entries } = parseGermanPage('Dach', page);
  assert.equal(entries.length, 1);
  const [{ lemma, pos, article, ipa, audio, senses, tr, forms, weak }] = entries;
  assert.deepEqual([lemma, pos, article, ipa, audio], ['Dach', 'Substantiv', 'das', 'dax', 'De-Dach.ogg']);
  assert.deepEqual(senses, [{ n: '1', rare: false }, { n: '2', rare: true }]);
  assert.deepEqual(tr, [{ n: '1', words: ['крыша'] }]);
  assert.deepEqual(forms, ['Dächer', 'Dachs', 'Daches', 'Dächern']);
  assert.deepEqual(weak, ['Dachs', 'Daches', 'Dächern']); // only genitive and dative
});

test('forms go to the word they belong to in real texts', () => {
  const rows = [
    row('die', 'Angabe', 'указание', { forms: ['angaben'] }),
    row('', 'angeben', 'указывать', { cls: 'v', forms: ['angaben', 'angibt', 'angebe'] }),
    row('die', 'Frage', 'вопрос', { forms: ['fragen'] }),
    row('', 'fragen', 'спрашивать', { cls: 'v', forms: ['frage', 'fragt'] }),
    row('der', 'Pol', 'полюс', { forms: ['pols', 'pole'] }),
    row('', 'früh', 'ранний', { forms: ['früher', 'früheren'] }),
    row('', 'früher', 'раньше; прежний', { forms: ['früheren'] }),
  ];
  const texts = {
    angaben: [['n:angabe', 2123], ['v:angeben', 6]],
    frage: [['n:frage', 900]], // news don't say "ich frage"
    fragen: [['n:frage', 500], ['v:fragen', 700]],
    pole: [['n:gibt es hier nicht', 40]], // no entry for the other word: better a rare answer than none
    früheren: [['o:früh', 300]], // "früher" is a form of früh itself: both may keep "früheren"
  };
  dropRareReadings(rows, (form) => texts[form] ?? null, 'de');
  assert.deepEqual(rows.map((r) => r.forms), [['angaben'], ['angibt', 'angebe'], ['fragen'], ['frage', 'fragt'], ['pols', 'pole'], ['früher', 'früheren'], ['früheren']]);

  const russian = [
    { ...row('', 'смог', 'der Smog', { forms: ['смогу', 'смогом'] }), lang: 'ru' },
    { ...row('', 'смочь', 'können', { forms: ['смогу', 'смог'] }), lang: 'ru' },
  ];
  const shares = { смогу: [['смочь', 0.88], ['смог', 0.12]], смог: [['смочь', 0.97], ['смог', 0.03]] };
  dropRareReadings(russian, (form) => shares[form] ?? null, 'ru');
  assert.deepEqual(russian.map((r) => r.forms), [['смогом'], ['смогу', 'смог']]); // "смог" stays a word of its own
});

test('small and capital letters of translations', () => {
  const titles = new Set(['версия', 'Франк', 'франк', 'третий мир', 'Берлин']);
  assert.deepEqual(['Версия', 'Франк', 'Третий мир', 'Берлин', 'Красный Крест'].map((w) => smallLetter(w, titles)), ['версия', 'Франк', 'третий мир', 'Берлин', 'Красный Крест']);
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

test('the last part of a compound decides its article, if there is only one way to divide it', () => {
  const nouns = { Streit: 'der', Wert: 'der', Tausch: 'der', Tau: 'der', Schwert: 'das', Dienst: 'der', Gebäude: 'das', Bischof: 'der', Amt: 'das', Samt: 'der', Kopf: 'der', Schuppen: 'der', Ende: 'das' };
  const german = new Map(Object.entries(nouns).map(([w, article]) => [w, [{ pos: 'Substantiv', article }]]));
  german.set('warten', [{ pos: 'Verb', article: '' }]);
  const bases = new Map([['Schuppen', [{ lemma: 'Schuppe', cls: 'n' }]]]);
  const rule = (w) => compoundArticle(w, german, bases);
  assert.deepEqual(['Streitwert', 'Dienstgebäude', 'Eindeckung'].map(rule), ['der', 'das', 'die']);
  // Tau + Schwert, Bischof + Samt, die Schuppen (dandruff), der Wartende
  assert.deepEqual(['Tauschwert', 'Bischofsamt', 'Kopfschuppen', 'Wartende', 'Lehrerschaft'].map(rule), ['', '', '', '', '']);
});

test('nouns made from adjectives', () => {
  const page = (pos, article = '') => [{ pos, article, senses: [], tr: [], forms: [] }];
  const german = new Map([
    ...['professionell', 'zuckerkrank', 'gleichaltrig'].map((w) => [w, page('Adjektiv')]),
    ...['versenden', 'kranken'].map((w) => [w, page('Verb')]),
    ['Kirche', page('Substantiv', 'die')],
    ['Kalender', page('Substantiv', 'der')],
  ]);
  const is = (w) => isAdjectivalNoun(w, { german, bases: new Map() });
  assert.deepEqual(['Professioneller', 'Zuckerkranker', 'Reisender'].map(is), [true, true, true]);
  assert.deepEqual(['Versender', 'Kirchenkalender', 'Lehrer'].map(is), [false, false, false]);

  const entry = (t, word, gender) => ({ t, s: [{ words: [{ word, gender }] }] });
  const { de, ru } = merge({
    german,
    bases: new Map(),
    germanAtRussian: new Map(),
    russianAtRussian: [entry('ровесник', 'Gleichaltriger', 'm'), entry('ровесница', 'Gleichaltrige', 'f')],
    russianAtGerman: [],
    english: [],
    openRussian: [],
    russianKinds: new Map(),
    russianHeadwords: ['ровесник', 'ровесница'],
    russianTitles: new Set(),
    zipf: { de: () => 3, ru: () => 3 },
  });
  assert.deepEqual([...ru.values()].map((r) => `${r.word} = ${r.ranked[0].word}`), ['ровесник = der Gleichaltrige', 'ровесница = die Gleichaltrige']);
  assert.equal(de.has('Gleichaltriger'), false);
});

test('Russian entries get the article of the German entry', () => {
  const german = [row('der', 'Kilometer', 'километр'), row('der', 'See', 'озеро'), row('die', 'See', 'море'), row('das', 'Wunder', 'чудо'), row('der/das', 'Gummi', 'резина')];
  const rows = ['das Kilometer', 'das See', 'die Wunder', 'das Gummi, das Kondom; der Gummi', 'zeigen; zeigen, was man kann'].map((tr) => ({ lang: 'ru', tr, main: 1 }));
  rows.push({ lang: 'ru', tr: 'das Kilometer', main: 1, checked: true });
  carryArticles(rows, german);
  assert.deepEqual(rows.map((r) => r.tr), ['der Kilometer', 'das See', 'die Wunder', 'das Kondom; der Gummi', 'zeigen; zeigen, was man kann', 'das Kilometer']);
});

test('phrases: the article, and what they are called without it', () => {
  assert.deepEqual(takeApart('der trockene Humor'), { article: 'der', lemma: 'trockene Humor', forms: ['trockener humor'] });
  assert.deepEqual(takeApart('das lebende Fossil').forms, ['lebendes fossil']);
  assert.deepEqual(takeApart('die üblichen Verdächtigen').forms, ['übliche verdächtigen']);
  assert.deepEqual(takeApart('die Wahrheit sagen'), { article: 'die', lemma: 'Wahrheit sagen', forms: [] });
  for (const head of ['das heißt', 'das letzte Wort haben', 'klein, aber fein', 'gehen']) assert.deepEqual(takeApart(head), { article: '', lemma: head, forms: [] });

  // a hand-checked line corrects such an entry instead of adding a second one
  const rows = applyReviewed([row('der', 'trockene Humor', 'сухой юмор')], 'der trockene Humor = тонкий юмор', 'de', () => 3);
  assert.deepEqual(seen(rows), ['der trockene Humor = тонкий юмор']);
  const wrong = applyReviewed([row('die', 'gelber Tee', 'жёлтый чай')], 'die gelber Tee = -\nder gelbe Tee = жёлтый чай', 'de', () => 3);
  assert.deepEqual(seen(wrong), ['der gelbe Tee = жёлтый чай']);
});

test('phrases that only differ in capital letters are one entry', () => {
  const out = mergePhrases([
    row('das', 'Schwarze Loch', 'чёрная дыра; коллапсар', { weight: 0.1, forms: ['schwarzen lochs'] }),
    row('das', 'schwarze Loch', 'чёрная дыра', { weight: 5, forms: ['schwarzes loch'] }),
    row('der', 'Weg', 'путь'),
    row('', 'weg', 'прочь'),
  ]);
  assert.deepEqual(seen(out), ['das schwarze Loch = чёрная дыра', 'der Weg = путь', 'weg = прочь']);
  assert.deepEqual(out[0].forms, ['schwarzes loch', 'schwarzen lochs']);
});

test('phrases from the other direction of the dictionary', () => {
  const ru = (lemma, tr, more) => ({ ...row('', lemma, tr, more), lang: 'ru', key: keyOf(lemma, 'ru'), cls: '' });
  const russian = [
    ru('иметь время', 'Zeit haben, frei haben; Lust haben'), // the second meaning is not on the card
    ru('кто ищет, тот найдёт', 'wer suchet'), // cut at the comma
    ru('правда', 'die reine Wahrheit'), // not a phrase
    ru('плохая фраза', 'schlechter Satz'),
    ru('мал, да удал', 'klein,\u00a0aber fein', { checked: true }),
    ru('говорить правду', 'die Wahrheit sagen', { checked: true, weight: 2 }),
  ];
  const german = [row('', 'Zeit haben', 'иметь время')];
  addPhrasePairs(german, russian, 'de', new Set(['schlechter satz'])); // removed by hand
  assert.deepEqual(seen(german), ['Zeit haben = иметь время', 'die Wahrheit sagen = говорить правду', 'klein, aber fein = мал,\u00a0да удал', 'frei haben = иметь время']);
  assert.equal(german[1].key, 'wahrheit sagen');

  const out = [];
  addPhrasePairs(out, [row('', 'in Angst versetzen', 'нагонять страх на кого-л.'), row('', 'was … angeht', 'что касается'), row('', 'ad hoc', 'ad hoc x')], 'ru');
  assert.deepEqual(seen(out), ['нагонять страх = in Angst versetzen']);
});

test('phrases are found without "sich", "jemandem" and the article', () => {
  const rows = [row('', 'sich die Zähne putzen', 'чистить зубы'), row('', 'jemandem die Daumen drücken', 'держать кулаки'), row('', 'Zähne putzen', 'чистка зубов')];
  rows.push({ ...row('', 'обратить внимание на что-либо', 'auf etwas achten'), lang: 'ru' });
  proposePhraseForms(rows);
  addProposedForms(rows);
  assert.deepEqual(rows.map((r) => r.forms), [['die zähne putzen'], ['die daumen drücken', 'daumen drücken'], [], ['обратить внимание']]);
});

test('spellings without spaces, hyphens and apostrophes', () => {
  const rows = [
    row('', "wie geht's", 'как дела'),
    row('', 'wie geht es dir', 'как у тебя дела'),
    row('die', 'U-Bahn', 'метро', { forms: ['u-bahnen', '-'] }),
    row('', 'zu Hause', 'дома'),
    row('', 'zuhause', 'дома'), // has an entry of its own
    row('der', 'Weg', 'путь', { forms: ['weges'] }),
    row('', 'ohne Übersetzung', ''),
    row('', 'm-m', 'мадам'), // too short
    row('', 'ge-...-t', 'корень'),
  ];
  proposePhraseForms(rows);
  proposeJoinedForms(rows);
  addProposedForms(rows);
  assert.deepEqual(rows.map((r) => r.forms), [['wie geht es', 'wiegehts', 'wiegehtes'], ["wie geht's dir", 'wiegehtesdir', 'wiegehtsdir'], ['u-bahnen', 'ubahn', 'ubahnen'], [], [], ['weges'], [], [], []]);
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
  assert.equal(commonsPath('De-Haus\u200e.ogg'), '7e/De-Haus.ogg'); // an invisible character on the page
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
  assert.deepEqual(['n', 'm', 'u'].map(tidyGerman), ['', '', 'u']); // left over from "Bonbon m, n"
  assert.equal(keyOf('Как дела?', 'ru'), 'как дела');
  assert.equal(keyOf('ещё', 'ru'), 'еще');
  assert.equal(keyOf("So geht’s!", 'de'), "so geht's");
});
