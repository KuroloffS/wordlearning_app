import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  agrees,
  audioUrl,
  cardTranslation,
  compoundSplits,
  dictionaryKey,
  dictionaryKeys,
  headword,
  isOneTranslation,
  isRespelled,
  joined,
  looksLikeWord,
  nearKeys,
  rankRows,
  readLine,
  readLines,
  readings,
  reflexiveVerb,
  splitMeanings,
  typos,
  wordsOf,
} from '../src/words.js';
import { WORDS } from './helpers.js';

const keysOf = (text) => readings(text).map((r) => r.keys[0]);

test('search keys: small letters, ё, stress marks, apostrophes, final marks, other spellings', () => {
  assert.equal(dictionaryKey('  Guten   Morgen! '), 'guten morgen');
  assert.equal(dictionaryKey('Wie geht’s?'), "wie geht's");
  assert.equal(dictionaryKey('ещё'), 'еще');
  assert.equal(dictionaryKey('за́мок'), 'замок');
  assert.equal(dictionaryKey('й'), 'й'); // not a stress mark
  assert.equal(dictionaryKey('Mu\u0308he'), 'mühe'); // ü as two characters (copied from a PDF)
  assert.equal(dictionaryKey('z. B.'), 'z. b.');
  assert.deepEqual(dictionaryKeys('Strasse'), ['strasse', 'straße']);
  assert.deepEqual(dictionaryKeys('Schloß'), ['schloß', 'schloss']);
  assert.deepEqual(dictionaryKeys('schoen'), ['schoen', 'schön']);
  assert.ok(!dictionaryKeys('neue').includes('neü'));
  assert.deepEqual(dictionaryKeys('лёд'), ['лед']);
  // punctuation between words, which people leave out
  assert.equal(dictionaryKey('Klein, aber fein!'), 'klein aber fein');
  assert.equal(dictionaryKey('поживём — увидим'), 'поживем увидим');
  for (const text of ['sowohl … als auch', 'sowohl ... als auch', 'sowohl als auch']) assert.equal(dictionaryKey(text), 'sowohl als auch');
  assert.deepEqual(['E-Mail', '3,5 Liter'].map((w) => dictionaryKey(w)), ['e-mail', '3,5 liter']);
});

test('other spaces, hyphens and apostrophes', () => {
  for (const keys of [['wie gehts', "wie geht's"], ['кто то', 'кто-то', 'ктото'], ['u bahn', 'u-bahn']]) assert.equal(new Set(keys.map(joined)).size, 1);
  const entry = (lemma) => ({ lemma, key: dictionaryKey(lemma) });
  assert.ok(isRespelled(entry('U-Bahn'), 'u bahn'));
  assert.ok(isRespelled(entry('sodass'), 'so dass'));
  assert.ok(isRespelled(entry('поэтому'), 'по этому'));
  assert.ok(isRespelled(entry('Hauskatze'), 'haus katze'));
  assert.ok(!isRespelled(entry('Mitgefühl'), 'mit gefühl')); // with feeling
  assert.ok(!isRespelled(entry('НАТО'), 'на то'));
  assert.ok(!isRespelled(entry('немой'), 'не мой')); // not mine
  assert.ok(!isRespelled(entry('снять'), 'с ними')); // "сними" is a form of it
});

test('ways to read a word from a word list', () => {
  assert.deepEqual(keysOf('das Haus'), ['das haus', 'haus']);
  assert.ok(keysOf('Haus, das').includes('haus'));
  assert.ok(keysOf('das Haus, -¨er').includes('haus'));
  assert.ok(keysOf('die Frau, -en').includes('frau'));
  assert.ok(keysOf('Lehrer/in').includes('lehrer'));
  assert.ok(keysOf('Lehrer*innen').includes('lehrer'));
  assert.ok(keysOf('etw. machen').includes('machen'));
  assert.ok(keysOf('jdn./etw. sehen').includes('sehen'));
  assert.ok(keysOf('jemanden fragen').includes('fragen'));
  assert.ok(keysOf('warten (auf + Akk.)').includes('warten'));
  assert.ok(keysOf('warten auf + Akk.').includes('warten auf'));
  assert.ok(keysOf('сделать что-л.').includes('сделать'));
  assert.ok(keysOf('ждать кого-либо').includes('ждать'));
  assert.ok(keysOf('1) Haus').includes('haus'));
  assert.equal(keysOf('1. Mai')[0], '1. mai');
  assert.deepEqual(readings('ein Haus').at(-1), { text: 'Haus', keys: ['haus'], only: 'n' });
  assert.deepEqual(readings('zu gehen').at(-1), { text: 'gehen', keys: ['gehen'], only: 'v' });
  assert.equal(readings('Haus (n)').find((r) => r.keys[0] === 'haus').text, 'das Haus');
});

test('reflexive verbs in the word order of a sentence', () => {
  assert.equal(reflexiveVerb('sich freuen'), 'freuen');
  assert.equal(reflexiveVerb('freut sich'), 'freut');
  assert.equal(reflexiveVerb('Halten sich'), 'Halten');
  assert.equal(reflexiveVerb('freue mich'), 'freue');
  assert.equal(reflexiveVerb('für mich'), ''); // no verb ends like that after "mich"
  assert.equal(reflexiveVerb('das Haus'), '');
  assert.equal(reflexiveVerb('sich sehr freuen'), '');
});

test('which entry is meant: article, capital letter, frequency', () => {
  const like = (key) => WORDS.filter((r) => r.forms.includes(key));
  const first = (text) => {
    const [row] = rankRows(like(dictionaryKey(text.replace(/^(?:der|die|das) /i, ''))), text);
    return headword(row);
  };
  assert.equal(first('Essen'), 'das Essen');
  assert.equal(first('essen'), 'essen');
  assert.equal(first('Laufen'), 'laufen'); // phones begin a message with a capital letter
  assert.equal(first('das Laufen'), 'das Laufen');
  assert.equal(first('Arm'), 'der Arm');
  assert.equal(first('arm'), 'arm'); // the small letter counts, although "der Arm" is more frequent
  assert.equal(first('das Band'), 'das Band');
  assert.equal(first('der Band'), 'der Band');
  assert.equal(first('Haus'), 'das Haus'); // not a form of "hausen"
  assert.equal(first('всё'), 'всё');
  assert.equal(first('все'), 'все');
  const likely = rankRows(like('haus'), 'Haus', 'de', 0.02);
  assert.deepEqual(likely.map((r) => r.lemma), ['Haus']);
});

test('nouns made from adjectives: "Verwandter" is der Verwandte', () => {
  const entry = (article, lemma, weight) => ({ lang: 'de', key: lemma.toLowerCase(), lemma, article, cls: article ? 'n' : 'o', weight, forms: ['verwandter', 'verwandte', 'verwandt'] });
  const rows = [entry('die', 'Verwandte', 3), entry('', 'verwandt', 4), entry('der', 'Verwandte', 1)];
  assert.equal(headword(rankRows(rows, 'Verwandter')[0]), 'der Verwandte');
  assert.equal(headword(rankRows(rows, 'verwandter')[0]), 'verwandt'); // "ein verwandter Begriff"
  assert.equal(headword(rankRows(rows, 'die Verwandte')[0]), 'die Verwandte');
});

test('what goes on the card', () => {
  const bank = { lemma: 'Bank', article: 'die', tr: 'банк; скамейка, скамья, лавка; прилавок', main: 2 };
  assert.deepEqual(splitMeanings(bank.tr), [['банк'], ['скамейка', 'скамья', 'лавка'], ['прилавок']]);
  assert.equal(cardTranslation(bank), 'банк; скамейка, скамья');
  assert.equal(cardTranslation({ tr: 'дом', main: 1 }), 'дом');
  assert.equal(cardTranslation({ tr: '', main: 0 }), '');
  assert.equal(headword(bank), 'die Bank');
  assert.equal(headword({ lemma: 'Blog', article: 'der/das' }), 'der Blog');
  assert.equal(headword({ lemma: 'Blog', article: 'der/das' }, 'das Blog'), 'das Blog');
  assert.equal(headword({ lemma: 'gehen', article: '' }), 'gehen');
  assert.ok(agrees(bank, 'лавка'));
  assert.ok(agrees(bank, 'сидение, Скамейка'));
  assert.ok(agrees({ tr: 'das Haus, das Heim' }, 'Haus'));
  assert.ok(!agrees(bank, 'дом'));
  assert.ok(!agrees(bank, ''));

  // A no-break space after a comma: the comma belongs to the translation.
  const proverb = { lemma: 'klein, aber fein', article: '', tr: 'мал,\u00a0да удал, хорош', main: 1 };
  assert.deepEqual(splitMeanings(proverb.tr), [['мал,\u00a0да удал', 'хорош']]);
  assert.deepEqual(wordsOf(proverb), ['мал, да удал', 'хорош']);
  assert.ok(agrees(proverb, 'мал, да удал'));
  assert.ok(!agrees(proverb, 'мал'));
  assert.deepEqual(['мал да удал', 'хорош'].map((t) => isOneTranslation(proverb, t)), [true, false]);
});

test('addresses of recordings', () => {
  assert.equal(audioUrl('7e/De-Haus.ogg'), 'https://upload.wikimedia.org/wikipedia/commons/transcoded/7/7e/De-Haus.ogg/De-Haus.ogg.mp3');
  assert.equal(audioUrl('ab/De-x.mp3'), 'https://upload.wikimedia.org/wikipedia/commons/a/ab/De-x.mp3');
  assert.match(audioUrl('27/LL-Q188_(deu)-A_B-Seminar.wav'), /\/2\/27\/LL-Q188_\(deu\)-A_B-Seminar\.wav\/LL-Q188_\(deu\)-A_B-Seminar\.wav\.mp3$/);
  assert.equal(audioUrl(''), '');
  assert.equal(audioUrl(undefined), '');
  assert.equal(audioUrl(`ab/${'я'.repeat(60)}.ogg`), ''); // longer than the database column
});

test('typing mistakes', () => {
  assert.equal(typos('haus', 'haus'), 0);
  assert.equal(typos('huas', 'haus'), 1); // two letters swapped
  assert.equal(typos('vorgesmack', 'vorgeschmack'), 2);
  assert.equal(typos('gescheft', 'geschäft'), 0.5); // sounds alike
  assert.equal(typos('малоко', 'молоко'), 0.5);
  assert.equal(typos('малако', 'молоко'), 1);
  assert.equal(typos('strasse', 'straße'), 0);
  assert.ok(nearKeys('huas', 'de').includes('haus'));
  assert.ok(nearKeys('schmeterling', 'de').includes('schmetterling'));
  assert.ok(nearKeys('regelässig', 'de').includes('regelmäßig'));
  assert.ok(nearKeys('малако', 'ru').includes('молоко'));
  assert.ok(!nearKeys('haus', 'de').includes('haus'));
});

test('halves of a compound', () => {
  const splits = compoundSplits('Einführungsseminar');
  assert.ok(splits.some((s) => s.last === 'seminar' && s.firsts.includes('einführung')));
  assert.ok(splits.every((s, i) => !i || s.last.length < splits[i - 1].last.length)); // the longest second half first
  assert.ok(compoundSplits('Fahrschule').some((s) => s.last === 'schule' && s.firsts.includes('fahren')));
  assert.ok(compoundSplits('Online-Kurs').some((s) => s.last === 'kurs' && s.firsts.includes('online')));
  assert.deepEqual(compoundSplits('Haus'), []);
});

test('lines of a message', () => {
  assert.deepEqual(readLine('Haus'), { text: 'Haus' });
  assert.deepEqual(readLine('  - „guten Morgen“ '), { text: 'guten Morgen' });
  assert.deepEqual(readLine('Haus - дом - Das Haus ist groß.'), { word: 'Haus', translation: 'дом', example: 'Das Haus ist groß.' });
  assert.deepEqual(readLine('Haus\tдом'), { word: 'Haus', translation: 'дом', example: '' });
  assert.deepEqual(readLine('Haus дом'), { word: 'Haus', translation: 'дом', example: '' });
  assert.deepEqual(readLine('кошка (die Katze)'), { word: 'кошка', translation: 'die Katze', example: '' });
  assert.deepEqual(readLine('E-Mail'), { text: 'E-Mail' });
  assert.deepEqual(readLine('IT-специалист'), { text: 'IT-специалист' });
  assert.deepEqual(readLine('Haus, Katze').parts, ['Haus', 'Katze']);
  assert.deepEqual(readLine('делать/сделать').parts, ['делать', 'сделать']);
  assert.equal(readLine('das Haus, -er').parts, undefined); // the ending of the plural is no word
  assert.equal(readLine('der/die Angestellte').parts, undefined);
  assert.deepEqual(readLine('gehen - ging - gegangen').parts, ['gehen', 'ging', 'gegangen']);
  assert.equal(readLine('поживём — увидим').line, 'поживём — увидим');
  assert.equal(readLine('12345'), null);
  assert.equal(readLine('🙂'), null);
  assert.equal(readLine('https://example.com/haus'), null);
  assert.deepEqual(readLines(['1. Haus', '2. Katze', '', '3. 🙂']), [{ text: 'Haus' }, { text: 'Katze' }]);
  assert.ok(looksLikeWord('Ich habe heute leider keine Zeit.'));
  assert.ok(!looksLikeWord('wort '.repeat(13)));
  assert.ok(!looksLikeWord('x'.repeat(101)));
});
