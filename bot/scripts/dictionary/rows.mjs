// Turns the merged dictionaries into the rows of the bot's own dictionary table (public.dictionary).
import { asOne, headword, joined, plainSpaces, splitMeanings, withoutPunctuation } from '../../src/words.js';
import { germanForms, russianAdjective, russianNoun } from './inflect.mjs';
import { GERMAN_FORMS, NOT_FORMS, RUSSIAN_FORMS } from './known-forms.mjs';
import { meanings, russianKey, russianSpelling, shown } from './merge.mjs';

const MAIN_SHARE = 0.4; // a second meaning this strong (compared with the first) is shown on the card, too

/**
 * Search key: small letters, plain apostrophe, no punctuation between words, no "!" or "?" at the end, for Russian also е
 * for ё (like dictionaryKey in src/words.js).
 */
export function keyOf(word, lang) {
  const w = withoutPunctuation(word).replace(/[’‘ʼ`´]/g, "'");
  return lang === 'ru' ? russianKey(w) : w.toLowerCase().replace(/(?<=\S)\s*[!?]+$/, '');
}

/**
 * The article of a German noun or of a phrase that begins with one, and what it is called without it: "der trockene
 * Humor" → der, "trockene Humor", also "trockener Humor"; "die Wahrheit sagen" → die, "Wahrheit sagen". But "das heißt"
 * and "das ist richtig" stay as they are.
 */
export function takeApart(head) {
  const [, article = '', lemma] = head.match(/^(?:(der|die|das) (?=\p{Lu}|\p{L}$|(?:\p{Ll}[\p{L}-]*en? )+\p{Lu}\S*$))?(.+)$/u);
  const words = lemma.split(' ');
  const [from, to] = { der: [/e$/, 'er'], das: [/e$/, 'es'], die: [/en$/, 'e'] }[article] ?? [];
  for (let i = 0; from?.test(words[i]) && (/^\p{Lu}/u.test(words[i + 1] ?? '') || from.test(words[i + 1] ?? '')); i++) words[i] = words[i].replace(from, to);
  const other = words.join(' ');
  return { article, lemma, forms: other === lemma ? [] : [keyOf(other, 'de')] };
}

/** Leaves out words that say the same as an earlier one: "привет!" after "привет", "Englisch" next to "das Englisch". */
function withoutRepeats(list, name) {
  const seen = new Map(); // word without article, capital letter of the Russian, ё and punctuation → articles
  for (const m of list) {
    m.words = m.words.filter((w) => {
      const [, article = '', rest] = w.match(/^(?:(der|die|das) )?(.+)$/);
      const key = (/[а-яё]/i.test(rest) ? russianKey(rest) : rest).replace(/[^\p{L}\p{N}]+/gu, ' ').trim() || rest;
      const articles = seen.get(key);
      if (!articles) return seen.set(key, new Set([article]));
      if (name || !article || articles.has(article) || articles.has('')) return false;
      return articles.add(article); // "der See", "die See"
    });
  }
  return list.filter((m) => m.words.length);
}

// Swear words, with the prefixes they are used with
const SWEARING = {
  de: /(?<![a-zäöüß])(?:(?:ver|an|be|zer|ab|voll)?(?:fick|schei(?:ß|ss)|piss|kack|arsch|wichs)|fotze|hure|nutte|titte|möse|pimmel|schwuchtel)/i,
  ru: /(?<![а-яё])(?:(?:на|о|по|за|до|про|при|вы|отъ?|у|съ|рас|раз|пере|недо|остоп|долбо)?(?:ху[йеёяию]|пиз[дж]|[её]б(?:[ауёлинт]|ен)|сса[тл]|ссык|сра[тлкн]|говн|дроч|залуп|трах[ан]|жоп)|спизд|бля(?![а-яё])|бля[дт]|муд[аои][кзлх]|манд[аыуе](?![а-яё])|гондон|пид[оа]р|педераст|сиськ|титьк)/i,
};

/** Swear words are translations of swear words only: "knallen" is хлопать, and what else it can mean in slang is left out. */
export function decent(ranked, word, lang) {
  const other = lang === 'de' ? 'ru' : 'de';
  if (!ranked.length || SWEARING[lang].test(word) || SWEARING[other].test(ranked[0].word)) return ranked;
  return ranked.filter((v) => !SWEARING[other].test(v.word));
}

/** Leaves out plurals after their dictionary form: "die Ärzte" next to "der Arzt". `german`: the German entries. */
function withoutPlurals(ranked, bases, german) {
  const bare = (w) => w.replace(/^(?:der|die|das) /, '');
  const seen = new Set();
  return ranked.filter(({ word }) => {
    const noun = bare(word);
    const plural = /^die \p{Lu}/u.test(word) && !german.get(noun)?.some((h) => h.parts.length);
    const repeated = plural && (bases.get(noun) ?? []).some((b) => b.lemma !== noun && seen.has(b.lemma));
    seen.add(noun);
    return !repeated;
  });
}

function translationFields(ranked, { name = false } = {}) {
  const all = new Set(ranked.map((v) => v.word));
  // "das Englisch" says more than "Englisch". Names are left alone: "Европа" is Europa, not the moon "die Europa".
  const noun = (w) => (name ? undefined : ['der', 'die', 'das'].map((a) => `${a} ${w}`).find((x) => all.has(x))) ?? w;
  const list = withoutRepeats(
    meanings(ranked).map((m) => ({ ...m, words: m.words.map((w) => (/^\p{Lu}[^ ]*$/u.test(w) ? noun(w) : w)) })),
    name,
  );
  const main = list.length > 1 && list[1].score >= list[0].score * MAIN_SHARE ? 2 : Math.min(1, list.length);
  // A comma separates synonyms. A translation with a comma of its own ("не мытьём, так катаньем") is a meaning for itself.
  const first = [];
  const others = [];
  list.forEach(({ words }, i) => {
    const plain = words.filter((w) => !w.includes(','));
    const groups = words[0].includes(',') ? [[words[0]], plain, ...words.slice(1).filter((w) => w.includes(',')).map((w) => [w])] : [plain, ...words.filter((w) => w.includes(',')).map((w) => [w])];
    const [head, ...rest] = groups.filter((g) => g.length);
    (i < main ? first : others).push(head);
    others.push(...rest);
  });
  return { tr: [...first, ...others].map((g) => g.map(asOne).join(', ')).join('; '), main, score: ranked[0]?.score ?? 0 };
}

/** Decides between look-alikes: how common the word is and, less, how sure its translation is. */
export const weigh = (score, zipf) => Number((Math.sqrt(score) * 10 ** (0.5 * (zipf - 3))).toPrecision(3));

/**
 * The frequency list counts strings, not words: "soll" is common because of sollen, not because of das Soll.
 *  - How often a string is written with a capital letter tells the noun from all others.
 *  - Nouns that share a string ("Akte": die Akte, der Akt) are compared by the frequency of their dictionary forms.
 *  - A verb that looks like an adjective form ("heiligen") is judged by the forms no other word has ("heiligt").
 */
function ownFrequencies(rows, zipf, letterCase, readings) {
  const users = new Map(); // string → rows that have it as headword or form
  for (const r of rows) for (const w of new Set([r.key, ...r.forms])) users.has(w) ? users.get(w).push(r) : users.set(w, [r]);
  const isNoun = (r) => r.cls === 'n';
  const seen = (w) => letterCase(w)[0] + letterCase(w)[1];
  const isKnownName = ({ key }) => {
    const nouns = (readings(key) ?? []).filter(([word]) => word.startsWith('n:'));
    const total = nouns.reduce((n, [, times]) => n + times, 0);
    return total >= 8 && (nouns.find(([word]) => word === `n:${key}`)?.[1] ?? 0) > total / 2;
  };
  const base = new Map();
  for (const r of rows) {
    let z = zipf(r.key);
    const all = users.get(r.key);
    if (z && all.some((x) => isNoun(x) !== isNoun(r))) {
      const [capital, small] = letterCase(r.key);
      // Twice: the share counts fully, the frequency itself only as a square root (see weigh).
      z += 2 * Math.log10(((isNoun(r) ? capital : small) + 0.3) / (capital + small + 0.6));
    }
    // The list writes ss for ß, so "rußen" would be as common as "Russen".
    if (z && r.key.includes('ß')) z += Math.log10((seen(r.key) + 0.3) / (seen(r.key) + seen(r.key.replace(/ß/g, 'ss')) + 0.6));
    // Surnames ("Wolf") and abbreviations ("FEHLER", not "E-Mail") after the ordinary word, but "Schweden" is a country before it is a form of Schwede.
    if ((r.name || /\p{Lu}[^\s-]*\p{Lu}/u.test(r.lemma)) && all.some((x) => x !== r && isNoun(x) && !x.name && x.tr && (x.key === r.key || !isKnownName(r)))) z -= 2;
    base.set(r, Math.max(0, z));
  }
  const out = new Map();
  for (const r of rows) {
    let z = base.get(r);
    const same = users.get(r.key).filter((x) => isNoun(x) === isNoun(r));
    if (isNoun(r) && same.length > 1) z += z - Math.log10(same.reduce((sum, x) => sum + 10 ** base.get(x), 0));
    else if (r.cls === 'v' && same.some((x) => x.cls === 'o')) {
      const own = r.forms.filter((f) => users.get(f).length === 1).map(zipf);
      if (own.length) z = Math.min(z, Math.max(...own) + 0.6);
    }
    out.set(r, Math.max(0, z));
  }
  return out;
}

/**
 * German rows: { lang, key, lemma, article, cls, ipa, audio, tr, main, weight, forms }, and `weak`: the forms a noun has in
 * the genitive and dative only.
 * @param {Map} merged merge().de
 * @param {Map} bases  form → [{ lemma, cls }]
 * @param {{ zipf: (w: string) => number, titles: Set<string>, letterCase: (w: string) => [number, number], readings?: (form: string) => Array | null }} options
 *   titles: German headwords of ru.wiktionary; letterCase: how often a string occurs with and without a capital letter;
 *   readings: see dropRareReadings
 */
export function germanRows(merged, bases, { zipf, titles, letterCase, readings = () => null }) {
  const formsOf = new Map(); // lemma → [{ form, cls }]
  for (const [form, list] of bases) {
    for (const { lemma, cls } of list) {
      if (!formsOf.has(lemma)) formsOf.set(lemma, []);
      formsOf.get(lemma).push({ form, cls });
    }
  }
  const rows = [];
  for (const [lemma, heads] of merged) {
    if (/^-|-$/.test(lemma)) continue; // "-ung", "Haupt-"
    for (const h of heads) {
      const own = h.parts.length > 0;
      const { tr, main, score } = translationFields(decent(h.ranked, lemma, 'de'));
      if (!own) {
        if (bases.has(lemma)) continue; // an inflected form some source lists as a word of its own
        // Not in the German Wiktionary: keep headwords of the Russian one and terms that other sources confirm.
        if (!tr) continue;
        const best = Math.max(...h.ranked.map((x) => x.sources));
        if (!titles.has(lemma) && best < 2 && (lemma.includes(' ') || !zipf(lemma))) continue;
      }
      const name = h.article ? shown(lemma, h).replace(/^(?:der|die|das) /, '') : lemma;
      const key = keyOf(name, 'de');
      // The table on the page "mir" lists ich, mich, wir …: forms belong to the nominative only.
      const table = new Set(/^(?:Personal|Reflexiv)pronomen$/.test(h.pos) && !/^(?:ich|du|er|sie|es|wir|Sie)$/.test(lemma) ? [] : h.parts.flatMap((p) => p.forms));
      const forms = new Set([...table].map((f) => f.toLowerCase()));
      const siblings = heads.filter((x) => x !== h && x.cls === h.cls);
      let pages = 0;
      for (const { form, cls } of formsOf.get(lemma) ?? []) {
        const c = cls === 'c' ? 'o' : cls;
        if (c && c !== h.cls && heads.some((x) => x.cls === c)) continue;
        // "Bänder" belongs to das Band, "Bände" to der Band: the tables on the page say so.
        if (cls && siblings.some((x) => x.parts.some((p) => p.forms.includes(form))) && !table.has(form)) continue;
        forms.add(form.toLowerCase());
        pages++;
      }
      // Rare words have no pages for their forms, common ones not for all of them ("bestehenden").
      let more = own && !/[ .]/.test(lemma) ? germanForms(lemma, h.pos, table).map((f) => f.toLowerCase()) : [];
      if (!pages) for (const f of more) forms.add(f);
      const loose = !own && h.adj && Boolean(h.article); // "der Angemeldete": "angemeldete" is a form of anmelden, too
      if (loose) more = [...{ der: 'rnm', die: 'nr', das: 'snm' }[h.article]].map((end) => key + end);
      if (GERMAN_FORMS[lemma]) for (const f of GERMAN_FORMS[lemma].split(' ')) forms.add(f);
      if (name !== lemma) forms.add(lemma.toLowerCase()); // "ein Jugendlicher"
      const rest = lemma.match(/^(?:der|die|das) (\p{Lu}.* .*)$/u)?.[1]; // "(die) Nase voll haben"
      if (rest) forms.add(rest.toLowerCase());
      const not = new Set([key, ...(NOT_FORMS[lemma] ?? '').split(' ')]);
      for (const f of not) forms.delete(f);
      // "geschrieben" is listed as an adjective, but the answer people look for is "schreiben".
      const participle = h.cls === 'o' && !/end$/.test(lemma) && (bases.get(lemma) ?? []).some((b) => b.cls === 'v');
      const thin = participle && !h.parts.some((p) => p.tr.length) && (h.ranked[0]?.sources ?? 0) < 4;
      const voiced = h.parts.find((p) => p.audio) ?? h.parts.find((p) => p.ipa);
      const strong = new Set(h.parts.flatMap((p) => p.forms.filter((f) => !p.weak?.includes(f))));
      rows.push({
        lang: 'de',
        key,
        lemma: name,
        article: h.article,
        cls: h.cls,
        ipa: voiced?.ipa ?? '',
        audio: voiced?.audio ?? '',
        tr,
        main,
        weight: score * (thin ? 0.01 : 1),
        sources: h.ranked[0]?.sources ?? 0,
        forms: [...forms],
        ...((pages || loose) && more.length ? { more: more.filter((f) => zipf(f) && !not.has(f)), loose } : {}),
        name: h.name,
        weak: new Set(h.parts.flatMap((p) => p.weak ?? []).filter((f) => !strong.has(f)).map((f) => f.toLowerCase())),
      });
    }
  }
  dropRareReadings(rows, readings, 'de');
  const frequency = ownFrequencies(rows, zipf, letterCase, readings);
  for (const r of rows) {
    r.weight = weigh(r.weight, frequency.get(r));
    delete r.name;
  }
  return rows;
}

const LANGUAGE = 0.5; // nouns with this weight are languages people talk about: "Italienisch", but not "Gotisch"

/**
 * "türkischen" is the adjective, "Türkisch" the language, whichever of them the lists count more often: with equal
 * weights the capital letter decides (rankRows in src/words.js). "Gotisch" stays the adjective, because phones
 * capitalise the first word of a message anyway.
 */
export function balanceLanguages(rows) {
  const adjectives = new Map();
  for (const r of rows) if (r.cls === 'o' && r.tr && /^\p{Ll}.*isch$/u.test(r.lemma)) adjectives.set(r.key, r);
  for (const r of rows) {
    const adjective = r.cls === 'n' && r.tr && /^(?:das)?$/.test(r.article) ? adjectives.get(r.key) : undefined;
    if (!adjective) continue;
    adjective.weight = Math.max(r.weight, adjective.weight);
    if (r.weight >= LANGUAGE) r.weight = adjective.weight;
  }
}

/**
 * Russian rows, the same shape; article is empty and `tr` holds German headwords ("das Haus").
 * @param {Map} merged merge().ru
 * @param {Array<{ word: string, given: string[], derived: string[] }>} forms from readOpenRussian()
 * @param {{ zipf: (w: string) => number, sound: Map<string, { ipa: string, audio: string }>, headwords: Iterable<string>, bases: Map, german: Map, readings?: (form: string) => Array | null }} options
 */
export function russianRows(merged, forms, { zipf, sound, headwords, bases, german, readings = () => null }) {
  const spelling = russianSpelling(headwords);
  const formsOf = new Map();
  const addForms = (word, list) => {
    const key = spelling.keyOf(word);
    if (!formsOf.has(key)) formsOf.set(key, new Set());
    for (const f of list) formsOf.get(key).add(keyOf(f, 'ru'));
  };
  const not = (word) => new Set((NOT_FORMS[word] ?? '').split(' '));
  for (const { word, given } of forms) addForms(word, given.filter((f) => !not(word).has(f)));
  for (const [word, list] of Object.entries(RUSSIAN_FORMS)) addForms(word, list.split(' '));
  const inflected = new Set(); // forms of words that have an entry of their own
  for (const [id, list] of formsOf) if (merged.get(id)?.own) for (const f of list) if (f !== russianKey(id)) inflected.add(f);
  const rows = [];
  for (const [id, r] of merged) {
    const key = keyOf(r.word, 'ru');
    // "-ость" is an ending; "страны" only occurs as a translation of a German plural, the entry is "страна".
    if (/^-|-$/.test(key) || (!r.own && inflected.has(key))) continue;
    // Words that can be a plural keep "die Haare" next to "das Haar" (волосы).
    const ranked = /[аяыи]$/.test(key) ? r.ranked : withoutPlurals(r.ranked, bases, german);
    const { tr, main, score } = translationFields(decent(ranked, r.word, 'ru'), { name: /^\p{Lu}/u.test(r.word) });
    const words = key.split(' ').length;
    // Explanations such as "житель большого города" are answers, not questions.
    if (!r.own && (words > 3 || (words > 1 && r.ranked[0].sources < 2 && score < 0.45) || (words === 1 && !zipf(r.word) && score < 0.3))) continue;
    const own = new Set(formsOf.get(id) ?? []);
    const s = sound.get(r.word.toLowerCase()) ?? sound.get(key);
    const ipa = s?.ipa && !/\p{Lu}/u.test(r.word) ? s.ipa.toLowerCase() : (s?.ipa ?? ''); // "Со́лнце"
    rows.push({ lang: 'ru', key, lemma: r.word, article: '', cls: '', ipa, audio: s?.audio ?? '', tr, main, weight: weigh(score, zipf(r.word)), sources: r.ranked[0]?.sources ?? 0, forms: [...own] });
  }
  dropRareReadings(rows, readings, 'ru');
  // "смог" is nearly always a form of смочь: the smog is a much rarer word than the string, and смочь a more common one
  // than its infinitive.
  const users = new Map(); // form → how many rows have it
  for (const r of rows) for (const f of new Set([r.key, ...r.forms])) users.set(f, (users.get(f) ?? 0) + 1);
  const shareOf = (form, r) => (readings(form) ? (readings(form).find(([word]) => russianKey(word) === r.key)?.[1] ?? 0) : 1 / (users.get(form) ?? 1));
  for (const r of rows) {
    const share = shareOf(r.key, r);
    if (share > 0 && share < 0.1) r.weight = Number((r.weight * Math.sqrt(share)).toPrecision(3));
    if (!/(?:ть|ти|чь)(?:ся)?$/.test(r.key)) continue;
    const best = Math.max(0, ...r.forms.filter((f) => shareOf(f, r) > 0.5).map(zipf)) - 0.5;
    if (best > zipf(r.key)) r.weight = Number((r.weight * 10 ** (0.5 * (best - zipf(r.key)))).toPrecision(3));
  }
  // Names come after ordinary words that are as common: "марта" is a form of март before it is Martha, but
  // "Германия" is not a form of германий.
  const ordinary = new Map(); // string → frequency of the most common ordinary word it can belong to
  for (const r of rows) {
    if (!r.tr || /^\p{Lu}/u.test(r.lemma)) continue;
    const z = zipf(r.lemma);
    for (const w of [r.key, ...r.forms]) if (!(ordinary.get(w) >= z)) ordinary.set(w, z);
  }
  for (const r of rows) if (/^\p{Lu}/u.test(r.lemma) && ordinary.get(r.key) > zipf(r.lemma) - 1) r.weight = Number((r.weight * 0.02).toPrecision(3));
  return rows;
}

/**
 * Proposes more forms (`more`), as far as they occur in texts: what the lists leave out ("езды"), participles, gerunds
 * and comparatives ("говоря", "сложнее"), the passive with -ся ("используется"), and the cases of words that no list
 * declines ("Олега").
 * @param {Array<{ word: string, given: string[], derived: string[], passive: string[] }>} forms from readOpenRussian()
 * @param {Map<string, string[]>} listed forms by key, from lemmas.py
 */
export function proposeRussianForms(rows, forms, listed, zipf) {
  const table = new Map();
  for (const f of forms) {
    const key = russianKey(f.word);
    const known = table.get(key);
    table.set(key, known ? { given: [...known.given, ...f.given], derived: [...known.derived, ...f.derived], passive: [...known.passive, ...f.passive] } : f);
  }
  const keys = new Set(rows.map((r) => r.key));
  const adjectives = new Map(); // form → weight of the adjective it belongs to
  for (const r of rows) if (/[ыио]й$/.test(r.key)) for (const f of r.forms) if (!(adjectives.get(f) >= r.weight)) adjectives.set(f, r.weight);
  for (const r of rows) {
    if (/[^а-я-]/.test(r.key) || r.key.length < 3) continue; // phrases, Latin letters
    const known = table.get(r.key);
    const more = [...(listed.get(r.key) ?? []), ...(known?.derived ?? [])];
    if (known && !keys.has(`${r.key}ся`)) more.push(...known.passive);
    if (!r.forms.length) {
      const verb = r.key.match(/^(.+(?:ть|ти|чь))с[ья]$/)?.[1];
      if (verb) more.push(...(table.get(verb)?.passive ?? []));
      else {
        const cases = russianAdjective(r.key);
        // Nouns such as "сборная": "сборной" means them, not the rare adjective. But "детских" is from "детский".
        if (/^(?:der|die|das) /.test(r.tr) && r.weight > 2 * (adjectives.get(r.key) ?? 0)) {
          const own = /[ая]я$/.test(r.key) ? /(?:[ое]й|[ую]ю|[ое]ю|[ыи][емх]|[ыи]ми)$/ : /[ыи]е$/.test(r.key) ? /[ыи](?:[хм]|ми)$/ : /(?:[ое](?:го|му|м)|[ыи](?:[емх]|ми))$/;
          r.forms = cases.filter((f) => f !== r.key && own.test(f) && zipf(f));
        }
        more.push(...cases);
        if (/^(?:der|die|das) /.test(r.tr) || /^\p{Lu}/u.test(r.lemma)) more.push(...russianNoun(r.key));
      }
    }
    r.more = [...new Set(more.map(russianKey))].filter((f) => f.length > 3 && zipf(f));
  }
}

const PLURAL = [
  [/(?:ung|heit|keit|schaft|ion|tät|ik|ur|enz|anz|frau|erei|elei|ie)$/, 'en n'],
  [/(?:er|ist|og|ant|ent|eur|or|at)in$/, 'nen'],
  [/(?:chen|lein)$/, 's'],
  [/e[rln]$/, 's n'],
  [/e$/, 'n s'],
  [/./, 's es e en er n'],
];

/**
 * Proposes forms for German nouns that no source declines: compounds follow their last part ("Rückschlüsse" like
 * "Schlüsse"), other nouns their ending ("Platzierungen").
 */
export function proposeGermanForms(rows, zipf) {
  const declined = (r) => r.cls === 'n' && r.article && !/[ .-]/.test(r.key) && r.forms.length > 1;
  const nouns = new Map(); // key → nouns with their forms
  for (const r of rows) if (declined(r)) nouns.set(r.key, [...(nouns.get(r.key) ?? []), r]);
  for (const r of rows) {
    if (r.cls !== 'n' || !r.article || r.key.length < 2 || /[ .]/.test(r.key) || r.forms.length > 1) continue;
    let more = [];
    for (let i = 2; i <= r.key.length - 3 && !more.length; i++) {
      const last = nouns.get(r.key.slice(i))?.find((n) => n.article === r.article);
      if (last) more = last.forms.map((f) => r.key.slice(0, i) + f);
    }
    if (!more.length) more = PLURAL.find(([ending]) => ending.test(r.key))[1].split(' ').map((x) => r.key + x);
    r.more = [...(r.more ?? []), ...more.filter(zipf)];
  }
}

/**
 * Makes one entry of "z. B." and "z.B." and proposes the other ways to type an abbreviation (`more`): without the
 * space, with one, without the last dot.
 */
export function mergeAbbreviations(rows) {
  const spaced = (w) => w.replace(/\.\s*(?=\p{L})/gu, '. ');
  const tight = (w) => w.replace(/\.\s*(?=\p{L})/gu, '.');
  const byKey = new Map();
  for (const r of rows) if (r.key.includes('.') && !(byKey.get(r.key)?.tr)) byKey.set(r.key, r);
  return rows.filter((r) => {
    if (!r.key.includes('.')) return true;
    const right = byKey.get(spaced(r.key));
    if (right && right.key !== r.key) {
      if (!right.tr) Object.assign(right, { tr: r.tr, main: r.main });
      right.weight = Math.max(right.weight, r.weight);
      return false;
    }
    const spellings = [r.key, spaced(r.key), tight(r.key)];
    r.more = [...(r.more ?? []), ...new Set([...spellings, ...spellings.map((w) => w.replace(/(?<=\p{L})\.$/u, ''))])].filter((w) => w !== r.key);
    return true;
  });
}

const OBJECT = '(?:sich|jemand(?:en|em|es)?|etwas)';
const LEADING = [new RegExp(`^${OBJECT}(?:/${OBJECT})* `), /^(?:der|die|das) /];
/** "нагонять страх на кого-л." → "нагонять страх" */
const withoutObject = (w) => w.replace(/(?: (?:на|в|во|о|об|у|к|с|со|за|из|по|для|от|над|под|без|про|перед))? \S+-(?:либо|нибудь|л)\.?$/, '');

/** Proposes for a phrase what people type of it: "(sich) die Zähne putzen", "(jemandem) die Daumen drücken", "обратить внимание (на что-либо)". */
export function proposePhraseForms(rows) {
  for (const r of rows) {
    if (!r.tr || !r.key.includes(' ')) continue;
    const more = [];
    let rest = r.key;
    if (r.lang === 'ru') more.push(withoutObject(rest));
    else for (const first of [LEADING[0], ...LEADING]) more.push((rest = rest.replace(first, '')));
    // "wie geht's dir" for "wie geht es dir", "wie geht es" for "wie geht's"
    if (r.lang === 'de') for (const w of [r.key, ...more]) more.push(w.replace(/(\p{L}) es(?= |$)/u, "$1's"), w.replace(/(\p{L})'s(?= |$)/u, '$1 es'));
    const usable = [...new Set(more)].filter((f) => f !== r.key && f.includes(' '));
    if (usable.length) r.more = [...(r.more ?? []), ...usable];
  }
}

/**
 * Proposes the spellings without spaces, hyphens and apostrophes: "aufjedenfall", "ubahn", "незнаю". The bot looks for them
 * also if somebody types "U Bahn", "wie gehts" or "кто то" (`joined` in src/words.js). Short ones would catch other words:
 * "дра" from "д-р", "get" from "ge-...-t".
 */
export function proposeJoinedForms(rows) {
  for (const r of rows) {
    const { length } = joined(r.key);
    if (!r.tr || length === r.key.length || length < 4 || /^-|-$|\.\.|…/.test(r.key)) continue;
    const spellings = [r.key, ...(r.more ?? []), ...(r.key.includes(' ') || length < 5 ? [] : r.forms)];
    r.more = [...(r.more ?? []), ...new Set(spellings.map(joined).filter((f) => f.length > 2 && f.length <= 40))];
  }
}

/** Makes one entry of phrases that only differ in capital letters: "das schwarze Loch" and "das Schwarze Loch". */
export function mergePhrases(rows) {
  const first = (r) => splitMeanings(r.tr)[0]?.[0];
  const best = new Map(); // article, key and translation → row
  const same = (r) => `${r.article.split('/')[0]}|${r.key}|${first(r)}`;
  for (const r of [...rows].sort((a, b) => b.weight - a.weight)) if (r.tr && r.key.includes(' ') && !best.has(same(r))) best.set(same(r), r);
  return rows.filter((r) => {
    const kept = best.get(same(r));
    if (!kept || kept === r || !r.tr) return true;
    kept.forms = [...new Set([...kept.forms, ...r.forms])];
    return false;
  });
}

/**
 * Adds phrases that only occur as the translation of a phrase: "die Wahrheit sagen" comes from the line "говорить правду =
 * die Wahrheit sagen". `others` are the rows of the other language, `removed` the keys of entries that the hand-checked
 * lists remove. Many sources cut proverbs at the comma ("wer suchet"), so proverbs are only taken from hand-checked entries.
 */
export function addPhrasePairs(rows, others, lang, removed = new Set()) {
  const known = new Set(removed);
  for (const r of rows) for (const w of [r.key, ...r.forms]) known.add(w);
  const sure = (r) => r.checked || !/[,—–?]/.test(r.lemma);
  const gap = /…|\.{3}|(?:^|\s)-\p{L}/u; // "was … angeht", "ge-...-t"
  const phrases = others.filter((r) => r.tr && r.key.includes(' ') && !gap.test(r.lemma) && sure(r));
  phrases.sort((a, b) => Number(Boolean(b.checked)) - Number(Boolean(a.checked)) || b.weight - a.weight);
  const found = new Map(); // key → new row and the entries it is a translation of
  for (const r of phrases) {
    const words = splitMeanings(r.tr).slice(0, Math.max(1, r.main)).flatMap((m) => m.slice(0, 2)).map(plainSpaces);
    for (const word of words) {
      const { article, lemma, forms } = lang === 'de' ? takeApart(word) : { article: '', lemma: withoutObject(word), forms: [] };
      const key = keyOf(lemma, lang);
      if (!key.includes(' ') || (lang === 'ru' && !/[а-я]/.test(key)) || gap.test(lemma) || known.has(key) || known.has(keyOf(word, lang))) continue;
      if (!found.has(key)) found.set(key, { article, lemma, forms, heads: [] });
      const phrase = found.get(key);
      if (article && !phrase.article) Object.assign(phrase, { article, lemma, forms });
      const head = asOne(headword(r));
      if (phrase.heads.length < 3 && !phrase.heads.includes(head)) phrase.heads.push(head);
    }
  }
  for (const [key, { article, lemma, forms, heads }] of found) {
    const cls = lang === 'ru' ? '' : article ? 'n' : 'o';
    rows.push({ lang, key, lemma, article, cls, ipa: '', audio: '', tr: heads.join(', '), main: 1, weight: weigh(1, 0), sources: 0, forms });
  }
  return found.size;
}

/** Adds the proposed forms that no translated entry has yet: "folgende" stays with folgend, not folgen. */
export function addProposedForms(rows) {
  const known = new Set();
  for (const r of rows) if (r.tr) for (const w of r.loose ? r.forms : [r.key, ...r.forms]) known.add(w);
  for (const r of rows) {
    r.forms = r.forms.map((f) => f.replace(/[’‘]/g, "'")).filter((f) => /[\p{L}\p{N}]/u.test(f)); // "-" stands for a missing form
    const more = (r.more ?? []).filter((f) => !known.has(f));
    if (more.length) r.forms = [...new Set([...r.forms, ...more])];
    delete r.more;
    delete r.loose;
  }
}

/**
 * Takes a form away from words it hardly ever belongs to in real texts: "angaben" from angeben (it is die Angabe), "смогу"
 * from the smog (it is смочь). Dictionary forms stay, and so does everything the texts say little about.
 * @param {(form: string) => Array<[word: string, count: number]> | null} readings
 *   German: how often it is which word ("n:angabe"); Russian: the share of each word, which is never quite 0
 */
export function dropRareReadings(rows, readings, lang) {
  const rare = lang === 'ru' ? (n, total) => n < total * 0.15 : (n, total) => (n + 0.5) / (total + 1) < 0.05;
  const byHand = lang === 'ru' ? RUSSIAN_FORMS : GERMAN_FORMS;
  const name = (r) => lang === 'ru' && /^\p{Lu}/u.test(r.lemma);
  const users = new Map(); // form → rows
  for (const r of rows) for (const w of new Set([r.key, ...r.forms])) users.has(w) ? users.get(w).push(r) : users.set(w, [r]);
  const dropped = new Map(); // row → forms
  for (const [form, list] of users) {
    const all = list.length > 1 && readings(form);
    if (!all) continue;
    for (const r of list) {
      if (r.key === form || byHand[r.lemma]?.split(' ').includes(form)) continue;
      // Texts such as news have few forms of the first person ("ich frage", "die Frage").
      if (r.cls === 'v' && (r.key === `${form}n` || r.key === `${form}en`)) continue;
      // A capital letter tells nouns from other words, so they only compete with each other.
      const found = r.cls === 'n' ? all.filter(([word]) => word.startsWith('n:')) : all;
      const count = (x) => found.reduce((n, [word, times]) => n + (isReading(x, word, list) ? times : 0), 0);
      const total = found.reduce((n, [, times]) => n + times, 0);
      if (!rare(count(r), total)) continue;
      const best = list.find((x) => x !== r && x.tr && count(x) > total / 2);
      if (!best || (name(best) && best.key !== form)) continue;
      // "früher" and "beschäftigt" are forms of früh and beschäftigen, "Kranke" is one of krank: such texts don't tell them apart.
      if (lang === 'de' && r.cls !== 'n' && (best.forms.includes(r.key) || best.key === `${r.key}e`)) continue;
      dropped.set(r, (dropped.get(r) ?? new Set()).add(form));
    }
  }
  for (const [r, forms] of dropped) r.forms = r.forms.filter((f) => !forms.has(f));
  return dropped;
}

/**
 * Takes German forms away that would hide a word of its own. Nobody looks up the genitive "des Dachs" or the old dative
 * "dem Buche", but people do look up der Dachs and die Buche, and "Kriegen" is kriegen before it is "in den Kriegen".
 * Not so if the noun is much more common than the other word, or if texts have the form mostly from the noun ("Fällen").
 * "lebend" is a word of its own before it is a form of leben.
 * @param {(form: string) => Array<[word: string, count: number]> | null} readings see dropRareReadings
 */
export function dropHidingForms(rows, readings = () => null) {
  const users = new Map(); // form → rows
  for (const r of rows) for (const w of new Set([r.key, ...r.forms])) users.has(w) ? users.get(w).push(r) : users.set(w, [r]);
  const mostly = (form, key) => {
    const all = readings(form) ?? [];
    const total = all.reduce((n, [, times]) => n + times, 0);
    return total >= 20 && (all.find(([word]) => word === `n:${key}`)?.[1] ?? 0) > total * 0.6;
  };
  const drop = new Map(); // row → forms
  for (const r of rows) {
    if (r.cls === 'o' && r.tr && r.key.endsWith('nd')) {
      for (const verb of users.get(r.key)) if (verb.cls === 'v' && `${verb.key}d` === r.key) drop.set(verb, new Set([...(drop.get(verb) ?? []), r.key, ...r.forms]));
    }
    const hiding = [...(r.weak ?? [])].filter((form) => {
      const list = users.get(form) ?? [];
      const verb = list.some((x) => x.cls === 'v' && x.key === form);
      // How much more common the noun may be. As in rankRows, an inflected form counts less, and a noun more with its capital letter.
      const reach = (x) => {
        if (x.first && x.key === form) return Infinity;
        if (x.cls === 'v') return x.key === form ? 12.5 : form === `${r.key}e` ? 4 : 0; // "Schlafe" is "ich schlafe", "Klängen" isn't klingen
        if (verb && x.key === form && x.article === 'das') return 0; // "das Rädern": its frequency is that of "auf Rädern"
        return x.key === form ? 25 : 4;
      };
      if (GERMAN_FORMS[r.lemma]?.split(' ').includes(form)) return false;
      const rivals = list.filter((x) => x !== r && x.tr && !x.weak?.has(form));
      return rivals.some((x) => r.weight <= x.weight * reach(x)) && (rivals.some((x) => x.first) || !mostly(form, r.key));
    });
    if (hiding.length) drop.set(r, new Set([...(drop.get(r) ?? []), ...hiding]));
  }
  for (const [r, forms] of drop) r.forms = r.forms.filter((f) => !forms.has(f));
  return drop;
}

/** Does a word of these texts ("n:angestellter", "o:bestimmen", "смочь") mean this row? */
function isReading(r, word, others) {
  const [, cls, lemma] = word.match(/^(?:([nvo]):)?(.+)$/);
  if (!cls) return r.key === russianKey(lemma);
  // "angestellt", "Angestellter" and "Angestellte" are the same word, and so are "erst" and "erste".
  const same = r.key === lemma || (/e$/.test(r.key) && [`${r.key}r`, `${r.key}s`, r.key.slice(0, -1)].includes(lemma));
  if (cls === 'n' || r.cls === 'n') return cls === r.cls && same;
  if (r.cls === cls && (same || (cls === 'o' && `${r.key}e` === lemma))) return true;
  // An adjective that is a participle ("bestimmt") is listed under its verb.
  return cls === 'o' && /e?n$/.test(lemma) && r.cls === (others.some((x) => x.cls === 'o') ? 'o' : 'v');
}
