import { test } from 'node:test';
import assert from 'node:assert/strict';
import { harness, USERS, AUDIO } from './helpers.js';
import { MENU } from '../src/i18n.js';
import { gradeAnswer } from '../src/bot.js';
import { GRADES, HOUR, MINUTE } from '../../js/srs.js';

const RU_MENU = [MENU.ru.review, MENU.ru.add, MENU.ru.stats, MENU.ru.list, MENU.ru.settings];

test('start, add words (articles are added), review with flashcards', async () => {
  const h = harness();
  await h.send('/start');
  assert.match(h.all()[0].text, /Привет, Ольга! Я помогу учить немецкие слова/);
  assert.deepEqual(h.keyboard(h.all()[0]), RU_MENU);
  assert.deepEqual(h.buttons(h.last()), ['sample']);

  await h.send('das Haus - дом - Das Haus ist groß.\nKatze - кошка');
  assert.match(h.last().text, /Добавлено: 2 слова/);
  assert.match(h.last().text, /<b>die Katze<\/b> <i>\[ˈkat͡sə\]<\/i> — кошка/); // article + IPA from the dictionary

  await h.send(MENU.ru.review);
  const card = h.last();
  assert.match(card.text, /Новое слово/);
  assert.match(card.text, /<b>das Haus<\/b> <i>\[haʊ̯s\]<\/i>/);
  const [show, sound] = h.buttons(card);
  assert.match(show, /^s:/);
  assert.match(sound, /^p:/);

  await h.press(show);
  const edit = h.last('editMessageText');
  assert.match(edit.text, /дом/);
  assert.match(edit.text, /Das Haus ist groß/);
  assert.deepEqual(h.labels(edit).slice(0, 4), ['❌ Снова · 1 мин', '😐 Трудно · 10 мин', '✅ Хорошо · 10 мин', '🚀 Легко · 1 д']);

  const grades = h.buttons(edit).filter((d) => d.startsWith('g:'));
  await h.press(grades[2]);
  assert.equal(h.cardByWord('das Haus').stage, 1);
  assert.equal(h.cardByWord('das Haus').due, h.clock.now + 10 * MINUTE);
  assert.match(h.last('editMessageText').text, /Хорошо · снова через 10 мин/);
  assert.match(h.last().text, /<b>die Katze<\/b>/);

  await h.press(grades[2]); // stale button
  assert.equal(h.cardByWord('das Haus').stage, 1);
  assert.equal(h.last('answerCallbackQuery').text, 'Уже отвечено 👍');
});

test('due reviews come before new words; daily limit for new words', async () => {
  const h = harness();
  await h.send('/start');
  await h.send('eins - один\nzwei - два\ndrei - три');
  await h.db.updateUser(USERS.ru.id, { new_per_day: 1 });
  await h.send('/review');
  await h.press(h.buttons(h.last())[0]);
  await h.press(h.buttons(h.last('editMessageText'))[2]);
  assert.match(h.last().text, /На сейчас всё/);
  assert.match(h.last().text, /Дневной лимит новых слов \(1\) выполнен\. Ещё 2 слова ждут завтра/);
  assert.match(h.last().text, /Следующее повторение через <b>10 мин<\/b>/);

  h.clock.now += 11 * MINUTE;
  await h.send('/review');
  assert.match(h.last().text, /Повторение/);
  assert.match(h.last().text, /eins/);
});

test('typing mode: a missing or wrong article is "almost"', async () => {
  assert.equal(gradeAnswer('das Haus', 'das Haus'), GRADES.GOOD);
  assert.equal(gradeAnswer('Haus', 'das Haus'), GRADES.HARD);
  assert.equal(gradeAnswer('der Haus', 'das Haus'), GRADES.HARD);
  assert.equal(gradeAnswer('Hund', 'das Haus'), GRADES.AGAIN);
  assert.equal(gradeAnswer('дом', 'дом, здание'), GRADES.GOOD);

  const h = harness();
  await h.send('/start');
  await h.send('das Haus - дом');
  await h.db.updateUser(USERS.ru.id, { mode: 'type', direction: 'reverse' });
  await h.send('/review');
  assert.match(h.last().text, /Напишите слово/);
  await h.send('Haus');
  assert.ok(h.all().some((m) => /Почти! Правильно: <b>das Haus<\/b>/.test(m.text)));
  assert.equal(h.cardByWord('das Haus').stage, 1); // Hard counts as remembered
  assert.equal(h.cardByWord('das Haus').last_reviewed, h.clock.now);

  h.clock.now += 11 * MINUTE;
  await h.send('/review');
  await h.send('Hund');
  assert.ok(h.all().some((m) => /Правильный ответ: <b>das Haus/.test(m.text) && /Следующее повторение через 1 мин</.test(m.text)));
  assert.equal(h.cardByWord('das Haus').stage, 0);
});

test('a menu button during a typed answer cancels the question', async () => {
  const h = harness();
  await h.send('/start');
  await h.send('der Hund - собака');
  await h.db.updateUser(USERS.ru.id, { mode: 'type' });
  await h.send('/review');
  await h.send(MENU.ru.stats);
  assert.match(h.last().text, /Мой прогресс/);
  await h.send('die Maus - мышь');
  assert.match(h.last().text, /Добавлено: <b>die Maus<\/b> <i>\[maʊ̯s\]<\/i> — мышь/);
});

test('multiple choice', async () => {
  const h = harness();
  await h.send('/start');
  await h.press('sample');
  assert.match(h.last().text, /Добавлено: 12 слов/);
  assert.ok(h.cardByWord('das Haus'));
  assert.equal(h.cardByWord('das Haus').translation, 'дом');
  await h.db.updateUser(USERS.ru.id, { mode: 'choice' });
  await h.send('/review');
  const msg = h.last();
  const opts = h.buttons(msg).filter((d) => d.startsWith('c:'));
  assert.equal(opts.length, 4);
  const correct = opts[0].split(':')[5];
  await h.press(opts[Number(correct)], msg);
  assert.match(h.last('editMessageText').text, /Верно/);
  assert.equal(h.db._state.log.at(-1).grade, 2);
});

test('settings: learning language, auto-translation, mode, limits, time zone; list, find, delete, export, stats', async () => {
  const h = harness();
  await h.send('/start');
  await h.send('/settings');
  assert.match(h.last().text, /Учу: <b>🇩🇪 немецкий<\/b>/);
  assert.match(h.last().text, /Автоперевод: <b>вкл<\/b>/);
  await h.press('set:learn');
  assert.equal(h.userState().learn, 'ru');
  assert.match(h.last('editMessageText').text, /Учу: <b>🇷🇺 русский<\/b>/);
  await h.press('set:learn');
  await h.press('set:tr');
  assert.equal(h.userState().auto_translate, false);
  await h.press('set:tr');
  await h.press('set:mode');
  assert.equal(h.userState().mode, 'choice');
  await h.press('set:new:5');
  assert.equal(h.userState().new_per_day, 25);
  assert.match(h.last('editMessageText').text, /Напоминание: <b>каждый день в 09:00<\/b>/);
  await h.press('set:at:60');
  assert.equal(h.userState().remind_minute, 10 * 60);
  assert.ok(h.labels(h.last('editMessageText')).includes('🕘 10:00'));
  await h.press('set:remind');
  assert.equal(h.userState().remind, false);
  assert.match(h.last('editMessageText').text, /Напоминание: <b>выкл<\/b>/);
  await h.send('/timezone +3');
  assert.equal(h.userState().tz_offset_min, 180);
  await h.send('/timezone banana');
  assert.match(h.last().text, /Например/);

  await h.send('/sample');
  await h.send('/list');
  assert.match(h.last().text, /Мои слова<\/b> \(12\)/);
  await h.send('/find Katze');
  const del = h.buttons(h.last()).find((d) => d.startsWith('d:'));
  await h.press(del);
  assert.equal(h.db._state.cards.length, 11);
  assert.equal(h.last('editMessageText').text, '🗑 Удалено.');

  await h.send('/export');
  assert.equal(h.last('sendDocument').caption, '📦 11 слов');
  await h.send('/stats');
  assert.match(h.last().text, /Слов: <b>11<\/b>/);
  assert.match(h.last().text, /Ближайшие повторения/);
});

test('German interface learns Russian; the interface language can be switched', async () => {
  const h = harness({ user: USERS.de });
  await h.send('/start');
  assert.match(h.all()[0].text, /Hallo, Hans! Ich helfe dir, russische Wörter/);
  assert.ok(h.keyboard(h.all()[0]).includes(MENU.de.review));
  assert.equal(h.userState().learn, 'ru');
  assert.equal(h.userState().tz_offset_min, 60);

  await h.send('/sample');
  assert.match(h.last().text, /12 Wörter hinzugefügt/);
  assert.equal(h.cardByWord('дом').translation, 'das Haus');
  assert.equal(h.cardByWord('дом').example, 'Дом большой.');
  await h.send(MENU.de.review);
  assert.match(h.last().text, /Neues Wort/);
  await h.press(h.buttons(h.last())[0]);
  assert.match(h.last('editMessageText').text, /Wie gut hast du dich erinnert\?/);
  assert.ok(h.labels(h.last('editMessageText')).includes('✅ Gut · 10 Min.'));

  await h.send('/settings');
  await h.press('set:lang');
  await h.press('lang:ru');
  assert.equal(h.userState().lang, 'ru');
  assert.match(h.last().text, /Язык: Русский/);
  assert.ok(h.keyboard(h.last()).includes(MENU.ru.review));
  await h.send(MENU.de.stats); // the old German keyboard still works
  assert.match(h.last().text, /Мой прогресс/);

  // Any other Telegram language gets the Russian interface and learns German.
  h.setUser(USERS.uz);
  await h.send('/start');
  assert.match(h.all().find((m) => m.chat_id === USERS.uz.id).text, /Привет, Sardor/);
  assert.equal(h.userState().learn, 'de');
});

test('a single word becomes a card with article, transcription and sound (Russian interface)', async () => {
  const h = harness();
  await h.send('/start');
  await h.send('Haus');
  let msg = h.last();
  assert.equal(msg.text, '✅ Добавлено: <b>das Haus</b> <i>[haʊ̯s]</i> — дом');
  assert.deepEqual(h.buttons(msg).map((d) => d.split(':')[0]), ['e', 'd', 'p', 'review']);
  assert.equal(h.cardByWord('das Haus').audio_url, AUDIO.haus);

  // A Russian word becomes a German card.
  await h.send('кошка');
  assert.match(h.last().text, /<b>die Katze<\/b> <i>\[ˈkat͡sə\]<\/i> — кошка/);

  // Other forms are saved as the dictionary form, and the user is told so.
  await h.send('Schmetterlinge');
  msg = h.last();
  assert.match(msg.text, /Добавлено: <b>der Schmetterling<\/b> <i>\[ˈʃmɛtɐlɪŋ\]<\/i> — бабочка, мотылёк/);
  assert.match(msg.text, /Записал в словарной форме: Schmetterlinge → der Schmetterling/);
  assert.doesNotMatch(msg.text, /🤖/);
  await h.send('Halten sich');
  assert.match(h.last().text, /<b>sich halten<\/b> — держаться, придерживаться/);
  assert.match(h.last().text, /Halten sich → sich halten/);

  // Not in the dictionary, but both halves are: article from the dictionary, translation by machine.
  await h.send('Einführungsseminar');
  msg = h.last();
  assert.match(msg.text, /<b>das Einführungsseminar<\/b> — вводный семинар\n🤖 Перевод машинный — проверьте его/);
  assert.deepEqual(h.translatorCalls, ['das Einführungsseminar → ru']);
});

test('a word that is already in the list is shown with its progress', async () => {
  const h = harness();
  await h.send('/start');
  await h.send('Haus - дом - Das Haus ist alt.');
  await h.send('Häuser');
  const msg = h.last();
  assert.match(msg.text, /^📌 Уже есть в вашем списке:\n<b>das Haus<\/b> <i>\[haʊ̯s\]<\/i>\nдом\n\n<i>Das Haus ist alt\.<\/i>/);
  assert.match(msg.text, /ещё не изучалось/);
  assert.deepEqual(h.buttons(msg).map((d) => d.split(':')[0]), ['e', 'z', 'd', 'm', 'p']);
  assert.equal(h.db._state.cards.length, 1);

  await h.send('Haus\nKatze');
  assert.match(h.last().text, /Добавлено: <b>die Katze<\/b>/);
  assert.match(h.last().text, /📌 Уже есть в вашем списке: das Haus/);
  await h.send('Haus\nKatze');
  assert.equal(h.last().text, '🤔 Ничего нового не добавлено.\n📌 Уже есть в вашем списке: das Haus, die Katze');
});

test('other meanings: one can be chosen with a button, the progress stays', async () => {
  const h = harness();
  await h.send('/start');
  await h.send('Bank');
  const added = h.last();
  assert.match(added.text, /<b>die Bank<\/b> <i>\[baŋk\]<\/i> — банк; скамейка, скамья/);
  assert.deepEqual(h.labels(added), ['✏️ Изменить', '🗑 Удалить', '🔀 Другие значения', '🔊', '▶️ Начать учить']);
  const card = h.cardByWord('die Bank');

  await h.press(h.button(added, 'Другие значения'));
  let choice = h.last('editMessageText');
  assert.match(choice.text, /Какое значение записать\? 👇$/);
  assert.deepEqual(h.labels(choice), ['банк', 'скамейка, скамья, лавка', 'прилавок', '↩️ Оставить как есть']);
  for (const data of h.buttons(choice)) assert.ok(new TextEncoder().encode(data).length <= 64, data);

  await h.press(h.button(choice, 'Оставить'));
  let view = h.last('editMessageText');
  assert.match(view.text, /банк; скамейка, скамья/);
  assert.equal(h.button(view, 'Другие значения'), h.button(added, 'Другие значения')); // back to the same buttons

  await h.press(h.button(choice, 'скамейка'));
  view = h.last('editMessageText');
  assert.match(view.text, /^✅ Сохранено\.\n\n<b>die Bank<\/b> <i>\[baŋk\]<\/i>\nскамейка, скамья, лавка$/);
  assert.equal(h.cardByWord('die Bank').id, card.id);
  assert.equal(h.cardByWord('die Bank').translation, 'скамейка, скамья, лавка');

  // A learned card keeps its progress and example; its meanings are found through /find, too.
  Object.assign(h.db._state.cards[0], { reps: 3, stage: 2, example: 'Die Bank ist im Park.' });
  await h.send('/find Bank');
  await h.press(h.button(h.last(), 'Другие значения'));
  choice = h.last('editMessageText');
  await h.press(h.button(choice, 'прилавок'));
  const changed = h.cardByWord('die Bank');
  assert.deepEqual([changed.translation, changed.reps, changed.stage, changed.example], ['прилавок', 3, 2, 'Die Bank ist im Park.']);

  // Words without another meaning say so.
  await h.send('Katze');
  await h.send('/find Katze');
  await h.press(h.button(h.last(), 'Другие значения'));
  assert.equal(h.last('answerCallbackQuery').text, 'Других значений в словаре нет.');
});

test('other meanings of a Russian word are other German words', async () => {
  const h = harness();
  await h.send('/start');
  await h.send('der Bogen - лук');
  await h.send('лук');
  const added = h.last();
  assert.match(added.text, /<b>die Zwiebel<\/b> <i>\[ˈt͡sviːbl̩\]<\/i> — лук/);
  await h.press(h.button(added, 'Другие значения'));
  const choice = h.last('editMessageText');
  assert.deepEqual(h.labels(choice), ['der Lauch', 'der Bogen', '↩️ Оставить как есть']);
  await h.press(h.button(choice, 'der Bogen'));
  assert.deepEqual([h.last('answerCallbackQuery').text, h.last('answerCallbackQuery').show_alert], ['«der Bogen» уже есть в вашем списке.', true]);
  assert.ok(h.cardByWord('die Zwiebel'));
  await h.press(h.button(choice, 'der Lauch'));
  assert.equal(h.cardByWord('der Lauch').translation, 'лук');
  assert.equal(h.cardByWord('die Zwiebel'), undefined);

  // Articles decide between nouns that are spelled alike.
  await h.send('Band');
  await h.press(h.button(h.last(), 'Другие значения'));
  assert.ok(h.labels(h.last('editMessageText')).includes('das Band — лента; связь, узы'));
  await h.press(h.button(h.last('editMessageText'), 'der Band'));
  assert.equal(h.cardByWord('der Band').translation, 'том');
  await h.press('w:00000000-0000-4000-8000-000000000000:abc:0');
  assert.equal(h.last('answerCallbackQuery').text, 'Это слово удалено.');
});

test('a misspelt word is not saved: the bot suggests similar words', async () => {
  const h = harness();
  await h.send('/start');
  await h.send('Vorgesmack');
  let msg = h.last();
  assert.match(msg.text, /^❓ «Vorgesmack» — этого нет в словаре\. Проверьте написание\./);
  assert.match(msg.text, /<code>Vorgesmack - перевод<\/code>/);
  assert.match(msg.text, /Возможно, вы имели в виду 👇$/);
  assert.deepEqual(h.labels(msg), ['der Vorgeschmack — предвкушение', '🤖 Перевести машинно']);
  assert.equal(h.db._state.cards.length, 0);
  assert.equal(h.translatorCalls.length, 0);

  await h.press(h.button(msg, 'Vorgeschmack'));
  assert.match(h.last('editMessageText').text, /Добавлено: <b>der Vorgeschmack<\/b> <i>\[.+\]<\/i> — предвкушение/);
  assert.equal(h.cardByWord('der Vorgeschmack').translation, 'предвкушение');
  await h.press(h.button(msg, 'Vorgeschmack')); // pressed twice
  assert.equal(h.last('answerCallbackQuery').text, '«der Vorgeschmack» уже есть в вашем списке.');

  // Nothing similar: machine translation only if the user asks for it.
  await h.send('qwzxv');
  msg = h.last();
  assert.doesNotMatch(msg.text, /Возможно/);
  assert.deepEqual(h.labels(msg), ['🤖 Перевести машинно']);
  await h.press(h.buttons(msg)[0]);
  assert.match(h.last('editMessageText').text, /<b>qwzxv<\/b> — квзкв\n🤖 Перевод машинный/);
  await h.send('boom');
  await h.press(h.buttons(h.last())[0]);
  assert.equal(h.last('answerCallbackQuery').text, 'Сейчас не получается перевести. Отправьте в виде: слово - перевод');
  assert.equal(h.last('answerCallbackQuery').show_alert, true);
});

test('a list with unknown words: the others are saved, every unknown one gets its own buttons', async () => {
  const h = harness();
  await h.send('/start');
  await h.send('Haus\nVorgesmack\nFahrrad\nqwzxv\nSchmeterling\nEinführungsseminar\ndas boom Haus');
  const [first, second] = h.all().slice(-2);
  assert.match(first.text, /Добавлено: 3 слова/);
  assert.match(first.text, /• <b>das Fahrrad<\/b> <i>\[ˈfaːɐ̯ˌʁaːt\]<\/i> — велосипед/);
  assert.match(first.text, /• <b>das Einführungsseminar<\/b> — вводный семинар 🤖/);
  assert.match(first.text, /🤖 — машинный перевод, проверьте его/);
  assert.match(first.text, /Не удалось перевести: das boom Haus/);
  assert.match(second.text, /Этих слов нет в словаре\. Проверьте написание:\n1\. Vorgesmack\n2\. qwzxv\n3\. Schmeterling/);
  assert.deepEqual(h.labels(second), ['1. der Vorgeschmack — предвкушение', '2. 🤖 Перевести машинно', '3. der Schmetterling — бабочка, мотылёк']);

  // Every word is answered for itself: its buttons go away, the others stay.
  await h.press(h.button(second, 'Schmetterling'), second);
  assert.match(h.last().text, /Добавлено: <b>der Schmetterling<\/b>/);
  const rest = h.last('editMessageReplyMarkup');
  assert.deepEqual(h.labels(rest), ['1. der Vorgeschmack — предвкушение', '2. 🤖 Перевести машинно']);
  await h.press(h.button(rest, '2.'), rest);
  assert.match(h.last().text, /<b>qwzxv<\/b> — квзкв/);
  assert.deepEqual(h.labels(h.last('editMessageReplyMarkup')), ['1. der Vorgeschmack — предвкушение']);
  assert.equal(h.db._state.cards.length, 5);
});

test('notes about own pairs and phrases: probable typing mistakes', async () => {
  const h = harness();
  await h.send('/start');
  await h.send('der Haus - дом');
  assert.match(h.last().text, /<b>der Haus<\/b> — дом\n🔎 Возможно, опечатка: der Haus → das Haus/);
  await h.send('Ich habe heute keine Zeid');
  assert.match(h.last().text, /🤖 Перевод машинный.*\n⚠️ Нет в словаре, проверьте написание: Zeid$/);
});

test('if the dictionary cannot be reached, own pairs are saved and the rest is named', async () => {
  const h = harness();
  await h.send('/start');
  h.db.findEntries = async () => {
    throw new Error('connection lost');
  };
  const { error } = console;
  console.error = () => {};
  try {
    await h.send('Hund\nHaus - дом\nKatze, Maus\nкошка - die Katze');
    assert.match(h.last().text, /Добавлено: 2 слова/);
    assert.match(h.last().text, /⚠️ Словарь сейчас не отвечает\. Попробуйте ещё раз через минуту: Hund, Katze, Maus/);
    assert.equal(h.cardByWord('Haus').enriched, false); // the background job completes it later
    assert.equal(h.cardByWord('die Katze').translation, 'кошка');
    await h.send('Hund');
    assert.match(h.last().text, /^⚠️ Словарь сейчас не отвечает/);

    await h.send('/find Haus');
    await h.press(h.button(h.last(), 'Изменить'));
    await h.send('домик');
    assert.match(h.last().text, /Сохранено/);
    assert.equal(h.cardByWord('Haus').translation, 'домик');
  } finally {
    console.error = error;
  }
});

test('German interface: words are saved Russian-first', async () => {
  const h = harness({ user: USERS.de });
  await h.send('/start');
  await h.send('кошками');
  assert.match(h.last().text, /Hinzugefügt: <b>кошка<\/b> <i>\[ко́шка\]<\/i> — die Katze/);
  assert.match(h.last().text, /In der Grundform gespeichert: кошками → кошка/);
  await h.send('Haus');
  assert.match(h.last().text, /Hinzugefügt: <b>дом<\/b> — das Haus/);
  assert.equal(h.cardByWord('дом').audio_url, AUDIO.dom);
  // A manual pair typed the other way round is turned around.
  await h.send('die Maus - мышь');
  assert.equal(h.cardByWord('мышь').translation, 'die Maus');
  // Another meaning of a Russian word: the word stays, its translation changes.
  await h.send('лук');
  assert.match(h.last().text, /<b>лук<\/b> — die Zwiebel, der Lauch/);
  await h.press(h.button(h.last(), 'Andere Bedeutungen'));
  await h.press(h.button(h.last('editMessageText'), 'der Bogen'));
  assert.equal(h.cardByWord('лук').translation, 'der Bogen');
  await h.send('превет');
  assert.match(h.last().text, /„превет“ steht nicht im Wörterbuch/);
  assert.match(h.labels(h.last())[0], /^привет — hallo/);
});

test('with auto-translation off the bot asks for "word - translation"', async () => {
  const h = harness();
  await h.send('/start');
  await h.db.updateUser(USERS.ru.id, { auto_translate: false });
  await h.send('Haus');
  assert.match(h.last().text, /Автоперевод выключен/);
  assert.equal(h.db._state.cards.length, 0);
});

test('edit a word: rename (re-oriented), duplicate check, bad format, cancel', async () => {
  const h = harness();
  await h.send('/start');
  await h.send('Apfel - яблоко\nder Hund - собака');
  await h.send('/find Apfel');
  const editBtn = h.buttons(h.last()).find((d) => d.startsWith('e:'));
  await h.press(editBtn);
  assert.match(h.last().text, /Отправьте только новый перевод или всё одной строкой/);
  assert.match(h.last().text, /<code>der Apfel - яблоко<\/code>/);

  await h.send('Birne'); // a word in the same language is no translation
  assert.match(h.last().text, /Отправьте в виде/);
  await h.send('der Hund - собака');
  assert.match(h.last().text, /Слово «der Hund» уже есть/);
  await h.send('дом - Haus - Das Haus ist alt.'); // typed Russian-first: turned around, article added
  assert.match(h.last().text, /Сохранено/);
  const card = h.cardByWord('das Haus');
  assert.ok(card);
  assert.equal(card.translation, 'дом');
  assert.equal(card.phonetic, '[haʊ̯s]');
  assert.equal(h.userState().pending, null);

  await h.press(editBtn);
  await h.send('/cancel');
  assert.equal(h.userState().pending, null);

  // Only a new translation: word, example and sound stay.
  await h.press(editBtn);
  await h.send('домик, здание');
  const edited = h.cardByWord('das Haus');
  assert.deepEqual([edited.id, edited.translation, edited.example, edited.audio_url], [card.id, 'домик, здание', 'Das Haus ist alt.', AUDIO.haus]);

  // Pressed "edit" and left: a word sent an hour later is a new word.
  await h.press(editBtn);
  h.clock.now += HOUR;
  await h.send('кошка');
  assert.match(h.last().text, /Добавлено: <b>die Katze<\/b>/);
  assert.equal(h.cardByWord('das Haus').translation, 'домик, здание');
  assert.equal(h.userState().pending, null);
});

test('pronunciation is uploaded once, then sent by Telegram file id', async () => {
  const h = harness();
  await h.send('/start');
  await h.send('Haus');
  const id = h.cardByWord('das Haus').id;
  await h.press(`p:${id}`);
  assert.deepEqual(h.audioDownloads, [AUDIO.haus]);
  assert.equal(h.last('sendVoice').voice.constructor.name, 'InputFile');
  const fileId = h.cardByWord('das Haus').audio_file_id;
  assert.match(fileId, /^VOICE-/);
  await h.press(`p:${id}`);
  assert.equal(h.last('sendVoice').voice, fileId);
  assert.equal(h.audioDownloads.length, 1);

  const h2 = harness({ failMethods: ['sendVoice'] });
  await h2.send('/start');
  await h2.send('Haus');
  await h2.press(`p:${h2.cardByWord('das Haus').id}`);
  assert.equal(h2.last('sendAudio').title, 'das Haus');

  await h.send('am besten');
  await h.press(`p:${h.cardByWord('am besten').id}`);
  assert.equal(h.last('answerCallbackQuery').text, 'Для этого слова нет произношения.');
});

test('reset progress and list pagination', async () => {
  const h = harness();
  await h.send('/start');
  await h.send(Array.from({ length: 25 }, (_, i) => `wort${i} - слово${i}`).join('\n'));
  await h.send('/list');
  assert.match(h.last().text, /стр\. 1\/2/);
  assert.doesNotMatch(h.last().text, /<i><\/i>/);
  assert.deepEqual(h.buttons(h.last()), ['l:1']);
  await h.press('l:1');
  assert.match(h.last('editMessageText').text, /стр\. 2\/2/);

  await h.send('/review');
  await h.press(h.buttons(h.last())[0]);
  await h.press(h.buttons(h.last('editMessageText'))[2]);
  const graded = h.db._state.cards.find((c) => c.reps === 1);
  await h.press(`z:${graded.id}`);
  assert.equal(h.db._state.cards.find((c) => c.id === graded.id).reps, 0);
  assert.match(h.last('answerCallbackQuery').text, /Прогресс сброшен/);
});

test('wipe all words asks for confirmation', async () => {
  const h = harness();
  await h.send('/start');
  await h.send('eins - один');
  await h.press('wipe');
  assert.deepEqual(h.buttons(h.last()), ['wipe:yes', 'wipe:no']);
  await h.press('wipe:no');
  assert.equal(h.db._state.cards.length, 1);
  await h.press('wipe:yes');
  assert.equal(h.db._state.cards.length, 0);
});

test('group chats are ignored; unknown buttons, commands and stickers are answered', async () => {
  const h = harness();
  await h.send('/start', { chat: { id: -100, type: 'group', title: 'g' } });
  assert.equal(h.last().text, 'Напишите мне в личные сообщения 🙂');
  await h.send('eins - один', { chat: { id: -100, type: 'group', title: 'g' } });
  assert.equal(h.db._state.cards.length, 0);

  await h.send('/start');
  await h.press('old:button');
  assert.equal(h.last('answerCallbackQuery').text, 'Эта кнопка больше не активна.');
  await h.send('/nonsense');
  assert.match(h.last().text, /Неизвестная команда/);
  await h.bot.handleUpdate({ update_id: 999, message: { message_id: 999, date: 0, chat: { id: USERS.ru.id, type: 'private' }, from: USERS.ru, sticker: { file_id: 'x', file_unique_id: 'x', type: 'regular', width: 1, height: 1, is_animated: false, is_video: false } } });
  assert.match(h.last().text, /Не нашёл слов/);
});

test('switching from typing to flashcards drops the unanswered question', async () => {
  const h = harness();
  await h.send('/start');
  await h.send('der Hund - собака\ndie Sonne - солнце');
  await h.db.updateUser(USERS.ru.id, { mode: 'type' });
  await h.send('/review');
  assert.equal(h.userState().pending.type, 'answer');
  await h.press('set:mode'); // type → flip
  await h.press('review');
  assert.equal(h.userState().pending, null);
  await h.send('die Maus - мышь');
  assert.match(h.last().text, /Добавлено: <b>die Maus<\/b> <i>\[maʊ̯s\]<\/i> — мышь/);
});
