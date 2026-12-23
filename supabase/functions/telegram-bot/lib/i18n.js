// GENERATED from bot/src/i18n.js by bot/scripts/build-edge.mjs — edit the source file, then run `npm run build:edge` in bot/.
// All user-facing texts. The bot is a German ↔ Russian trainer with a Russian (default) or German interface.
// Use t(lang, key, ...args): string arguments are HTML-escaped automatically.
// Use tRaw() only when an argument is already safe HTML.
import { DEFAULT_INTERVALS, formatInterval } from './srs.js';

export const LANGS = ['ru', 'de'];
export const LANG_NAMES = { ru: 'Русский', de: 'Deutsch' };
export const LANG_FLAGS = { ru: '🇷🇺', de: '🇩🇪' };
/** The language a user learns (the "word" side of a card): German or Russian. */
export const LEARN = ['de', 'ru'];

export function esc(s) {
  return String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
}

/** Interface language from Telegram's language_code: German for German users, Russian for everyone else. */
export function pickLang(code) {
  return String(code || '').toLowerCase().startsWith('de') ? 'de' : 'ru';
}

/** Default language to learn: German speakers learn Russian, everyone else learns German. */
export const pickLearn = (lang) => (lang === 'de' ? 'ru' : 'de');

function ruPlural(n, one, few, many) {
  const n10 = n % 10;
  const n100 = n % 100;
  if (n10 === 1 && n100 !== 11) return one;
  if (n10 >= 2 && n10 <= 4 && (n100 < 12 || n100 > 14)) return few;
  return many;
}

const COUNT = {
  word: {
    ru: (n) => `${n} ${ruPlural(n, 'слово', 'слова', 'слов')}`,
    de: (n) => `${n} ${n === 1 ? 'Wort' : 'Wörter'}`,
  },
  review: {
    ru: (n) => `${n} ${ruPlural(n, 'повторение', 'повторения', 'повторений')}`,
    de: (n) => `${n} ${n === 1 ? 'Wiederholung' : 'Wiederholungen'}`,
  },
  day: {
    ru: (n) => `${n} ${ruPlural(n, 'день', 'дня', 'дней')}`,
    de: (n) => `${n} ${n === 1 ? 'Tag' : 'Tage'}`,
  },
};
export const count = (lang, what, n) => (COUNT[what][lang] ?? COUNT[what].ru)(n);

const UNITS = {
  ru: { m: ' мин', h: ' ч', d: ' д', mo: ' мес', y: ' г' },
  de: { m: ' Min.', h: ' Std.', d: ' Tg.', mo: ' Mon.', y: ' J.' },
};

/** "10 мин" / "10 Min." */
export function fmtInterval(lang, ms) {
  const s = formatInterval(ms);
  const m = s.match(/^(<?)([\d.]+)(mo|y|d|h|m)$/);
  if (!m) return s;
  return `${m[1]}${m[2].replace('.', ',')}${(UNITS[lang] ?? UNITS.ru)[m[3]]}`;
}

const intervalsLine = (lang) => DEFAULT_INTERVALS.map((ms) => fmtInterval(lang, ms)).join(' → ');

export const MENU = {
  ru: { review: '📚 Повторить', add: '➕ Добавить слова', stats: '📊 Статистика', list: '📋 Мои слова', settings: '⚙️ Настройки' },
  de: { review: '📚 Wiederholen', add: '➕ Wörter hinzufügen', stats: '📊 Statistik', list: '📋 Meine Wörter', settings: '⚙️ Einstellungen' },
};

/** All labels of one menu button across languages (old keyboards keep working after a language switch). */
export const menuLabels = (key) => LANGS.map((l) => MENU[l][key]);
export const isMenuLabel = (text) => LANGS.some((l) => Object.values(MENU[l]).includes(text));

const WEEKDAYS = {
  ru: ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'],
  de: ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'],
};
export const weekday = (lang, i) => (WEEKDAYS[lang] ?? WEEKDAYS.ru)[i];

const S = {
  // ---------- general ----------
  greet: {
    ru: (name) => `👋 Привет, ${name}! Я помогу учить немецкие слова методом <b>интервальных повторений</b>: каждое слово возвращается прямо перед тем, как вы его забудете.`,
    de: (name) => `👋 Hallo, ${name}! Ich helfe dir, russische Wörter mit <b>verteilter Wiederholung</b> zu lernen: Jedes Wort kommt zurück, kurz bevor du es vergessen würdest.`,
  },
  help: {
    ru: () => `<b>Как это работает</b>

1️⃣ Отправьте мне слово — немецкое или русское, — и я сам найду перевод, артикль и произношение:
<code>Haus</code> → <b>das Haus</b> [haʊ̯s] — дом
<code>кошка</code> → <b>die Katze</b> [ˈkat͡sə] — кошка
Подойдёт любая форма (<code>Häuser</code>, <code>ging</code>), выражение (<code>Pause machen</code>) или целый список. Если у слова несколько значений, нужное можно выбрать кнопкой 🔀.
Или со своим переводом, по одному на строке:
<code>lernen - учить - Ich lerne Deutsch.</code>

2️⃣ Нажмите <b>${MENU.ru.review}</b> и оцените, насколько хорошо вы вспомнили слово:
❌ <b>Снова</b> – забыл, слово вернётся через минуту
😐 <b>Трудно</b> – тот же интервал ещё раз
✅ <b>Хорошо</b> – следующий шаг
🚀 <b>Легко</b> – через шаг

3️⃣ Каждое слово возвращается через растущие интервалы:
${intervalsLine('ru')}

🔔 Каждый день в выбранное время я напомню, что пора заниматься (/remind).

/list – мои слова · /find – поиск и правка · /stats – прогресс · /settings – настройки · /export – экспорт

📖 Словарь: <a href="https://de.wiktionary.org">Викисловарь</a> и <a href="https://en.openrussian.org">OpenRussian</a>, произношение: <a href="https://commons.wikimedia.org">Wikimedia Commons</a> (CC BY-SA). Чего нет в словаре, переводит <a href="https://mymemory.translated.net">MyMemory</a> — такие слова отмечены 🤖.`,
    de: () => `<b>So funktioniert es</b>

1️⃣ Schick mir ein Wort – auf Russisch oder Deutsch – und ich finde selbst die Übersetzung und die Aussprache:
<code>кошка</code> → <b>кошка</b> [ко́шка] — die Katze
<code>Haus</code> → <b>дом</b> — das Haus
Jede Form ist recht (<code>кошки</code>, <code>шёл</code>), auch Ausdrücke (<code>как дела</code>) und ganze Listen. Hat ein Wort mehrere Bedeutungen, wählst du die passende mit 🔀.
Oder mit eigener Übersetzung, eins pro Zeile:
<code>учить - lernen - Я учу немецкий.</code>

2️⃣ Drück <b>${MENU.de.review}</b> und bewerte, wie gut du dich erinnert hast:
❌ <b>Nochmal</b> – vergessen, kommt in einer Minute wieder
😐 <b>Schwer</b> – derselbe Abstand noch einmal
✅ <b>Gut</b> – nächste Stufe
🚀 <b>Leicht</b> – eine Stufe überspringen

3️⃣ Jedes Wort kommt nach immer längeren Abständen zurück:
${intervalsLine('de')}

🔔 Ich erinnere dich jeden Tag zur gewählten Uhrzeit ans Lernen (/remind).

/list – meine Wörter · /find – suchen &amp; bearbeiten · /stats – Fortschritt · /settings – Einstellungen · /export – Export

📖 Wörterbuch: <a href="https://de.wiktionary.org">Wiktionary</a> und <a href="https://en.openrussian.org">OpenRussian</a>, Aussprache: <a href="https://commons.wikimedia.org">Wikimedia Commons</a> (CC BY-SA). Was nicht im Wörterbuch steht, übersetzt <a href="https://mymemory.translated.net">MyMemory</a> – diese Wörter sind mit 🤖 markiert.`,
  },
  first_words: {
    ru: 'Отправьте мне первые слова или попробуйте примеры 👇',
    de: 'Schick mir deine ersten Wörter oder probier die Beispiele aus 👇',
  },
  btn_samples: { ru: '✨ Добавить примеры слов', de: '✨ Beispielwörter hinzufügen' },
  cancelled: { ru: 'Хорошо, отменено.', de: 'Okay, abgebrochen.' },
  unknown_cmd: { ru: 'Неизвестная команда. Смотрите /help', de: 'Unbekannter Befehl. Siehe /help' },
  inactive_btn: { ru: 'Эта кнопка больше не активна.', de: 'Diese Schaltfläche ist nicht mehr aktiv.' },
  private_only: { ru: 'Напишите мне в личные сообщения 🙂', de: 'Schreib mir bitte in einem privaten Chat 🙂' },

  // ---------- adding words ----------
  add_help: {
    ru: (max) => `Отправьте мне слова — по одному на строке:

<code>Haus
кошка
lernen - учить - Ich lerne Deutsch.</code>

Просто слово или выражение, немецкое или русское, в любой форме — я сам найду перевод, артикль и произношение.
Или в формате <i>слово - перевод - пример</i> (пример необязателен).
Несколько переводов: <code>schnell - быстрый, скорый</code>

Можно вставить до ${max} строк за раз, например два столбца из Excel.`,
    de: (max) => `Schick mir Wörter – eins pro Zeile:

<code>кошка
Haus
учить - lernen - Я учу немецкий.</code>

Nur das Wort oder den Ausdruck, russisch oder deutsch, in jeder Form – ich finde Übersetzung und Aussprache selbst.
Oder im Format <i>Wort - Übersetzung - Beispiel</i> (das Beispiel ist optional).
Mehrere Übersetzungen: <code>быстрый - schnell, rasch</code>

Du kannst bis zu ${max} Zeilen auf einmal senden, z. B. zwei Spalten aus Excel.`,
  },
  nothing_parsed: {
    ru: 'Не нашёл слов. Отправьте слово или <code>слово - перевод</code>, по одному на строке.\n\nПример:\n<code>die Katze - кошка</code>',
    de: 'Ich habe keine Wörter gefunden. Schick ein Wort oder <code>Wort - Übersetzung</code>, eins pro Zeile.\n\nBeispiel:\n<code>кошка - die Katze</code>',
  },
  too_many: {
    ru: (n, max) => `Здесь ${n} ${ruPlural(n, 'строка', 'строки', 'строк')} — отправляйте не больше ${max} за раз.`,
    de: (n, max) => `Das sind ${n} Zeilen – bitte schick höchstens ${max} auf einmal.`,
  },
  added_n: {
    ru: (n) => `✅ Добавлено: ${count('ru', 'word', n)}.`,
    de: (n) => `✅ ${count('de', 'word', n)} hinzugefügt.`,
  },
  // w and t are HTML (use tRaw): the word is already bold and may carry a transcription.
  added_one: {
    ru: (w, t) => `✅ Добавлено: ${w} — ${t}`,
    de: (w, t) => `✅ Hinzugefügt: ${w} — ${t}`,
  },
  nothing_new: { ru: '🤔 Ничего нового не добавлено.', de: '🤔 Nichts Neues hinzugefügt.' },
  skipped_dups: {
    ru: (words) => `📌 Уже есть в вашем списке: ${words}`,
    de: (words) => `📌 Schon in deiner Liste: ${words}`,
  },
  have_already: { ru: '📌 Уже есть в вашем списке:', de: '📌 Schon in deiner Liste:' },
  already_have: {
    ru: (word) => `«${word}» уже есть в вашем списке.`,
    de: (word) => `„${word}“ ist schon in deiner Liste.`,
  },
  form_note: {
    ru: (pairs) => `📝 Записал в словарной форме: ${pairs}`,
    de: (pairs) => `📝 In der Grundform gespeichert: ${pairs}`,
  },
  machine_note: {
    ru: '🤖 Перевод машинный — проверьте его. Исправить: ✏️',
    de: '🤖 Maschinell übersetzt – bitte prüfen. Ändern: ✏️',
  },
  machine_note_many: {
    ru: '🤖 — машинный перевод, проверьте его. Исправить: /find слово',
    de: '🤖 – maschinell übersetzt, bitte prüfen. Ändern: /find Wort',
  },
  strange_note: {
    ru: (words) => `⚠️ Нет в словаре, проверьте написание: ${words}`,
    de: (words) => `⚠️ Nicht im Wörterbuch, prüf die Schreibweise: ${words}`,
  },
  typo_note: {
    ru: (pairs) => `🔎 Возможно, опечатка: ${pairs}`,
    de: (pairs) => `🔎 Vielleicht ein Tippfehler: ${pairs}`,
  },
  not_translated: {
    ru: (list) => `Не удалось перевести: ${list}.\nОтправьте их в виде <code>слово - перевод</code>.`,
    de: (list) => `Konnte nicht übersetzen: ${list}.\nSchick sie als <code>Wort - Übersetzung</code>.`,
  },
  translate_off_hint: {
    ru: 'Автоперевод выключен. Отправьте слово с переводом: <code>слово - перевод</code>.\nВключить автоперевод можно в ⚙️ Настройках.',
    de: 'Die automatische Übersetzung ist aus. Schick das Wort mit Übersetzung: <code>Wort - Übersetzung</code>.\nEinschalten kannst du sie in den ⚙️ Einstellungen.',
  },
  dictionary_down: {
    ru: (words) => `⚠️ Словарь сейчас не отвечает. Попробуйте ещё раз через минуту: ${words}`,
    de: (words) => `⚠️ Das Wörterbuch antwortet gerade nicht. Versuch es in einer Minute noch einmal: ${words}`,
  },

  // ---------- words that aren't in the dictionary ----------
  unknown_one: {
    ru: (word) => `❓ «${word}» — этого нет в словаре. Проверьте написание.`,
    de: (word) => `❓ „${word}“ steht nicht im Wörterbuch. Prüf die Schreibweise.`,
  },
  unknown_many: {
    ru: (words) => `❓ Этих слов нет в словаре. Проверьте написание:\n${words}`,
    de: (words) => `❓ Diese Wörter stehen nicht im Wörterbuch. Prüf die Schreibweise:\n${words}`,
  },
  compound_note: {
    ru: (halves) => `🧩 Похоже на составное слово: ${halves}`,
    de: (halves) => `🧩 Sieht nach einem zusammengesetzten Wort aus: ${halves}`,
  },
  add_own: {
    ru: (word) => `Всё верно? Отправьте со своим переводом: <code>${word} - перевод</code>`,
    de: (word) => `Stimmt es so? Schick es mit Übersetzung: <code>${word} - Übersetzung</code>`,
  },
  add_own_many: {
    ru: 'Если слово верное, отправьте его со своим переводом: <code>слово - перевод</code>',
    de: 'Wenn ein Wort stimmt, schick es mit Übersetzung: <code>Wort - Übersetzung</code>',
  },
  did_you_mean: { ru: 'Возможно, вы имели в виду 👇', de: 'Meintest du vielleicht 👇' },
  btn_machine: { ru: '🤖 Перевести машинно', de: '🤖 Maschinell übersetzen' },
  no_translation_now: {
    ru: 'Сейчас не получается перевести. Отправьте в виде: слово - перевод',
    de: 'Das kann ich gerade nicht übersetzen. Schick es so: Wort - Übersetzung',
  },

  // ---------- other meanings ----------
  btn_meanings: { ru: '🔀 Другие значения', de: '🔀 Andere Bedeutungen' },
  choose_meaning: { ru: 'Какое значение записать? 👇', de: 'Welche Bedeutung soll auf die Karte? 👇' },
  btn_keep: { ru: '↩️ Оставить как есть', de: '↩️ So lassen' },
  no_other_meanings: { ru: 'Других значений в словаре нет.', de: 'Im Wörterbuch stehen keine anderen Bedeutungen.' },

  samples_added: {
    ru: (n) => `✨ Добавлено: ${count('ru', 'word', n)}. Начнём!`,
    de: (n) => `✨ ${count('de', 'word', n)} hinzugefügt. Los geht’s!`,
  },
  btn_start_learning: { ru: '▶️ Начать учить', de: '▶️ Lernen starten' },

  // ---------- review ----------
  head_new: { ru: '🆕 <b>Новое слово</b>', de: '🆕 <b>Neues Wort</b>' },
  head_review: { ru: '🔁 <b>Повторение</b>', de: '🔁 <b>Wiederholung</b>' },
  left: { ru: (n) => `осталось ${n}`, de: (n) => `noch ${n}` },
  choose_word: { ru: 'Выберите слово:', de: 'Wähle das Wort:' },
  choose_translation: { ru: 'Выберите перевод:', de: 'Wähle die Übersetzung:' },
  type_word: { ru: '✍️ Напишите слово:', de: '✍️ Schreib das Wort:' },
  type_translation: { ru: '✍️ Напишите перевод:', de: '✍️ Schreib die Übersetzung:' },
  btn_dont_know: { ru: '🤷 Не знаю', de: '🤷 Weiß nicht' },
  btn_show: { ru: '👁 Показать ответ', de: '👁 Antwort zeigen' },
  how_well: { ru: 'Насколько хорошо вы вспомнили?', de: 'Wie gut hast du dich erinnert?' },
  grade_0: { ru: 'Снова', de: 'Nochmal' },
  grade_1: { ru: 'Трудно', de: 'Schwer' },
  grade_2: { ru: 'Хорошо', de: 'Gut' },
  grade_3: { ru: 'Легко', de: 'Leicht' },
  next_in: { ru: (iv) => `снова через ${iv}`, de: (iv) => `wieder in ${iv}` },
  no_words_yet: {
    ru: 'У вас пока нет слов для изучения. Отправьте мне слово, например:\n<code>Haus</code>',
    de: 'Du hast noch keine Wörter zum Lernen. Schick mir ein Wort, z. B.\n<code>кошка</code>',
  },
  all_done: { ru: '🎉 <b>На сейчас всё!</b>', de: '🎉 <b>Für jetzt alles erledigt!</b>' },
  limit_reached: {
    ru: (limit, waiting, settings) =>
      `Дневной лимит новых слов (${limit}) выполнен. Ещё ${count('ru', 'word', waiting)} ${ruPlural(waiting, 'ждёт', 'ждут', 'ждут')} завтра — лимит можно изменить в разделе «${settings}».`,
    de: (limit, waiting, settings) =>
      `Tageslimit für neue Wörter (${limit}) erreicht. ${waiting === 1 ? 'Ein weiteres Wort wartet' : `${waiting} weitere Wörter warten`} auf morgen – das Limit kannst du unter „${settings}“ ändern.`,
  },
  next_review_in: {
    ru: (iv) => `⏰ Следующее повторение через <b>${iv}</b> — я напомню.`,
    de: (iv) => `⏰ Nächste Wiederholung in <b>${iv}</b> – ich erinnere dich.`,
  },
  word_deleted: { ru: 'Это слово удалено.', de: 'Dieses Wort wurde gelöscht.' },
  already_answered: { ru: 'Уже отвечено 👍', de: 'Schon beantwortet 👍' },
  correct_toast: { ru: '✅ Верно!', de: '✅ Richtig!' },
  wrong_toast: { ru: '❌ Неверно', de: '❌ Falsch' },
  verdict_correct: { ru: '✅ Верно', de: '✅ Richtig' },
  verdict_chose: { ru: (x) => `❌ Вы выбрали: ${x}`, de: (x) => `❌ Deine Wahl: ${x}` },
  ask_again: { ru: '🔁 Спрошу ещё раз через минуту.', de: '🔁 Ich frage in einer Minute noch einmal.' },
  typed_correct: { ru: '✅ Верно!', de: '✅ Richtig!' },
  typed_almost: {
    ru: (x) => `😐 Почти! Правильно: <b>${x}</b>`,
    de: (x) => `😐 Fast! Richtig: <b>${x}</b>`,
  },
  typed_wrong: {
    ru: (x) => `❌ Правильный ответ: <b>${x}</b>`,
    de: (x) => `❌ Richtige Antwort: <b>${x}</b>`,
  },
  next_review_short: {
    ru: (iv) => `Следующее повторение через ${iv}`,
    de: (iv) => `Nächste Wiederholung in ${iv}`,
  },
  no_audio: { ru: 'Для этого слова нет произношения.', de: 'Für dieses Wort gibt es keine Aussprache.' },

  // ---------- word list / find / edit ----------
  list_empty: {
    ru: 'У вас пока нет слов. Отправьте мне слово, например <code>Haus</code>',
    de: 'Du hast noch keine Wörter. Schick mir ein Wort, z. B. <code>кошка</code>',
  },
  list_head: {
    ru: (total, page, pages) => `📋 <b>Мои слова</b> (${total}) · стр. ${page}/${pages}`,
    de: (total, page, pages) => `📋 <b>Meine Wörter</b> (${total}) · Seite ${page}/${pages}`,
  },
  list_legend: {
    ru: '🆕 новое · 📖 учу · ✅ знаю · 🏆 выучено\nИзменить или удалить слово: /find слово',
    de: '🆕 neu · 📖 lerne · ✅ kann ich · 🏆 gelernt\nWort bearbeiten oder löschen: /find Wort',
  },
  due_mark: { ru: 'пора', de: 'fällig' },
  btn_prev: { ru: '⬅️ Назад', de: '⬅️ Zurück' },
  btn_next: { ru: 'Далее ➡️', de: 'Weiter ➡️' },
  find_usage: { ru: 'Например: <code>/find Haus</code>', de: 'Zum Beispiel: <code>/find кошка</code>' },
  find_none: { ru: (q) => `Ничего не найдено по запросу «${q}».`, de: (q) => `Nichts gefunden für „${q}“.` },
  find_more: { ru: (n) => `…и ещё ${n}. Уточните запрос.`, de: (n) => `…und ${n} weitere. Versuch eine genauere Suche.` },
  status_new: { ru: 'новое', de: 'neu' },
  status_learning: { ru: 'учу', de: 'lerne' },
  status_known: { ru: 'знаю', de: 'kann ich' },
  status_mastered: { ru: 'выучено', de: 'gelernt' },
  card_state: {
    ru: (status, stage, max, when) => `${status}, шаг ${stage}/${max}, ${when}`,
    de: (status, stage, max, when) => `${status}, Stufe ${stage}/${max}, ${when}`,
  },
  when_new: { ru: 'ещё не изучалось', de: 'noch nicht gelernt' },
  when_due: { ru: 'пора повторить', de: 'jetzt fällig' },
  when_next: { ru: (iv) => `повторение через ${iv}`, de: (iv) => `nächste Wiederholung in ${iv}` },
  btn_delete: { ru: '🗑 Удалить', de: '🗑 Löschen' },
  btn_reset: { ru: '🔄 Сбросить', de: '🔄 Zurücksetzen' },
  btn_edit: { ru: '✏️ Изменить', de: '✏️ Bearbeiten' },
  deleted_toast: { ru: 'Удалено', de: 'Gelöscht' },
  already_deleted: { ru: 'Уже удалено', de: 'Schon gelöscht' },
  deleted_msg: { ru: '🗑 Удалено.', de: '🗑 Gelöscht.' },
  reset_toast: { ru: 'Прогресс сброшен — слово снова новое', de: 'Fortschritt zurückgesetzt – das Wort ist wieder neu' },
  not_found_toast: { ru: 'Слово не найдено', de: 'Wort nicht gefunden' },
  edit_prompt: {
    ru: (cur) => `✏️ Отправьте только новый перевод или всё одной строкой:\n<code>слово - перевод - пример</code>\n\nСейчас:\n<code>${cur}</code>\n\n/cancel – оставить как есть`,
    de: (cur) => `✏️ Schick nur die neue Übersetzung oder alles in einer Zeile:\n<code>Wort - Übersetzung - Beispiel</code>\n\nJetzt:\n<code>${cur}</code>\n\n/cancel – nichts ändern`,
  },
  edit_saved: { ru: '✅ Сохранено.', de: '✅ Gespeichert.' },
  edit_duplicate: {
    ru: (w) => `Слово «${w}» уже есть в вашем списке. Отправьте другой вариант или /cancel.`,
    de: (w) => `Das Wort „${w}“ hast du schon. Schick eine andere Version oder /cancel.`,
  },
  edit_bad: {
    ru: 'Отправьте в виде <code>слово - перевод</code> (пример необязателен) или /cancel.',
    de: 'Bitte schick es als <code>Wort - Übersetzung</code> (das Beispiel ist optional) oder /cancel.',
  },

  // ---------- stats ----------
  stats_empty: {
    ru: 'Слов пока нет — отправьте мне несколько, чтобы начать!',
    de: 'Noch keine Wörter – schick mir ein paar, um loszulegen!',
  },
  stats: {
    ru: (s) => `📊 <b>Мой прогресс</b>

📚 Слов: <b>${s.total}</b>
🆕 Новые: ${s.new}
📖 Учу: ${s.learning}
✅ Знаю: ${s.known}
🏆 Выучено: ${s.mastered}

⏰ Пора повторить: <b>${s.due}</b>
📅 Сегодня: ${count('ru', 'review', s.reviews_today)}, верно ${s.pct_today}, новых ${s.new_today}
🔥 Серия: ${count('ru', 'day', s.streak)}
🎯 Точность (за всё время): ${s.accuracy}

<b>Ближайшие повторения</b>
${s.bars}`,
    de: (s) => `📊 <b>Mein Fortschritt</b>

📚 Wörter: <b>${s.total}</b>
🆕 Neu: ${s.new}
📖 Lerne: ${s.learning}
✅ Kann ich: ${s.known}
🏆 Gelernt: ${s.mastered}

⏰ Jetzt fällig: <b>${s.due}</b>
📅 Heute: ${count('de', 'review', s.reviews_today)}, ${s.pct_today} richtig, ${s.new_today} neu
🔥 Serie: ${count('de', 'day', s.streak)}
🎯 Genauigkeit (gesamt): ${s.accuracy}

<b>Kommende Wiederholungen</b>
${s.bars}`,
  },
  today: { ru: 'Сегодня', de: 'Heute' },
  btn_review_now: { ru: '▶️ Повторить сейчас', de: '▶️ Jetzt wiederholen' },

  // ---------- settings ----------
  settings: {
    ru: (o) => `⚙️ <b>Настройки</b>

🎓 Учу: <b>${o.learn}</b>
🎴 Режим: <b>${o.mode}</b>
🔀 Направление: <b>${o.dir}</b>
🆕 Новых слов в день: <b>${o.perDay}</b>
🔔 Напоминание: <b>${o.remind}</b>
🌍 Часовой пояс: <b>${o.tz}</b> (у вас сейчас ${o.time})
🔤 Автоперевод: <b>${o.translate}</b>
🌐 Язык интерфейса: <b>${o.lang}</b>

Точное время напоминания: <code>/remind 19:30</code>
Точный часовой пояс: <code>/timezone +5:30</code>`,
    de: (o) => `⚙️ <b>Einstellungen</b>

🎓 Ich lerne: <b>${o.learn}</b>
🎴 Modus: <b>${o.mode}</b>
🔀 Richtung: <b>${o.dir}</b>
🆕 Neue Wörter pro Tag: <b>${o.perDay}</b>
🔔 Erinnerung: <b>${o.remind}</b>
🌍 Zeitzone: <b>${o.tz}</b> (deine Uhrzeit: ${o.time})
🔤 Automatische Übersetzung: <b>${o.translate}</b>
🌐 Sprache der Oberfläche: <b>${o.lang}</b>

Genaue Erinnerungszeit: <code>/remind 19:30</code>
Genaue Zeitzone: <code>/timezone +5:30</code>`,
  },
  learn_de: { ru: '🇩🇪 немецкий', de: '🇩🇪 Deutsch' },
  learn_ru: { ru: '🇷🇺 русский', de: '🇷🇺 Russisch' },
  mode_flip: { ru: 'Карточки', de: 'Karteikarten' },
  mode_choice: { ru: 'Выбор ответа', de: 'Auswahl' },
  mode_type: { ru: 'Ввод ответа', de: 'Eintippen' },
  dir_forward: { ru: 'Слово → Перевод', de: 'Wort → Übersetzung' },
  dir_reverse: { ru: 'Перевод → Слово', de: 'Übersetzung → Wort' },
  dir_mixed: { ru: 'Вперемешку', de: 'Gemischt' },
  on: { ru: 'вкл', de: 'an' },
  off: { ru: 'выкл', de: 'aus' },
  per_day: { ru: (n) => `${n}/день`, de: (n) => `${n}/Tag` },
  btn_reminders_on: { ru: '🔔 Напоминания: вкл', de: '🔔 Erinnerungen: an' },
  btn_reminders_off: { ru: '🔕 Напоминания: выкл', de: '🔕 Erinnerungen: aus' },
  btn_translate_on: { ru: '🔤 Автоперевод: вкл', de: '🔤 Übersetzung: an' },
  btn_translate_off: { ru: '🔤 Автоперевод: выкл', de: '🔤 Übersetzung: aus' },
  remind_daily: { ru: (time) => `каждый день в ${time}`, de: (time) => `täglich um ${time}` },
  remind_usage: {
    ru: (cur) => `🔔 Напоминание: <b>${cur}</b>\n\nВыбрать время (с 04:00 до 23:59): <code>/remind 19:30</code>\nВыключить: <code>/remind off</code>`,
    de: (cur) => `🔔 Erinnerung: <b>${cur}</b>\n\nUhrzeit wählen (04:00 bis 23:59): <code>/remind 19:30</code>\nAusschalten: <code>/remind off</code>`,
  },
  remind_set: {
    ru: (time) => `🔔 Готово! Буду напоминать каждый день в <b>${time}</b>.`,
    de: (time) => `🔔 Fertig! Ich erinnere dich jeden Tag um <b>${time}</b>.`,
  },
  remind_off: {
    ru: '🔕 Напоминания выключены. Включить: <code>/remind 9:00</code>',
    de: '🔕 Erinnerungen sind aus. Einschalten: <code>/remind 9:00</code>',
  },
  btn_wipe: { ru: '🗑 Удалить все мои слова', de: '🗑 Alle meine Wörter löschen' },
  choose_lang: { ru: 'Выберите язык интерфейса:', de: 'Wähle die Sprache der Oberfläche:' },
  lang_set: { ru: 'Язык: Русский 🇷🇺', de: 'Sprache: Deutsch 🇩🇪' },
  btn_back: { ru: '⬅️ Назад', de: '⬅️ Zurück' },
  tz_usage: {
    ru: 'Например: <code>/timezone +3</code>, <code>/timezone -4</code> или <code>/timezone +5:30</code>',
    de: 'Zum Beispiel: <code>/timezone +1</code>, <code>/timezone -4</code> oder <code>/timezone +5:30</code>',
  },
  tz_set: {
    ru: (tz, time) => `🌍 Часовой пояс: <b>${tz}</b>. У вас сейчас ${time}.`,
    de: (tz, time) => `🌍 Zeitzone: <b>${tz}</b>. Deine Uhrzeit: ${time}.`,
  },
  wipe_confirm: {
    ru: '⚠️ Удалить <b>все</b> ваши слова и прогресс? Это нельзя отменить.',
    de: '⚠️ <b>Alle</b> deine Wörter und deinen Fortschritt löschen? Das kann nicht rückgängig gemacht werden.',
  },
  btn_wipe_yes: { ru: 'Да, удалить всё', de: 'Ja, alles löschen' },
  btn_cancel: { ru: 'Отмена', de: 'Abbrechen' },
  wiped: { ru: '🗑 Все слова удалены.', de: '🗑 Alle Wörter gelöscht.' },
  wipe_cancelled: { ru: 'Хорошо, ничего не удалено.', de: 'Okay, nichts wurde gelöscht.' },

  // ---------- export ----------
  export_none: { ru: 'Пока нечего экспортировать.', de: 'Du hast noch keine Wörter zum Exportieren.' },
  export_caption: { ru: (n) => `📦 ${count('ru', 'word', n)}`, de: (n) => `📦 ${count('de', 'word', n)}` },

  // ---------- reminders ----------
  // Sent once a day at the user's reminder time: words due for review and new words waiting.
  reminder: {
    ru: (due, fresh, time) => {
      const lines = ['🔔 <b>Время учить слова!</b>', ''];
      if (due) lines.push(`🔁 Повторить: <b>${count('ru', 'word', due)}</b>`);
      if (fresh) lines.push(`🆕 Новых: <b>${count('ru', 'word', fresh)}</b>`);
      lines.push('', `<i>Напоминаю каждый день в ${time} · изменить: /remind</i>`);
      return lines.join('\n');
    },
    de: (due, fresh, time) => {
      const lines = ['🔔 <b>Zeit zum Lernen!</b>', ''];
      if (due) lines.push(`🔁 Wiederholen: <b>${count('de', 'word', due)}</b>`);
      if (fresh) lines.push(`🆕 Neu: <b>${count('de', 'word', fresh)}</b>`);
      lines.push('', `<i>Ich erinnere dich täglich um ${time} · ändern: /remind</i>`);
      return lines.join('\n');
    },
  },
  btn_start_review: { ru: '▶️ Начать повторение', de: '▶️ Wiederholung starten' },

  // ---------- bot profile (shown by Telegram) ----------
  description: {
    ru: () => `Учите немецкие слова методом интервальных повторений 🧠

• Отправьте немецкое или русское слово — я найду перевод, артикль (der/die/das) и произношение
• Повторяйте карточками, тестами или вводом ответа
• Каждое слово возвращается прямо перед тем, как вы его забудете: ${intervalsLine('ru')}
• Каждый день в выбранное время напомню, что пора заниматься 🔔`,
    de: () => `Lerne russische Wörter mit verteilter Wiederholung 🧠

• Schick ein russisches oder deutsches Wort – ich finde Übersetzung und Aussprache
• Wiederhole mit Karteikarten, Quiz oder durch Eintippen
• Jedes Wort kommt zurück, kurz bevor du es vergessen würdest: ${intervalsLine('de')}
• Ich erinnere dich jeden Tag zur gewählten Uhrzeit ans Lernen 🔔`,
  },
  short_description: {
    ru: 'Немецкие слова с интервальными повторениями: перевод, артикли, произношение и напоминания 🧠',
    de: 'Russische Wörter mit verteilter Wiederholung: Übersetzung, Aussprache und Erinnerungen 🧠',
  },
};

export const COMMANDS = {
  ru: [
    ['review', 'Повторить слова'],
    ['add', 'Как добавить слова'],
    ['list', 'Мои слова'],
    ['find', 'Найти, изменить или удалить слово'],
    ['stats', 'Мой прогресс'],
    ['settings', 'Режим, напоминания, язык'],
    ['remind', 'Время ежедневного напоминания'],
    ['export', 'Скачать слова (CSV)'],
    ['sample', 'Добавить примеры слов'],
    ['help', 'Как это работает'],
  ],
  de: [
    ['review', 'Fällige Wörter wiederholen'],
    ['add', 'So fügst du Wörter hinzu'],
    ['list', 'Meine Wörter'],
    ['find', 'Wort suchen, bearbeiten oder löschen'],
    ['stats', 'Mein Fortschritt'],
    ['settings', 'Modus, Erinnerungen, Sprache'],
    ['remind', 'Uhrzeit der täglichen Erinnerung'],
    ['export', 'Wörter herunterladen (CSV)'],
    ['sample', 'Beispielwörter hinzufügen'],
    ['help', 'So funktioniert es'],
  ],
};

export const STRINGS = S;

function lookup(lang, key) {
  const entry = S[key];
  if (!entry) throw new Error(`Unknown text key: ${key}`);
  return entry[lang] ?? entry.ru;
}

/** Translated text; string arguments are HTML-escaped. */
export function t(lang, key, ...args) {
  const v = lookup(lang, key);
  return typeof v === 'function' ? v(...args.map((a) => (typeof a === 'string' ? esc(a) : a))) : v;
}

/** Like t(), but arguments are inserted as-is (they must already be safe HTML). */
export function tRaw(lang, key, ...args) {
  const v = lookup(lang, key);
  return typeof v === 'function' ? v(...args) : v;
}
