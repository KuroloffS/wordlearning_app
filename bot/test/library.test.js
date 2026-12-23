import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLibrary, orient } from '../src/library.js';
import { createMemoryDb } from '../src/db/memory.js';
import { gradeAnswer } from '../src/bot.js';
import { GRADES } from '../../js/srs.js';
import { AUDIO, WORDS, fakeTranslator } from './helpers.js';

const db = createMemoryDb({ words: WORDS });
const calls = []; // what the machine translator was asked
const library = createLibrary({ db, translate: fakeTranslator(calls) });
const read = (text, learn = 'de', options) => library.read(text.split('\n'), learn, options);
const pair = (c) => `${c.word} — ${c.translation}`;
/** The cards that a message becomes, "das Haus — дом". */
const cards = async (text, learn) => (await read(text, learn)).cards.map(pair);
const id = (headword, translation = '') => WORDS.find((r) => `${r.article} ${r.lemma}`.trim() === headword && r.tr.includes(translation)).id;

test('a word in any form or spelling becomes a card in its dictionary form', async () => {
  const same = {
    'das Haus — дом': ['Haus', 'haus', 'HAUS', 'das Haus', 'der Haus', 'Häuser', 'die Häuser', 'des Hauses', 'ein Haus', 'Haus, das', 'das Haus, -¨er', 'Haus!', '„Haus“', '• Haus', '1) Haus'],
    'gehen — идти, ходить': ['gehen', 'geht', 'ging', 'gegangen', 'zu gehen', 'gehen, ging, gegangen', 'gehen - ging - gegangen'],
    'aufstehen — вставать, встать': ['aufstehen', 'steht auf', 'aufgestanden'],
    'sich freuen — радоваться': ['sich freuen', 'freut sich', 'freue mich', 'Freuen sich'],
    'die Straße — улица; дорога': ['Straße', 'Strasse', 'strassen'],
    'schön — красивый, прекрасный': ['schön', 'schoen', 'schönes', 'schönsten'],
    'das Mädchen — девочка, девушка': ['Mädchen', 'maedchen'],
    'dass — что': ['dass', 'daß'],
    'warten — ждать, подождать': ['warten', 'warten (auf + Akk.)', 'gewartet'],
    'der Angestellte — служащий': ['Angestellter', 'der Angestellte', 'der/die Angestellte'],
    'das Essen — еда, пища': ['Essen', 'das Essen'],
    'essen — есть, кушать': ['essen', 'isst', 'gegessen'],
    // Russian words, stress marks and ё
    'die Katze — кошка': ['кошка', 'кошки', 'кошками', 'ко́шка'],
    'die Sonne — солнце': ['солнце', 'Солнце', 'солнцем'],
    'der Hund — собака': ['собака', 'собаки'],
  };
  for (const [card, texts] of Object.entries(same)) {
    for (const text of texts) assert.deepEqual(await cards(text), [card], `"${text}"`);
  }
  assert.deepEqual(await cards('всё'), ['alles — всё']);
  assert.deepEqual(await cards('все'), ['alle — все']);
});

test('phrases and abbreviations are entries, too', async () => {
  const phrases = {
    'guten Morgen — доброе утро': ['guten Morgen', 'Guten Morgen!', 'доброе утро', 'Доброе утро!'],
    'z. B. — например': ['z. B.', 'z.B.', 'z.b', 'Z. B.'],
    'das heißt — то есть, это значит': ['das heißt'],
    'die Nase voll haben — быть сытым по горло, надоесть': ['die Nase voll haben', 'Nase voll haben'],
    'der Reihe nach — один за другим, по очереди': ['der Reihe nach', 'Reihe nach'],
    'mit freundlichen Grüßen — с уважением': ['mit freundlichen Grüßen', 'Mit freundlichen Gruessen'],
    'warten auf — ждать': ['warten auf', 'warten auf + Akk.'],
  };
  for (const [card, texts] of Object.entries(phrases)) {
    for (const text of texts) assert.deepEqual(await cards(text), [card], `"${text}"`);
  }
  assert.equal(calls.length, 0); // nothing above needed a machine translation
});

test('phrases with a comma or a dash stay in one piece and are found without them', async () => {
  const small = 'klein, aber fein — мал,\u00a0да удал';
  for (const text of ['klein, aber fein', 'klein aber fein', 'Klein, aber fein!', 'мал, да удал', 'мал да удал', 'klein, aber fein - мал, да удал', 'мал, да удал - klein, aber fein']) {
    assert.deepEqual(await cards(text), [small], `"${text}"`);
  }
  for (const text of ['поживём — увидим', 'поживём - увидим', 'поживем увидим']) assert.deepEqual(await cards(text), ['abwarten und Tee trinken — поживём — увидим'], `"${text}"`);
  assert.equal(gradeAnswer('мал да удал', small.split(' — ')[1]), GRADES.GOOD);
  assert.equal(gradeAnswer('мал', small.split(' — ')[1]), GRADES.AGAIN);
  assert.equal((await cards('so, wie')).length, 2); // two words, although there is an entry "so wie"
  // phrases that only stand on the Russian side of the hand-checked lists
  for (const text of ['die Wahrheit sagen', 'Wahrheit sagen']) assert.deepEqual(await cards(text), ['die Wahrheit sagen — говорить правду']);
  for (const text of ['trockener Humor', 'der trockene Humor']) assert.deepEqual(await cards(text), ['der trockene Humor — сухой юмор']);
});

test('spaces, hyphens and apostrophes in the wrong place', async () => {
  const same = {
    "wie geht's — как дела": ["wie geht's", 'wie gehts', 'Wie gehts?', 'wie geht es', 'wiegehts'],
    'die U-Bahn — метро, метрополитен': ['U-Bahn', 'U Bahn', 'ubahn', 'Ubahn', 'die U Bahn', 'U Bahnen'],
    'die E-Mail — электронное письмо, электронная почта': ['E-Mail', 'email', 'Email', 'e mail', 'Emails'],
    'auf jeden Fall — в любом случае, обязательно': ['auf jeden Fall', 'aufjedenfall', 'auf jedenfall'],
    'jemand — кто-то': ['кто-то', 'кто то', 'ктото', 'Кто то', 'кого-то', 'кому то'],
    'irgendein — какой-то': ['какой-то', 'какой то', 'какая-то', 'какие то'],
    'auf Englisch — по-английски': ['по-английски', 'по английски'],
    'niemand — никто': ['никто', 'ни кто'],
    'auf Deutsch — по-немецки': ['по-немецки', 'по немецки', 'понемецки'],
    'das Krankenhaus — больница': ['Kranken Haus', 'Krankenhaus'],
  };
  for (const [card, texts] of Object.entries(same)) for (const text of texts) assert.deepEqual(await cards(text), [card], `"${text}"`);
  assert.equal((await read('кто то')).cards[0].from, undefined);
  assert.equal((await read('U Bahn')).cards[0].from, undefined); // no note, it is the same word
  assert.deepEqual(await cards('U Bahn - метро'), ['die U-Bahn — метро']);
  assert.equal((await cards('Haus, Katze')).length, 2); // not die Hauskatze
});

test('a card tells where it comes from', async () => {
  const [house] = (await read('Häuser')).cards;
  assert.deepEqual(house, { word: 'das Haus', translation: 'дом', phonetic: '[haʊ̯s]', audio_url: AUDIO.haus, enriched: true, from: 'Häuser' });
  assert.equal((await read('haus')).cards[0].from, undefined); // only another capital letter
  assert.equal((await read('Strasse')).cards[0].from, undefined);
  assert.equal((await read('der Haus')).cards[0].from, 'der Haus'); // a wrong article is worth a note
  assert.equal((await read('кошки')).cards[0].from, undefined); // the card's word is German

  // Somebody who learns Russian gets the Russian word with its own sound.
  const [dom] = (await read('Haus', 'ru')).cards;
  assert.deepEqual(dom, { word: 'дом', translation: 'das Haus', phonetic: '', audio_url: AUDIO.dom, enriched: true });
  assert.deepEqual(await cards('дома\nHäuser\nfreut sich', 'ru'), ['дом — das Haus, das Heim', 'радоваться — sich freuen']);
});

test('words with several meanings: the usual one, and a choice of the others', async () => {
  assert.deepEqual(await cards('die Band'), ['die Band — группа, музыкальная группа']);
  assert.deepEqual(await cards('das Band'), ['das Band — лента; связь, узы']);
  assert.deepEqual(await cards('der Band'), ['der Band — том']);
  assert.deepEqual(await cards('Band (n)'), ['das Band — лента; связь, узы']);

  const [bank] = (await read('Bank')).cards;
  assert.equal(pair(bank), 'die Bank — банк; скамейка, скамья');
  const options = await library.options(bank, bank.ids);
  assert.deepEqual(options.map(pair), ['die Bank — банк', 'die Bank — скамейка, скамья, лавка', 'die Bank — прилавок']);
  const { id: entry, n } = options[1];
  const chosen = await library.choose(entry, n, 'de');
  assert.equal(pair(chosen), 'die Bank — скамейка, скамья, лавка');
  assert.equal(chosen.enriched, true);
  assert.match(chosen.audio_url, /De-Bank\.ogg/);
  // Without the numbers of the entries (cards from before, a rebuilt dictionary) the word is looked up again.
  const others = ['die Bank — банк; скамейка, скамья', 'die Bank — скамейка, скамья, лавка', 'die Bank — прилавок'];
  assert.deepEqual((await library.options({ word: 'die Bank', translation: 'банк' })).map(pair), others);
  assert.deepEqual((await library.options({ word: 'die Bank', translation: 'банк' }, [12345])).map(pair), others);

  // A Russian word: every German word is a choice of its own.
  const [onion] = (await read('лук')).cards;
  assert.equal(pair(onion), 'die Zwiebel — лук');
  assert.deepEqual((await library.options(onion, onion.ids)).map(pair), ['der Lauch — лук', 'der Bogen — лук']);
  const bow = await library.choose(onion.ids[0], 3, 'de');
  assert.equal(pair(bow), 'der Bogen — лук');
  assert.match(bow.phonetic, /ˈboːɡ/);

  // The same word for somebody who learns Russian has one card with all German words.
  assert.deepEqual(await cards('лук', 'ru'), ['лук — die Zwiebel, der Lauch']);
  assert.equal((await read('Katze')).cards[0].ids, undefined); // nothing to choose
  assert.equal(await library.choose(1, 0, 'de'), null);
  assert.equal(await library.choose(id('die Bank'), 9, 'de'), null);
});

test('lists on one line, numbered lists, two lines about one word', async () => {
  assert.deepEqual(await cards('Haus, Katze, Hund'), ['das Haus — дом', 'die Katze — кошка', 'der Hund — собака, пёс']);
  assert.deepEqual(await cards('1. Haus\n2. Katze'), ['das Haus — дом', 'die Katze — кошка']);
  assert.deepEqual(await cards('Haus\nHäuser\nhaus'), ['das Haus — дом']);
  assert.deepEqual(await cards('Bank - банк\nBank - скамейка\nBank - банк'), ['die Bank — банк; скамейка']);
  assert.deepEqual(await cards('делать, сделать'), ['machen — делать; сделать']);
});

test('own translations are kept; article, spelling and sound are added', async () => {
  const own = {
    'Haus - дом': 'das Haus — дом',
    'haus – дом': 'das Haus — дом',
    'Haus = дом': 'das Haus — дом',
    'Haus дом': 'das Haus — дом',
    'Haus (дом)': 'das Haus — дом',
    'дом - Haus': 'das Haus — дом',
    'Strasse - улица': 'die Straße — улица',
    'Band - лента': 'das Band — лента',
    'Band - группа': 'die Band — группа',
    'Band - тесьма': 'Band — тесьма', // three nouns, and none of them has this translation
    'essen - еда': 'das Essen — еда',
    'Häuser - дома': 'Häuser — дома',
    'Busse - автобусы': 'Busse — автобусы',
    'Einführungsseminar - вводный семинар': 'das Einführungsseminar — вводный семинар',
    'schnell - rasch': 'schnell — rasch',
  };
  for (const [text, card] of Object.entries(own)) assert.deepEqual(await cards(text), [card], `"${text}"`);

  const [learn] = (await read('lernen - учить - Ich lerne Deutsch.')).cards;
  assert.equal(learn.example, 'Ich lerne Deutsch.');
  assert.equal(learn.phonetic, '[ˈlɛʁnən]');
  assert.deepEqual(await cards('Haus - дом', 'ru'), ['дом — das Haus']);

  // Probable mistakes are pointed out, but what the user wrote stays.
  const [wrongArticle, misspelt] = (await read('der Haus - дом\nVorgesmack - предвкушение')).cards;
  assert.deepEqual([wrongArticle.word, wrongArticle.typo], ['der Haus', 'das Haus']);
  assert.deepEqual([misspelt.word, misspelt.typo], ['Vorgesmack', 'der Vorgeschmack']);

  assert.equal(pair(await library.complete({ word: 'katze', translation: 'кошка' })), 'die Katze — кошка');
  const [done] = await library.enrich([{ id: 7, word: 'Haus', translation: 'дом' }]);
  assert.deepEqual(done, { id: 7, word: 'das Haus', phonetic: '[haʊ̯s]', audio_url: AUDIO.haus });
});

test('unknown words are not saved: similar words are suggested', async () => {
  const near = async (text, learn) => {
    const { cards: saved, unknown } = await read(text, learn);
    assert.deepEqual(saved, []);
    assert.deepEqual(unknown.map((u) => u.text), [text]);
    return unknown[0].near.map((r) => `${r.article} ${r.lemma}`.trim());
  };
  calls.length = 0;
  assert.equal((await near('Vorgesmack'))[0], 'der Vorgeschmack');
  assert.equal((await near('Schmeterling'))[0], 'der Schmetterling');
  assert.equal((await near('kranckenhaus'))[0], 'das Krankenhaus');
  assert.equal((await near('Huas'))[0], 'das Haus');
  assert.equal((await near('Fernsehr'))[0], 'der Fernseher');
  assert.equal((await near('gescheft'))[0], 'das Geschäft');
  assert.equal((await near('превет'))[0], 'привет');
  assert.equal((await near('малако'))[0], 'молоко');
  assert.equal((await near('Fahrrad fahrn'))[0], 'Fahrrad fahren');
  assert.deepEqual(await near('qwzxv'), []);
  assert.equal(calls.length, 0); // a machine would "translate" every misspelt word

  // The known words of a list are saved all the same.
  const mixed = await read('Haus\nVorgesmack\nqwzxv');
  assert.deepEqual(mixed.cards.map(pair), ['das Haus — дом']);
  assert.deepEqual(mixed.unknown.map((u) => [u.text, u.near.length]), [['Vorgesmack', 1], ['qwzxv', 0]]);
  // The user can still ask for it.
  assert.deepEqual(await library.translate('qwzxv', 'de'), { word: 'qwzxv', translation: 'квзкв', phonetic: '', audio_url: '', enriched: true, machine: true });
  assert.equal(await library.translate('boom', 'de'), null);
});

test('compounds, phrases and sentences without an entry are translated by machine and marked', async () => {
  calls.length = 0;
  const [plural] = (await read('Austauschprogramme')).cards;
  assert.equal(pair(plural), 'das Austauschprogramm — программа обмена'); // article and singular from "das Programm"
  assert.deepEqual([plural.machine, plural.from], [true, 'Austauschprogramme']);
  assert.deepEqual(await cards('Einführungsseminar'), ['das Einführungsseminar — вводный семинар']);
  assert.deepEqual(await cards('Ich habe heute keine Zeit'), ['Ich habe heute keine Zeit — У меня сегодня нет времени']);
  assert.deepEqual(await cards('красивый дом'), ['schönes Haus — красивый дом']); // small letter: not a sentence
  assert.deepEqual(calls, ['das Austauschprogramm → ru', 'das Einführungsseminar → ru', 'Ich habe heute keine Zeit → ru', 'красивый дом → de']);

  // A phrase with an unknown word is translated, but the user is told which word looks wrong.
  const [zeid] = (await read('Ich habe heute keine Zeid')).cards;
  assert.deepEqual([zeid.machine, zeid.strange], [true, ['Zeid']]);

  // The service has a daily limit: at most ten requests for one message.
  calls.length = 0;
  const many = await read(Array.from({ length: 12 }, (_, i) => `mein Haus ist ${i} schön`).join('\n'));
  assert.equal(calls.length, 10);
  assert.equal(many.failed.length, 12); // the fake translator doesn't know them

  const down = await read('das boom Haus\nKatze');
  assert.deepEqual([down.cards.map(pair), down.failed], [['die Katze — кошка'], ['das boom Haus']]);
  const none = createLibrary({ db });
  assert.deepEqual((await none.read(['Einführungsseminar'], 'de')).unknown.map((u) => u.parts.map((p) => p.lemma)), [['Einführung', 'Seminar']]);
});

test('without automatic translation only pairs are read', async () => {
  const { cards: saved, skipped } = await read('Haus\nKatze - кошка', 'de', { auto: false });
  assert.deepEqual([saved.map(pair), skipped], [['die Katze — кошка'], ['Haus']]);
});

test('a long list costs a few database queries, not one per word', async () => {
  let queries = 0;
  const counting = { ...db, findEntries: (keys) => (queries++, db.findEntries(keys)) };
  const lib = createLibrary({ db: counting, translate: fakeTranslator() });
  const list = ['Haus', 'Katze', 'Hund', 'Bank', 'gehen', 'schön', 'лук', 'кошка', 'дом', 'warten', 'Vogel - птица', 'Tag - день'];
  const { cards: saved } = await lib.read(Array.from({ length: 40 }, () => list).flat(), 'de');
  assert.equal(saved.length, 10); // "Katze" and "кошка", "Haus" and "дом" are one card each
  assert.ok(queries <= 6, `${queries} queries`);
});

test('a database error reaches the caller', async () => {
  const broken = createLibrary({
    db: {
      findEntries: async () => {
        throw new Error('no connection');
      },
    },
  });
  await assert.rejects(broken.read(['Haus', 'Katze - кошка'], 'de'), /no connection/);
});

test('orient() puts the learned language first', () => {
  assert.deepEqual(orient({ word: 'дом', translation: 'Haus', example: '' }, 'de'), { word: 'Haus', translation: 'дом', example: '' });
  assert.deepEqual(orient({ word: 'Haus', translation: 'дом', example: '' }, 'de'), { word: 'Haus', translation: 'дом', example: '' });
  assert.deepEqual(orient({ word: 'Haus', translation: 'дом', example: '' }, 'ru'), { word: 'дом', translation: 'Haus', example: '' });
  assert.deepEqual(orient({ word: 'eins', translation: 'zwei', example: '' }, 'ru'), { word: 'eins', translation: 'zwei', example: '' });
});
