import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTranslator, isSentence, splitArticle, stripArticle, langOf, mapLimit, refusal } from '../src/translate.js';
import { createAudioFetcher, USER_AGENT } from '../src/audio.js';

const response = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
const matches = (...list) => list.map((translation) => ({ translation, match: 0.99 }));

test('MyMemory: picks a usable answer in the target language', async () => {
  const urls = [];
  const answers = {
    Haus: { responseStatus: 200, responseData: { translatedText: 'Дом ' } },
    дом: { responseStatus: 200, responseData: { translatedText: '   WOHNSITZ' }, matches: matches('WOHNSITZ', 'дом', 'das Haus', 'Haus') },
    'wie geht es dir': { responseStatus: 200, responseData: {}, matches: [...matches('как дела', 'Как дела?', 'как твои дела', 'всё путём, шеф'), { translation: 'идти', match: 0.5 }] },
    'Karl Marx': { responseStatus: 200, responseData: { translatedText: 'Карл Маркс' } },
    'Ich habe keine Zeit.': { responseStatus: 200, responseData: { translatedText: 'У меня нет времени.' } },
    same: { responseStatus: 200, responseData: { translatedText: 'Same' } },
    quote: { responseStatus: 200, responseData: { translatedText: 'это &amp; то' } },
    quota: { responseStatus: 429, quotaFinished: true, responseData: { translatedText: 'MYMEMORY WARNING' } },
  };
  const fetch = async (url) => {
    urls.push(url);
    const answer = answers[new URL(url).searchParams.get('q')];
    return answer ? response(200, answer) : response(500, {});
  };
  const translate = createTranslator({ fetch, email: 'bot@example.com' });
  assert.equal(await translate('Haus', 'ru'), 'дом'); // trimmed, Russian nouns with a small letter
  assert.match(await translate('дом', 'de'), /Haus$/); // shouting and answers in the wrong language are skipped
  assert.equal(await translate('wie geht es dir', 'ru'), 'как дела'); // the answer that the others resemble most
  assert.equal(await translate('Karl Marx', 'ru'), 'Карл Маркс');
  assert.equal(await translate('Ich habe keine Zeit.', 'ru'), 'У меня нет времени.');
  assert.equal(await translate('same', 'de'), null);
  assert.equal(await translate('quote', 'ru'), 'это & то');
  assert.equal(await translate('  ', 'ru'), null);
  await assert.rejects(translate('quota', 'ru'), /status 429/);
  await assert.rejects(translate('error', 'ru'), /HTTP 500/);
  const u = new URL(urls[0]);
  assert.equal(u.searchParams.get('langpair'), 'de|ru');
  assert.equal(u.searchParams.get('de'), 'bot@example.com');
});

test('MyMemory: marks of other translation programs are removed', async () => {
  const answers = {
    'Ich habe morgen einen Termin beim Arzt': [{ translation: 'Завтра я иду на #прием# к врачу.', match: 0.95 }, { translation: 'Завтра у меня назначена встреча с врачом', match: 0.85 }],
    Startseite: matches('<b>главная страница</b>'),
    'neue Nachrichten': matches('{0} новые  &lt;i&gt;сообщения&lt;/i&gt;'),
    'Ich lerne C#': matches('Я учу C#'),
  };
  const fetch = async (url) => response(200, { responseStatus: 200, responseData: {}, matches: answers[new URL(url).searchParams.get('q')] });
  const translate = createTranslator({ fetch });
  assert.equal(await translate('Ich habe morgen einen Termin beim Arzt', 'ru'), 'Завтра я иду на прием к врачу');
  assert.equal(await translate('Startseite', 'ru'), 'главная страница');
  assert.equal(await translate('neue Nachrichten', 'ru'), 'новые сообщения');
  assert.equal(await translate('Ich lerne C#', 'ru'), 'я учу C#'); // the user's own "#" stays
});

test('MyMemory: an answer that repeats the question keeps the rest, a sentence gets its capital letter', async () => {
  const answers = {
    'Schönen Feierabend': matches('Schönen Feierabend (Хорошего вечера после рабочего дня)'),
    'Star Trek sehen': matches('смотреть «Звёздный путь» (Star Trek sehen)'),
    'gute Fahrt': matches('gute Fahrt – счастливого пути'),
    'Deep Purple hören': matches('слушать группу Deep Purple hören'),
    'Ich habe heute Zahnschmerzen': matches('у меня сегодня болит зуб'),
    'У меня болит зуб': matches('ich habe Zahnschmerzen'),
  };
  const fetch = async (url) => response(200, { responseStatus: 200, responseData: {}, matches: answers[new URL(url).searchParams.get('q')] });
  const translate = createTranslator({ fetch });
  assert.equal(await translate('Schönen Feierabend', 'ru'), 'хорошего вечера после рабочего дня');
  assert.equal(await translate('Star Trek sehen', 'ru'), 'смотреть «Звёздный путь»');
  assert.equal(await translate('gute Fahrt', 'ru'), 'счастливого пути');
  assert.equal(await translate('Deep Purple hören', 'ru'), 'слушать группу Deep Purple hören'); // part of the answer, not a repetition
  assert.equal(await translate('Ich habe heute Zahnschmerzen', 'ru'), 'У меня сегодня болит зуб');
  assert.equal(await translate('У меня болит зуб', 'de'), 'Ich habe Zahnschmerzen');
});

test('MyMemory: one more try if the service is busy, none if the daily quota is used up', async () => {
  let asked = 0;
  const busy = (times, body = {}) => createTranslator({
    pauseMs: 1,
    fetch: async () => (++asked <= times ? response(429, body) : response(200, { responseStatus: 200, responseData: { translatedText: 'кошка' } })),
  });
  assert.equal(await busy(1)('Katze', 'ru'), 'кошка');
  assert.equal(asked, 2);
  asked = 0;
  await assert.rejects(busy(9)('Katze', 'ru'), /HTTP 429/);
  assert.equal(asked, 2);
  asked = 0;
  const quota = { quotaFinished: null, responseDetails: 'MYMEMORY WARNING: YOU USED ALL AVAILABLE FREE TRANSLATIONS FOR TODAY.' };
  await assert.rejects(busy(9, quota)('Katze', 'ru'), /HTTP 429/);
  assert.equal(asked, 1);
  // through the database: the status comes with the answer
  const relayed = [];
  const translate = createTranslator({
    pauseMs: 1,
    relay: async () => {
      relayed.push('relay');
      if (relayed.length === 1) throw refusal(429, null, 'MyMemory through the database: HTTP 429');
      return { responseStatus: 200, responseData: { translatedText: 'собака' } };
    },
    fetch: async () => (relayed.push('direct'), response(500, {})),
  });
  assert.equal(await translate('Hund', 'ru'), 'собака');
  assert.deepEqual(relayed, ['relay', 'direct', 'relay']);
});

test('MyMemory: the request goes through the database first, then directly', async () => {
  const asked = [];
  const answer = (text) => ({ responseStatus: 200, responseData: { translatedText: text } });
  const relay = async (q, from, to, email) => {
    asked.push(`relay ${q} ${from}>${to} ${email}`);
    if (q === 'Hund') throw new Error('timeout');
    return q === 'Maus' ? { ...answer('MYMEMORY WARNING'), quotaFinished: true } : answer('кошка');
  };
  const fetch = async (url) => {
    asked.push(`direct ${new URL(url).searchParams.get('q')}`);
    return response(200, answer('собака'));
  };
  const translate = createTranslator({ fetch, relay });
  assert.equal(await translate('Katze', 'ru'), 'кошка');
  assert.equal(await translate('Hund', 'ru'), 'собака');
  assert.equal(await translate('Maus', 'ru'), 'собака'); // the database's quota for today is used up
  assert.deepEqual(asked, ['relay Katze de>ru undefined', 'relay Hund de>ru undefined', 'direct Hund', 'relay Maus de>ru undefined', 'direct Maus']);
});

test('language and article helpers', () => {
  assert.equal(langOf('Haus'), 'de');
  assert.equal(langOf('дом'), 'ru');
  assert.equal(langOf('ob-havo'), 'de');
  assert.deepEqual(splitArticle('Das Haus'), { article: 'das', rest: 'Haus' });
  assert.deepEqual(splitArticle('Haus'), { article: '', rest: 'Haus' });
  assert.equal(stripArticle('die Katze'), 'Katze');
  assert.equal(stripArticle('Diesel'), 'Diesel');
  assert.equal(isSentence('Ich habe heute keine Zeit'), true);
  assert.equal(isSentence('Hilfe!'), true);
  assert.equal(isSentence('Guten Appetit'), false);
  assert.equal(isSentence('heute keine Zeit haben'), false);
});

test('mapLimit keeps order and limits concurrency', async () => {
  let active = 0;
  let peak = 0;
  const out = await mapLimit([1, 2, 3, 4, 5, 6], 2, async (x) => {
    active++;
    peak = Math.max(peak, active);
    await new Promise((r) => setTimeout(r, 5));
    active--;
    return x * 2;
  });
  assert.deepEqual(out, [2, 4, 6, 8, 10, 12]);
  assert.equal(peak, 2);
});

test('recordings are downloaded with a User-Agent and a size limit', async () => {
  let seen;
  const ok = createAudioFetcher({
    fetch: async (_url, init) => {
      seen = init.headers['User-Agent'];
      return { ok: true, status: 200, arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer };
    },
  });
  assert.deepEqual([...(await ok('https://upload.wikimedia.org/x.mp3'))], [1, 2, 3]);
  assert.equal(seen, USER_AGENT);
  const big = createAudioFetcher({ maxBytes: 2, fetch: async () => ({ ok: true, status: 200, arrayBuffer: async () => new Uint8Array(3).buffer }) });
  await assert.rejects(big('https://upload.wikimedia.org/x.mp3'), /size/);
  const missing = createAudioFetcher({ fetch: async () => ({ ok: false, status: 404 }) });
  await assert.rejects(missing('https://upload.wikimedia.org/x.mp3'), /HTTP 404/);
});
