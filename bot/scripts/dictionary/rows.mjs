// Turns the merged dictionaries into the rows of the bot's own dictionary table (public.dictionary).
import { meanings, russianKey, russianSpelling, shown } from './merge.mjs';
import { NOT_FORMS, RUSSIAN_FORMS } from './russian-forms.mjs';

const MAIN_SHARE = 0.4; // a second meaning this strong (compared with the first) is shown on the card, too

/** Search key: lower case, for Russian also е for ё. */
export const keyOf = (word, lang) => (lang === 'ru' ? russianKey(word) : word.toLowerCase());

function translationFields(ranked) {
  // The same word can arrive twice (as "freuen" and as "sich freuen").
  const seen = new Set();
  const list = meanings(ranked)
    .map((m) => ({ ...m, words: m.words.filter((w) => !seen.has(w) && seen.add(w)) }))
    .filter((m) => m.words.length);
  const main = list.length > 1 && list[1].score >= list[0].score * MAIN_SHARE ? 2 : Math.min(1, list.length);
  return { tr: list.map((m) => m.words.join(', ')).join('; '), main, score: ranked[0]?.score ?? 0 };
}

/** Decides between look-alikes: how common the word is and, less, how sure its translation is. */
export const weigh = (score, zipf) => Number((Math.sqrt(score) * 10 ** (0.5 * (zipf - 3))).toPrecision(3));

/**
 * The frequency list counts strings, not words: "soll" is common because of sollen, not because of das Soll.
 *  - How often a string is written with a capital letter tells the noun from all others.
 *  - Nouns that share a string ("Akte": die Akte, der Akt) are compared by the frequency of their dictionary forms.
 *  - A verb that looks like an adjective form ("heiligen") is judged by the forms no other word has ("heiligt").
 */
function ownFrequencies(rows, zipf, letterCase) {
  const users = new Map(); // string → rows that have it as headword or form
  for (const r of rows) for (const w of new Set([r.key, ...r.forms])) users.has(w) ? users.get(w).push(r) : users.set(w, [r]);
  const isNoun = (r) => r.cls === 'n';
  const seen = (w) => letterCase(w)[0] + letterCase(w)[1];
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
    // Surnames ("Wolf") and abbreviations ("FEHLER") after the ordinary word.
    if ((r.name || /\p{Lu}.*\p{Lu}/u.test(r.lemma)) && all.some((x) => x !== r && isNoun(x) && !x.name && x.tr)) z -= 2;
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

const endings = (stem, list) => list.map((e) => stem + e);
const ADJECTIVE = ['e', 'en', 'er', 'es', 'em'];

/** Regular forms that follow from the table on the page, for words whose forms have no pages of their own. */
export function regularForms(lemma, pos, own) {
  const out = [];
  const adjective = (stem) => out.push(...endings(/e$/.test(stem) ? stem.slice(0, -1) : stem, ADJECTIVE));
  if (pos === 'Verb' || pos === 'Hilfsverb') {
    const verb = lemma.split(' ').pop();
    out.push(`${verb}d`, ...endings(`${verb}d`, ADJECTIVE));
    for (const f of own) {
      if (f.includes(' ')) continue;
      if (/^(?:ge|.*ge).*(?:t|en)$/.test(f) && !/(?:st|e)$/.test(f)) adjective(f); // participle: gekauft → gekaufte
      if (/te$/.test(f)) out.push(`${f}st`, `${f}n`, `${f}t`); // past tense: kaufte → kauften
    }
  } else if (pos === 'Adjektiv') {
    adjective(lemma);
    for (const f of own) {
      if (/er$/.test(f)) out.push(...endings(f, ADJECTIVE)); // comparative
      if (/en$/.test(f)) out.push(...endings(f.slice(0, -2), ADJECTIVE)); // superlative "am schönsten"
    }
  }
  return out;
}

/**
 * German rows: { lang, key, lemma, article, cls, ipa, audio, tr, main, weight, forms }.
 * @param {Map} merged merge().de
 * @param {Map} bases  form → [{ lemma, cls }]
 * @param {{ zipf: (w: string) => number, titles: Set<string>, letterCase: (w: string) => [number, number] }} options
 *   titles: German headwords of ru.wiktionary; letterCase: how often a string occurs with and without a capital letter
 */
export function germanRows(merged, bases, { zipf, titles, letterCase }) {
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
      const { tr, main, score } = translationFields(h.ranked);
      if (!own) {
        if (bases.has(lemma)) continue; // an inflected form some source lists as a word of its own
        // Not in the German Wiktionary: keep headwords of the Russian one and terms that other sources confirm.
        if (!tr) continue;
        const best = Math.max(...h.ranked.map((x) => x.sources));
        if (!titles.has(lemma) && best < 2 && (lemma.includes(' ') || !zipf(lemma))) continue;
      }
      const name = shown(lemma, h).replace(/^(?:der|die|das) /, '');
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
      if (!pages && own && !/[ .]/.test(lemma)) for (const f of regularForms(lemma, h.pos, table)) forms.add(f.toLowerCase());
      if (name !== lemma) forms.add(lemma.toLowerCase()); // "ein Jugendlicher"
      forms.delete(key);
      // "geschrieben" is listed as an adjective, but the answer people look for is "schreiben".
      const participle = h.cls === 'o' && (bases.get(lemma) ?? []).some((b) => b.cls === 'v');
      const thin = participle && !h.parts.some((p) => p.tr.length) && (h.ranked[0]?.sources ?? 0) < 4;
      const voiced = h.parts.find((p) => p.audio) ?? h.parts.find((p) => p.ipa);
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
        name: h.name,
      });
    }
  }
  const frequency = ownFrequencies(rows, zipf, letterCase);
  for (const r of rows) {
    r.weight = weigh(r.weight, frequency.get(r));
    delete r.name;
  }
  return rows;
}

// Nouns that decline like adjectives: "сборная", "рабочий", "животное".
const ADJECTIVAL = [
  [/[ая]я$/, ['ая ой ой ую ою ые ых ым ыми', 'яя ей ей юю ею ие их им ими']],
  [/[ыо]й$/, ['ый ого ому ым ом ые ых ыми']],
  [/ое$/, ['ое ого ому ым ом ые ых ыми']],
];
function adjectivalForms(word) {
  const rule = ADJECTIVAL.find(([re]) => re.test(word));
  if (!rule || word.includes(' ') || word.length < 6) return [];
  const list = rule[1][/яя$/.test(word) ? 1 : 0];
  const soft = /[гкхжшчщ]$/.test(word.slice(0, -2));
  return list.split(' ').map((e) => word.slice(0, -2) + (soft ? e.replace(/^ы/, 'и') : e));
}

/**
 * Russian rows, the same shape; article is empty and `tr` holds German headwords ("das Haus").
 * @param {Map} merged merge().ru
 * @param {Array<[string, string[]]>} forms [word, inflected forms]
 * @param {{ zipf: (w: string) => number, sound: Map<string, { ipa: string, audio: string }>, headwords: Iterable<string> }} options
 */
export function russianRows(merged, forms, { zipf, sound, headwords }) {
  const spelling = russianSpelling(headwords);
  const formsOf = new Map();
  const addForms = (word, list) => {
    const key = spelling.keyOf(word);
    if (!formsOf.has(key)) formsOf.set(key, new Set());
    for (const f of list) formsOf.get(key).add(russianKey(f));
  };
  for (const [word, list] of forms) addForms(word, NOT_FORMS[word] ? list.filter((f) => !NOT_FORMS[word].split(' ').includes(f)) : list);
  for (const [word, list] of Object.entries(RUSSIAN_FORMS)) addForms(word, list.split(' '));
  const inflected = new Set(); // forms of words that have an entry of their own
  for (const [id, list] of formsOf) if (merged.get(id)?.own) for (const f of list) if (f !== russianKey(id)) inflected.add(f);
  const rows = [];
  for (const [id, r] of merged) {
    const key = russianKey(r.word);
    // "-ость" is an ending; "страны" only occurs as a translation of a German plural, the entry is "страна".
    if (/^-|-$/.test(key) || (!r.own && inflected.has(key))) continue;
    const { tr, main, score } = translationFields(r.ranked);
    const words = key.split(' ').length;
    // Explanations such as "житель большого города" are answers, not questions.
    if (!r.own && (words > 3 || (words > 1 && r.ranked[0].sources < 2 && score < 0.45) || (words === 1 && !zipf(r.word) && score < 0.3))) continue;
    const own = new Set(formsOf.get(id)?.size ? formsOf.get(id) : adjectivalForms(key));
    own.delete(key);
    const s = sound.get(r.word.toLowerCase()) ?? sound.get(key);
    rows.push({ lang: 'ru', key, lemma: r.word, article: '', cls: '', ipa: s?.ipa ?? '', audio: s?.audio ?? '', tr, main, weight: weigh(score, zipf(r.word)), sources: r.ranked[0]?.sources ?? 0, forms: [...own] });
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
