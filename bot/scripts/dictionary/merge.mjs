// Merges what the dictionaries say about a word and ranks the translations: a translation counts more the more
// sources agree on it, the earlier the sense is listed, and the more common the word is.
import { ARTICLES } from './known-forms.mjs';

/** Search key: small letters, е for ё, without the mark at the end of "как дела?" (the same as dictionaryKey in src/words.js). */
export const russianKey = (w) => w.toLowerCase().replace(/ё/g, 'е').replace(/(?<=\S)\s*[!?]+$/, '');
const GENDER_OF = { der: 'm', die: 'f', das: 'n' };

/** Word class used to keep homographs apart: noun, verb, other. */
export const wordClass = (pos) =>
  /^(?:Substantiv|Eigenname|Toponym|Vorname|Nachname|Straßenname)$/.test(pos) ? 'n' : pos === 'Verb' || pos === 'Hilfsverb' ? 'v' : 'o';

/**
 * How a German headword is shown: "das Haus", "die Leute", "gehen". Nouns declined like adjectives are listed
 * without article ("Jugendlicher") and shown with it: "der Jugendliche".
 */
export function shown(lemma, { article, adj, phrase }) {
  const a = article.split('/')[0];
  const single = !lemma.includes(' ');
  const word = single && adj && ((a === 'der' && /er$/.test(lemma)) || (a === 'das' && /es$/.test(lemma))) ? lemma.slice(0, -1) : (phrase ?? lemma);
  return a ? `${a} ${word}` : word;
}

/** "Große", "italienischer", "zweites" */
const isAdjectiveForm = (word, { german, bases }) => {
  const w = word.toLowerCase();
  return /(?:isch|end)e[nrs]?$/.test(w) || (bases.get(w) ?? []).some((b) => b.cls === 'o') || (german.get(w.replace(/e[nrs]?$/, '')) ?? []).some((e) => e.pos === 'Adjektiv');
};

/**
 * Terms of an adjective and a noun are listed without article, too: "Naher Osten" is "der Nahe Osten", "Rotes Kreuz"
 * "das Rote Kreuz" and "Gelbe Seiten" "die Gelben Seiten". Returns { article, phrase } or null if nothing changes.
 * @param {string[]} forms inflected forms of the term
 */
export function withAdjectives(lemma, article, forms, { german, bases }) {
  const words = lemma.split(' ');
  if (words.length < 2 || !article) return null;
  const nounEntries = (w) => (german.get(w) ?? []).filter((e) => wordClass(e.pos) === 'n');
  if (/^\p{Lu}\p{L}+ (?:der|die) \p{Lu}/u.test(lemma)) {
    const first = nounEntries(words[0]);
    if (first.length && first.every((e) => e.name)) return { article: '', phrase: lemma }; // "Karl der Große"
  }
  const noun = words.findIndex((w, i) => i > 0 && /^\p{Lu}/u.test(w) && !words.slice(0, i).some((x) => !/e[rs]?$/.test(x) || !isAdjectiveForm(x, { german, bases })) && (nounEntries(w).length || bases.has(w) || (article === 'die' && /en$/.test(w))));
  if (noun > 0 && words.slice(0, noun).every((w) => /e$/.test(w))) {
    const singular = nounEntries(words[noun]);
    // "Staaten" only occurs as a form of Staat; "Gewässer" is a neuter noun, so with "die" it is the plural, and so is
    // every noun in -en ("Kleine Antillen").
    const plural = (article === 'die' && /en$/.test(words[noun])) || (singular.length ? article === 'die' && singular.every((e) => e.article && !/die/.test(e.article)) : bases.get(words[noun]).some((b) => b.cls === 'n'));
    if (plural) return { article: 'die', phrase: words.map((w, i) => (i < noun ? `${w}n` : w)).join(' ') };
  }
  const known = new Set(forms.map((f) => f.toLowerCase()));
  const end = { der: /er$/, das: /es$/ }[article.split('/')[0]];
  for (let n = words.length; end && n > 0; n--) {
    if (!words.slice(0, n).every((w) => end.test(w))) continue;
    const phrase = words.map((w, i) => (i < n ? w.slice(0, -1) : w)).join(' ');
    // Some tables leave out the form after "der" or "das", some pages have no table at all.
    const others = `${words.slice(0, n).map((w) => `${w.slice(0, -1)}n`).join(' ')} `.toLowerCase();
    if (known.has(phrase.toLowerCase()) || (n < words.length && [...known].some((f) => f.startsWith(others))) || (!known.size && n === noun)) return { article, phrase };
  }
  return null;
}

// Endings that decide even when they look like a noun: "Option" is not das Ion, "Lehrerschaft" not der Schaft.
const CLEAR_ENDING = [
  ['die', /(?:(?<!spr|schw)ung|heit|keit|schaft|ität|[ktsx]ion|(?:er|ist|og|ant|ent|eur|or|at)in)$/],
  ['der', /(?:ismus|(?<!fr|[^aeiouyl]l)ist|ologe)$/],
  ['das', /lein$/],
];
const OTHER_ENDING = [
  ['die', /(?:erei|elei|enz|anz|ie|ik)$/],
  ['das', /(?:chen|ment|tum)$/],
  ['der', /ling$/],
];

const capital = (w) => w[0].toUpperCase() + w.slice(1);
const nounPages = (word, german) => (german.get(word) ?? []).filter((e) => wordClass(e.pos) === 'n' && !e.name);

/** "Arbeits", "Sonnen", "Back": a word, with or without a linking letter, or the stem of a verb. */
function isPart(w, german) {
  const isWord = (x) => x.length > 1 && (german.has(x.toLowerCase()) || german.has(capital(x)));
  return isWord(w) || ['s', 'es', 'n', 'en', 'er', 'e'].some((x) => w.endsWith(x) && isWord(w.slice(0, -x.length))) || isWord(`${w}en`) || isWord(`${w}e`);
}

/**
 * Some sources write "Professioneller" for der Professionelle. "Versender" is no adjective (it comes from versenden), and
 * neither is "Kirchenkalender".
 */
export function isAdjectivalNoun(word, { german, bases }) {
  if (!/^\p{Lu}\p{Ll}{2,}er$/u.test(word) || /^(?:Cooler|Greiser|Oster|Prompter|Seiner|Skolopender|Uralter)$|(?:misch|wend)er$/.test(word) || !isAdjectiveForm(word, { german, bases })) return false;
  const stem = word.slice(0, -2).toLowerCase();
  if (/(?:los|krank|scheu|treu)$/.test(stem)) return true; // "Schamloser" is no Loser
  if (['en', 'n'].some((end) => german.get(stem + end)?.some((e) => wordClass(e.pos) === 'v'))) return false;
  for (let i = 2; i <= word.length - 4; i++) {
    const last = nounPages(capital(word.slice(i)), german);
    if (last.length && !last.some((e) => e.adj) && isPart(word.slice(0, i), german)) return false;
  }
  return true;
}

/**
 * Article of a noun that no source gives a gender for: that of its last part ("Waffeleis": das Eis), of its ending
 * ("Bändigerin") or der for whoever or whatever does something ("Wassererwärmer": erwärmen). '' if none applies.
 * @param {Map<string, Array<{ pos: string, article: string, name?: boolean }>>} german headwords with their entries
 */
export function articleByRule(lemma, german) {
  if (!/^\p{Lu}\p{Ll}{4,}$/u.test(lemma)) return '';
  const ending = (list) => list.find(([, re]) => re.test(lemma))?.[0];
  const clear = ending(CLEAR_ENDING);
  if (clear) return clear;
  const nounsAt = (i) => nounPages(capital(lemma.slice(i)), german);
  for (let i = 2; i <= lemma.length - 3; i++) {
    // "Beförderungsamt" has das Amt, not der Samt.
    if (/(?:ung|heit|keit|schaft|ion|tät|ling|tum|ing)$/.test(lemma.slice(0, i)) && lemma[i] === 's' && lemma.length - i > 3 && nounsAt(i + 1).length) continue;
    const nouns = nounsAt(i);
    if (!nouns.length || (lemma.length - i < 6 && !isPart(lemma.slice(0, i), german))) continue; // "Diktat" is not die Tat
    if (nouns.length === 1 && /^(?:der|die|das)$/.test(nouns[0].article)) return nouns[0].article;
    return ''; // "Musikband": der, die or das Band
  }
  const other = ending(OTHER_ENDING);
  if (other) return other;
  if (/er$/.test(lemma)) {
    const verb = (w) => german.get(w)?.some((e) => wordClass(e.pos) === 'v');
    for (let i = 0; i <= lemma.length - 6; i++) if (verb(`${lemma.slice(i, -1).toLowerCase()}n`)) return 'der';
  }
  return '';
}

// Words that only look like compounds: "Memorial" is no Rial, "Haitier" no Tier.
const NOT_COMPOUNDS = new Set(
  'Abtaster Anerkenntnis Drittsemester Dummbartel Estrogen Flexaton Gebrummel Gegrummel Geschreibe Haitier Jodoform Kasperle Maskara Memorial Sansculotte Schwegel Tetragrammaton Titanat Tortelette Transept Wildheuer'.split(' '),
);

/**
 * Article of a compound, if all ways to divide it agree: der for "Streitwert", '' for "Tauschwert" (Tausch + Wert or
 * Tau + Schwert). Pages about rare words say "die Streitwert" now and then, but the last part always decides.
 * @param {Map<string, Array<{ lemma: string, cls: string }>>} bases
 */
export function compoundArticle(lemma, german, bases) {
  if (/(?:(?<!spr|schw)ung|(?<!sc)heit|keit)$/.test(lemma)) return 'die';
  if (/ismus$/.test(lemma)) return 'der';
  if (!/^\p{Lu}\p{Ll}{6,}$/u.test(lemma) || NOT_COMPOUNDS.has(lemma) || CLEAR_ENDING.some(([, re]) => re.test(lemma)) || /(?:ing|isch|ieren)$/.test(lemma)) return '';
  const small = lemma.toLowerCase();
  if (german.has(small.slice(0, -1)) || (/ende$/.test(small) && german.has(small.slice(0, -2)))) return ''; // "Allgemeine", "Wartende"
  const articles = new Set();
  let long = false;
  for (let i = 2; i <= lemma.length - 3; i++) {
    const last = capital(lemma.slice(i));
    const nouns = nounPages(last, german);
    if (!nouns.length || !isPart(lemma.slice(0, i), german)) continue;
    // "Kopfschuppen" are die Schuppen, not der Schuppen.
    if (nouns.some((n) => n.adj) || (bases.get(last) ?? []).some((b) => b.cls === 'n' && b.lemma !== last)) return '';
    for (const n of nouns) for (const a of n.article.split('/')) articles.add(a);
    if (i > 2 && last.length > 3) long = true;
  }
  return long && articles.size === 1 ? [...articles][0] : '';
}

const infinitive = (w) => /(?:ть|ти|чь|ться|тись|чься)$/.test(w);
const adjective = (w) => /(?:ый|ий|ой|ая|яя|ое|ее|ые|ие)$/.test(w);

/** How well the form of a Russian translation fits the German word class. */
function classFit(cls, pos, russian) {
  const words = russian.split(' ');
  const inf = words.some(infinitive);
  if (cls === 'v') return inf ? 1 : 0.3;
  if (cls === 'n') return words.length === 1 && infinitive(russian) && !/(?:сть|ать|ечь|очь|ость|ель|ерть)$/.test(russian) ? 0.5 : words.length === 1 && adjective(russian) ? 0.8 : 1;
  if (pos === 'Adjektiv') return inf ? 0.4 : adjective(words[0]) || adjective(words[words.length - 1]) ? 1 : 0.8;
  return 1;
}

/** How well a German word fits the kind of the Russian word it translates (kinds: 'n', 'v', 'a', 'o' from the word lists). */
function germanFit(russian, kinds, german, entries) {
  if (russian.includes(' ') || german.includes(' ')) return 1;
  const want = kinds?.size === 1 ? [...kinds][0] : kinds ? '' : infinitive(russian) && /(?:ать|ять|ить|еть|уть|ыть|оть|ться|тись|чься|зти|сти)$/.test(russian) ? 'v' : '';
  if (!want) return 1;
  const classes = new Set((entries.get(german) ?? []).map((e) => wordClass(e.pos)));
  const noun = classes.size ? classes.has('n') : /^[A-ZÄÖÜ]/.test(german);
  if (want === 'n') return noun ? 1 : 0.4;
  if (want === 'v') return classes.has('v') || (!classes.size && /n$/.test(german)) ? 1 : 0.3;
  return noun ? (want === 'a' ? 0.35 : 0.5) : 1;
}

// ß after a short vowel, as written before 1996: "Schluß", "bißchen", "Rußland" — but "Fuß", "Maß", "Straße" stay.
const OLD_SPELLING = [
  [/((?:schl|gen|verdr|kompromi|entschl|fl|(?<!\p{L})n|(?<!\p{L})k|(?<!\p{L}|bei|vor)g|sch|r(?=ußl)|bew|(?<!\p{L})(?:ge)?w|(?<!\p{L})(?:ge)?m)u)ß(?!e(?![rst]?st|n))/giu, '$1ss'],
  [/((?:(?<!\p{L})|[^aeuäöü])i)ß/giu, '$1ss'],
  [/((?:(?<!s)p|(?<!\p{L})(?:d|f|h|n|l)|bl|kr|erl|anl|unterl|verl|einl)a)ß(?!en)/giu, '$1ss'],
  [/((?:proz|kongr|exz|abs|fr|verg|(?<!\p{L})[km]|(?<!\p{L}))e)ß(?!en)/giu, '$1ss'],
  [/((?:l|h|m)ä)ß(?=t|lich)/giu, '$1ss'],
  [/((?:schl|(?<!\p{L})r)o)ß/giu, '$1ss'],
  [/((?:m|k|schl)ü)ß(?=t|te|l|chen)/giu, '$1ss'],
];

const HIDDEN = /[\u00ad\u200b-\u200f\u2060\ufeff]/g; // soft hyphens and the like, copied from web pages
const LOOKALIKE = { a: 'а', á: 'а', e: 'е', é: 'е', ë: 'ё', o: 'о', ó: 'о', p: 'р', c: 'с', x: 'х', y: 'у', ý: 'у', A: 'А', B: 'В', C: 'С', E: 'Е', H: 'Н', K: 'К', M: 'М', O: 'О', P: 'Р', T: 'Т', X: 'Х' };
const LABEL = /^(?:(?:спорт|разг|неформ|техн|перен|религ|устар?|уст|пренебр|почт|собир|неисч|исч|регион|сельскохоз|полигр|мануф|унич|уничиж|шутл|тж|австр|маркет|диал|геол|простонар|ю\.-нем|от собств|имя собств|в разн\. знач)\.:?\s*)+(?=\S)/i;

/** "поле (для гольфа)" → "поле для гольфа", but "мириться (с чем-либо)" → "мириться" and "положиться (на)" → "положиться". */
const unbracket = (text) =>
  text.replace(/^\(одна\) /, '').replace(/(^|\s)\(([^()]*)\)(?=\s|$)/g, (_, space, note) => {
    const words = note.split(/[,/]/)[0].trim();
    return /^[а-яё -]{4,}$/.test(words) && !/^(?:об?|про) |-(?:либо|нибудь|л|н)(?!\p{L})/u.test(words) && !/^\p{Lu}/u.test(text) ? `${space}${words}` : space;
  });

/**
 * Tidies a Russian translation: "глиобластóма" (with a Latin ó) → "глиобластома", "разг. сдача" → "сдача",
 * "(живое) существо" → "живое существо". '' for literal translations ("букв. кошка в мешке"), notes and leftovers of markup.
 */
export function tidyRussian(text) {
  let w = text;
  if (!/^[а-яё -]+$/i.test(w)) {
    w = w
      .replace(/&#(\d+);?/g, (_, n) => String.fromCodePoint(Number(n)))
      .replace(HIDDEN, '')
      .normalize('NFC')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/(?<=[а-яё])[a-zëéóáý]|[a-zëéóáý](?=[а-яё])/gi, (c) => LOOKALIKE[c] ?? c)
      .replace(/^([^:]+): (?:мужское|женское) имя$/, '$1')
      .replace(/''|_/g, ' ');
    w = unbracket(w)
      .replace(/\([^()]*(?:\)|$)/g, ' ')
      .replace(LABEL, '')
      .replace(/(?<=\S) (?:и т\. ?[пд]|тж\. перен)\.?$/, '')
      .replace(/\s*(?:\.{3}|…)\s*/g, ' … ')
      .replace(/\s+[!?]+$|(?<=^[\p{L}-]+)[!?]+$/u, '')
      .replace(/^ … | … $/g, '')
      .replace(/(?<=[\p{L}.])[,;:]+\s*$/u, '')
      .replace(/^т\. ?е\.?$/, 'т. е.')
      .trim();
    if (/^(?:букв|дословно|употр)|^\d\)|[a-z:=<>{}[\]|~≈*→#&@$₽¹()\\]/i.test(w) || !/\p{L}|\d/u.test(w)) return '';
  }
  if (/^(?:разг|не?исч|возв|мн\. ч|ср\. р)$/i.test(w)) return '';
  return w.replace(/\s+/g, ' ').trim();
}

/** "Schluß" → "Schluss" */
export const newSpelling = (text) => (text.includes('ß') ? OLD_SPELLING.reduce((t, [re, to]) => t.replace(re, to), text) : text);

/**
 * Tidies a German translation given for a Russian word: "(tiefer) Einschnitt" → "Einschnitt", "guten Tag!" → "guten Tag".
 * '' for endings ("-ung"), grammar notes ("mit + D") and words torn apart by stress marks ("Fl a sche", "Wasser s").
 */
export function tidyGerman(text) {
  const w = newSpelling(text.replace(HIDDEN, '').replace(/ẞ/g, 'ß'))
    .replace(/\((sich)\)/g, '$1')
    .replace(/\([^()]*\)/g, ' ')
    .replace(/\s*(?:\.{3}|…)\s*/g, ' … ')
    .replace(/\s+/g, ' ')
    .replace(/^auf (\p{Lu}[\p{L}-]+) bezogen$/u, '$1-') // "auf Kursk bezogen" explains курский
    .replace(/^ ?… | …? ?$/g, '')
    .replace(/(?<=\p{L}) ?[!?]+$/u, '')
    .trim();
  // A lone "n" is left over from a list such as "Bonbon m, n".
  if (!w || /^[fmns]$/.test(w) || /^-|[+/=()~≈*:&#|]|^\d+\. \p{Lu}|\bj-?m[dn]?\b|\bj-[mn]\b/u.test(w)) return '';
  const parts = w.split(' ');
  // "Biss Bisses": the genitive after the word.
  if (parts.length === 2 && /^\p{Lu}/u.test(parts[0]) && parts[1].startsWith(parts[0]) && /^(?:e?s|en|n)$/.test(parts[1].slice(parts[0].length))) return parts[0];
  if (parts.length > 1 && (parts.some((p) => /^(?:[a-zäöüß]|ie|ei|eu|au|äu|ee|aa|oo)$/.test(p)) || /^\p{Lu} \p{Ll}/u.test(w))) return '';
  return w;
}

/** "die Version" is "версия", although one page writes "Версия": only the small spelling has a page of its own (`titles`). */
export function smallLetter(word, titles) {
  const small = word[0].toLowerCase() + word.slice(1);
  return !titles.has(word) && titles.has(small) ? small : word;
}

const ENGLISH_CLASS = { Noun: 'n', 'Proper noun': 'n', Verb: 'v', Adjective: 'o', Adverb: 'o', Pronoun: 'o', Preposition: 'o', Conjunction: 'o', Interjection: 'o', Numeral: 'o', Determiner: 'o', Particle: 'o', Article: 'o' };
const senseFactor = (rank) => 1 / (1 + 0.45 * (rank - 1));
const placeFactor = (place) => 1 / (1 + 0.3 * (place - 1));

/** Collects weighted evidence for the translations of one headword. */
class Ballot {
  constructor() {
    this.votes = new Map(); // key → { word, bySource: Map(source → weight), groups: Set }
  }
  add(key, word, source, weight, group, cap = Infinity) {
    let v = this.votes.get(key);
    if (!v) this.votes.set(key, (v = { key, word, bySource: new Map(), groups: new Set() }));
    if (word.startsWith('sich ') && !v.word.startsWith('sich ')) v.word = word; // "sich freuen" says more than "freuen"
    const before = v.bySource.get(source) ?? 0;
    // Several senses of one source count, but less than several sources do.
    v.bySource.set(source, Math.min(cap, Math.max(before, weight) + 0.25 * Math.min(before, weight)));
    v.groups.add(group);
  }
  /** Translations with their score, best first. `adjust(vote)` returns a factor. */
  ranked(adjust) {
    const out = [];
    for (const v of this.votes.values()) {
      let sum = 0;
      for (const w of v.bySource.values()) sum += w;
      const agreement = 1 + 0.25 * (v.bySource.size - 1);
      out.push({ key: v.key, word: v.word, groups: v.groups, sources: v.bySource.size, score: sum * agreement * adjust(v) });
    }
    return out.sort((a, b) => b.score - a.score || (a.word < b.word ? -1 : 1));
  }
}

/**
 * Groups ranked translations into meanings: words that some source lists under the same sense are synonyms.
 * Returns [{ score, words: ['скамейка', 'скамья'] }, { score, words: ['банк'] }], best first.
 * Synonyms much weaker than the best word of their meaning are left out.
 */
export function meanings(ranked, { maxMeanings = 6, maxWords = 3, floor = 0.1, synonymFloor = 0.25 } = {}) {
  const out = [];
  const best = ranked[0]?.score ?? 0;
  for (const v of ranked) {
    if (v.score < best * floor) break;
    let same;
    for (const g of v.groups) if ((same = out.find((m) => m.groups.has(g)))) break;
    if (same) {
      if (same.words.length < maxWords && v.score >= same.score * synonymFloor) same.words.push(v.word);
    } else if (out.length < maxMeanings) out.push({ score: v.score, sources: v.sources, words: [v.word], groups: v.groups });
  }
  return out.map(({ score, sources, words }) => ({ score, sources, words }));
}

/** How the Russian words are spelled in the word lists: ё or е. */
export const russianSpelling = (headwords) => {
  const spellings = new Map(); // russianKey → Set of spellings
  for (const w of headwords) {
    const key = russianKey(w);
    if (!spellings.has(key)) spellings.set(key, new Set());
    spellings.get(key).add(w);
  }
  const apart = (key) => {
    const set = spellings.get(key);
    return set?.size > 1 && new Set([...set].map((w) => w.toLowerCase())).size > 1;
  };
  return {
    /** Key of a Russian word. "еще" and "ещё" are one word, but "все" and "всё" or "чем" and "чём" are two. */
    keyOf: (word) => (apart(russianKey(word)) ? word.toLowerCase() : russianKey(word)),
    /** The careful spelling: "ещё" for "еще". */
    careful: (word) => {
      const key = russianKey(word);
      if (/ё/.test(word) || apart(key)) return word;
      const yo = [...(spellings.get(key) ?? [])].find((w) => /ё/.test(w));
      return yo ? (word[0] === word[0].toLowerCase() ? yo.toLowerCase() : yo) : word;
    },
  };
};

/**
 * @param {object} s sources
 *   german:  Map(lemma → [{ pos, article, senses: [{n, rare}], tr: [{ n, words }] }])          de.wiktionary
 *   bases:   Map(form or old spelling → [{ lemma, cls }])                                      de.wiktionary
 *   germanAtRussian:  Map(lemma → [{ kind, gender, senses: [{ n, rare, words }], same }])      ru.wiktionary
 *   russianAtRussian: [{ t, s: [{ n, words: [{ word, gender, sich }] }] }]                     ru.wiktionary
 *   russianAtGerman:  the same shape                                                          de.wiktionary
 *   openRussian:      the same shape                                                          OpenRussian
 *   english:          [{ t, g, pos, de: [{ word, gender, sich }], ru: [{ word }] }]            en.wiktionary
 *   russianHeadwords: iterable of Russian headwords spelled with ё                             ru.wiktionary, OpenRussian
 *   russianTitles:    Set of the Russian headwords of                                         ru.wiktionary
 *   russianKinds:     Map(russian key → Set('n' noun | 'v' verb | 'a' adjective | 'o' other)) OpenRussian
 *   zipf: { de: (word) => 0…8, ru: (word) => 0…8 }                                            word frequency
 * @returns {{ de: Map, ru: Map }} de: lemma → [{ cls, article, pos, parts, ranked }], ru: key → { word, own, ranked }
 */
export function merge(s, { oneWayDe = 0.45, commonDe = 0.1, oneWayRu = 0.9, commonRu = 0.2 } = {}) {
  const known = (w) => s.german.has(w);
  const { keyOf, careful } = russianSpelling(s.russianHeadwords);
  /** Today's dictionary form of a German word as some source spells it: "Schloß" → "Schloss". */
  const germanLemma = (word) => {
    const w = word.replace(HIDDEN, '').replace(/\s+/g, ' ').trim();
    if (!w || known(w)) return w;
    if (isAdjectivalNoun(w, s)) return w.slice(0, -1);
    if (w.includes(' ')) return w.startsWith('sich ') && known(w.slice(5)) ? w.slice(5) : w;
    // "Schloß" is "Schloss", "letzter" is "letzte" — but "weniger" is not "wenig" and "Kinder" is not "Kind".
    const list = s.bases.get(w) ?? [];
    const base = list.find((b) => b.cls === '' && known(b.lemma)) ?? (list.every((b) => b.cls === 'o') ? list.find((b) => known(b.lemma)) : undefined);
    if (base) return base.lemma;
    if (list.length) return w;
    const other = w[0] === w[0].toLowerCase() ? w[0].toUpperCase() + w.slice(1) : w[0].toLowerCase() + w.slice(1);
    return known(other) ? other : w;
  };

  // German headwords; homographs of the same class and article are joined ("die Bank" and "die Bank"), but not
  // "der Gläubiger" (the creditor) and "der Gläubige", which share the page "Gläubiger".
  const heads = new Map();
  const headsOf = (lemma) => {
    let list = heads.get(lemma);
    if (list) return list;
    list = [];
    (s.german.get(lemma) ?? []).forEach((e, index) => {
      const cls = wordClass(e.pos);
      let h = list.find((x) => x.cls === cls && x.article === e.article && x.adj === !!e.adj);
      if (!h) list.push((h = { cls, article: e.article, pos: e.pos, name: !!e.name, adj: !!e.adj, parts: [], ballot: new Ballot() }));
      h.parts.push({ ...e, index });
    });
    for (const h of list) Object.assign(h, withAdjectives(lemma, h.article, h.parts.flatMap((p) => p.forms), s));
    if (!list.length) list.push({ cls: /^[A-ZÄÖÜ][^ ]*$/.test(lemma) ? 'n' : 'o', article: '', pos: '', adj: /es?$/.test(lemma) && isAdjectivalNoun(lemma.replace(/s?$/, 'r'), s), parts: [], ballot: new Ballot() });
    heads.set(lemma, list);
    return list;
  };

  /**
   * "Jugendliche" for a boy is the page "Jugendlicher", "Ganze" is "Ganzes"; without a gender the Russian word decides.
   * Of "das Große Spiel" and "der Reihe nach" the sources only kept "Große Spiel" (n) and "Reihe nach" (m).
   */
  const adjectival = (lemma, gender, russianWord) => {
    if (gender && lemma.includes(' ') && !known(lemma)) {
      const full = `${{ m: 'der', f: 'die', n: 'das' }[gender]} ${lemma}`;
      if (known(full) || s.germanAtRussian.has(full)) return full;
      const words = lemma.split(' ');
      const weak = gender === 'f' ? /en$/ : /e$/;
      const adjectives = words.findIndex((w) => !weak.test(w) || !isAdjectiveForm(w, s));
      // "nordische Länder" (n) is a plural, not "nordisches Länder".
      const isNoun = (w) => (s.german.get(w) ?? []).some((e) => wordClass(e.pos) === 'n' && (gender === 'f' || e.article.split('/').some((a) => GENDER_OF[a] === gender)));
      for (let n = adjectives; n > 0; n--) {
        if (isNoun(words[n]) || (gender === 'f' && s.bases.has(words[n]))) return words.map((w, i) => (i < n ? (gender === 'f' ? w.slice(0, -1) : w + (gender === 'm' ? 'r' : 's')) : w)).join(' ');
      }
      return lemma;
    }
    if (!/e$/.test(lemma)) return lemma;
    const page = (end) => s.german.get(lemma + end)?.some((e) => e.adj);
    if (page('s') && (gender === 'n' || (!gender && /[ое]$/.test(russianWord)) || (gender !== 'm' && !page('r')))) return `${lemma}s`;
    return page('r') && (gender === 'm' || (!gender && !/[ая]$/.test(russianWord))) ? `${lemma}r` : lemma;
  };

  const isName = (russianWord) => /^\p{Lu}/u.test(russianWord);

  /** The homograph that evidence without its own article belongs to, and how well it fits (0…1). */
  const pick = (list, { gender = '', cls = '', keys = [], name = false } = {}) => {
    // "Египет" is the country Ägypten, which has no article, not the entry "das Ägypten" ("das alte Ägypten").
    const names = name ? list.filter((h) => h.name) : [];
    if (names.length) return [names.find((h) => keys.some((k) => h.ballot.votes.has(k))) ?? names[0], 1];
    const ofClass = cls ? list.filter((h) => h.cls === cls || !h.parts.length) : list;
    const fit = ofClass.length ? 1 : 0.4;
    let found = ofClass.length ? ofClass : list;
    const ofGender = gender ? found.filter((h) => h.article.split('/').some((a) => GENDER_OF[a] === gender)) : [];
    if (ofGender.length) found = ofGender;
    return [found.find((h) => keys.some((k) => h.ballot.votes.has(k))) ?? found[0], fit];
  };

  const ru = new Map(); // russian key → { spellings: Map(word → evidence), ballot, own }
  const russian = (word) => {
    const key = keyOf(word);
    let r = ru.get(key);
    if (!r) ru.set(key, (r = { spellings: new Map(), ballot: new Ballot(), own: false }));
    return r;
  };
  /**
   * The usual spelling: "версия", although one page writes "Версия"; the small letter when in doubt ("луна", "Луна").
   * OpenRussian writes names with a small letter, too ("сибирь"), so it needs the page in the Russian Wiktionary.
   */
  const usual = ({ spellings }) => {
    const evidence = ([w, sum]) => sum * (w !== w.toLowerCase() ? 1 : s.russianTitles.has(w) ? 2 : 0.5);
    return [...spellings].sort((a, b) => evidence(b) - evidence(a))[0][0];
  };
  // Gender of the nouns that have no page in the German Wiktionary, according to the other sources.
  const genders = new Map(); // lemma → { m, f, n }: how many entries say so
  const countGender = (word, given) => {
    const lemma = germanLemma(word);
    const gender = isAdjectivalNoun(word, s) ? 'm' : given; // "Zuckerkranker"
    if (!gender || !lemma || known(lemma)) return;
    if (!genders.has(lemma)) genders.set(lemma, { m: 0, f: 0, n: 0 });
    genders.get(lemma)[gender]++;
  };
  for (const [title, homographs] of s.germanAtRussian) for (const hg of homographs) countGender(title, hg.gender);
  for (const list of [s.russianAtRussian, s.russianAtGerman, s.openRussian]) {
    for (const { s: senses } of list) for (const { words } of senses) for (const w of words) countGender(tidyGerman(w.word), w.gender);
  }
  for (const { de } of s.english) for (const w of de) countGender(tidyGerman(w.word), w.gender);
  const guessed = new Map(); // lemma → how its article is found
  /**
   * Article of a noun without a page: "das Wachsen", "die Beziehungen", "die Rückleuchte". Names have none
   * ("Petrowitsch"); rivers and the like, which do, have pages. null: not a dictionary form ("Genusses").
   */
  const articleOf = (lemma, russianWord) => {
    let g = guessed.get(lemma);
    if (!g) {
      const nouns = (s.bases.get(lemma) ?? []).filter((x) => x.cls === 'n');
      const count = genders.get(lemma);
      let gender = count ? ['f', 'm', 'n'].sort((x, y) => count[y] - count[x])[0] : '';
      const compound = GENDER_OF[compoundArticle(lemma, s.german, s.bases)];
      if (gender && compound) gender = compound;
      if (ARTICLES.has(lemma)) gender = GENDER_OF[ARTICLES.get(lemma)];
      const verb = /n$/.test(lemma) && Boolean(s.german.get(lemma[0].toLowerCase() + lemma.slice(1))?.some((e) => wordClass(e.pos) === 'v'));
      guessed.set(lemma, (g = {
        genitive: nouns.length > 0 && nouns.every((x) => lemma === `${x.lemma}es`),
        plural: nouns.length > 0,
        verb,
        neuter: gender === 'n',
        person: Boolean(count?.m && gender !== 'n' && isAdjectivalNoun(`${lemma}r`, s)),
        woman: count?.f ? /(?:ица|уха|ка|ая|ша)$/ : /(?:ица|уха)$/,
        article: lemma.includes(' ') ? '' : gender ? { m: 'der', f: 'die', n: 'das' }[gender] : articleByRule(lemma, s.german),
      }));
    }
    if (g.genitive) return null;
    if (g.verb && (g.neuter || !g.plural || /(?:ость|[ео]?ние|ие|ство)$/.test(russianWord))) return 'das';
    if (g.plural) return 'die';
    if (g.person) return g.woman.test(russianWord) ? 'die' : 'der'; // ровесница: die Gleichaltrige
    return isName(russianWord) || /[сц]кий$/.test(russianWord) ? '' : g.article; // "петербургский": Petersburger
  };
  /** One piece of evidence that German `lemma` (homograph h) and Russian `word` translate each other. */
  const vote = (lemma, h, text, source, weightDe, weightRu, group, { cap, sich = false } = {}) => {
    const word = tidyRussian(text);
    if (!word || (h.name && /^(?:женское|мужское) имя$/.test(word))) return;
    // An article left over from "die [[Sowjetmacht]]", a grammar note given instead of a translation.
    if (/^(?:der|die|das|ein|eine|einen|sich|etw|jmd)$/.test(lemma) && !/^(?:который|тот|та|то|это|один|одна|одно|себя)$/.test(word)) return;
    if (/^\p{Ll}/u.test(lemma) && /(?:^| )(?:местоимение|частица|глагол|артикль|предлог|союз)$|^(?:суффикс|приставка|образует) /.test(word)) return;
    h.ballot.add(keyOf(word), careful(word), source, weightDe, group, cap);
    let headword = shown(lemma, h);
    if (!h.parts.length && /^\p{Lu}/u.test(lemma)) {
      const article = articleOf(lemma, word);
      if (article === null) return;
      if (article) headword = shown(lemma, { article, adj: h.adj });
    }
    const r = russian(word);
    r.spellings.set(careful(word), (r.spellings.get(careful(word)) ?? 0) + weightRu);
    r.ballot.add(headword, sich ? `sich ${lemma}` : headword, source, weightRu, group, cap);
  };

  // 1. de.wiktionary: Russian translations of German words, sense by sense.
  for (const lemma of s.german.keys()) {
    for (const h of headsOf(lemma)) {
      for (const part of h.parts) {
        const order = part.senses.map((x) => x.n);
        for (const { n, words } of part.tr) {
          const at = order.indexOf(n) >= 0 ? order.indexOf(n) : order.indexOf(n.replace(/\D/g, ''));
          const rank = at >= 0 ? at + 1 : n === '*' ? 2 : Number.parseInt(n, 10) || 2;
          const rare = part.senses[at]?.rare ? 0.4 : 1;
          words.forEach((w, i) => {
            const f = senseFactor(rank) * placeFactor(i + 1) * rare;
            vote(lemma, h, w, 'dewikt', f, 0.6 * f, `a${lemma}|${part.index}|${n}`);
          });
        }
      }
    }
  }
  // 2. ru.wiktionary: German words explained in Russian.
  for (const [title, homographs] of s.germanAtRussian) {
    const lemma = germanLemma(title);
    homographs.forEach((hg, index) => {
      let { senses } = hg;
      if (!senses.length && hg.same) senses = (s.germanAtRussian.get(hg.same) ?? [])[0]?.senses ?? [];
      if (!senses.length) return;
      const keys = senses.flatMap((x) => x.words.map(keyOf));
      const [h, fit] = pick(headsOf(lemma), { gender: hg.gender, cls: { s: 'n', v: 'v', a: 'o' }[hg.kind] ?? '', keys });
      senses.forEach((sense, k) => {
        sense.words.forEach((w, i) => {
          const f = 0.9 * fit * senseFactor(k + 1) * placeFactor(i + 1) * (sense.rare ? 0.4 : 1) * (w.split(' ').length > 2 ? 0.6 : 1);
          vote(lemma, h, w, 'ruwikt', f, 0.6 * f, `c${title}|${index}|${sense.n}`);
        });
      });
    });
  }
  // 3. Russian headwords translated into German.
  const reverse = (list, source, weight) => {
    for (const { t: title, s: senses } of list) {
      const t = tidyRussian(title);
      if (!t) continue;
      russian(t).own = true;
      senses.forEach((sense, k) => {
        sense.words.forEach(({ word: text, gender, sich }, i) => {
          const word = tidyGerman(text);
          if (!word) return;
          const lemma = adjectival(germanLemma(word), gender, t);
          const [h, fit] = pick(headsOf(lemma), { gender, cls: sich ? 'v' : '', keys: [keyOf(t)], name: isName(t) });
          const f = weight * fit * senseFactor(k + 1) * placeFactor(i + 1);
          vote(lemma, h, t, source, 0.7 * f, f, `${source}${t}|${k}`, { sich });
        });
      });
    }
  };
  reverse(s.russianAtRussian, 'ruwikt-ru', 1);
  reverse(s.russianAtGerman, 'dewikt-ru', 0.8);
  reverse(s.openRussian, 'openrussian', 0.95);
  // 4. en.wiktionary: words that translate the same English sense.
  for (const { t, g, pos, de, ru: words } of s.english) {
    de.forEach(({ word: text, gender, sich }, i) => {
      const word = tidyGerman(text);
      if (!word) return;
      const lemma = adjectival(germanLemma(word), gender, words[0]?.word ?? '');
      const [h, fit] = pick(headsOf(lemma), { gender, cls: sich ? 'v' : (ENGLISH_CLASS[pos] ?? ''), keys: words.map((x) => keyOf(x.word)), name: pos === 'Proper noun' });
      words.forEach((r, j) => {
        const f = 0.6 * fit * placeFactor(i + 1) * placeFactor(j + 1);
        vote(lemma, h, r.word, 'enwikt', f, f, `e${t}|${g}`, { cap: 1, sich });
      });
    });
  }

  for (const [lemma, list] of heads) {
    for (const h of list) {
      h.ranked = h.ballot.ranked((v) => (1 + commonDe * (s.zipf.ru(v.word) - 4)) * classFit(h.cls, h.pos, v.word));
      if (!h.parts.length && h.cls === 'n' && h.ranked.length) h.article = articleOf(lemma, h.ranked[0].word) ?? '';
      // Not for names: "Frank" and "die Mosel" are "Франк" and "Мозель", "der Frank" is "франк".
      if (!h.parts.some((p) => p.name) && (h.article || !/^\p{Lu}/u.test(lemma))) for (const v of h.ranked) v.word = smallLetter(v.word, s.russianTitles);
    }
  }
  const back = new Map();
  const isGermanName = (w) => known(w) && s.german.get(w).every((e) => e.name);
  for (const [key, r] of ru) {
    if (!r.spellings.size) continue; // no translation
    let word = usual(r);
    const kinds = s.russianKinds.get(russianKey(key));
    const ranked = r.ballot.ranked((v) => {
      const bare = v.word.replace(/^(?:der|die|das|sich) /, '');
      const phrase = bare.includes(' ') && !word.includes(' ') && !known(bare);
      // Explanations come after proper translations ("Rat der Stadt" after "der Stadtrat"), and so do names: бонна is
      // a nursemaid, not Bonn. But "nach oben" and "in der Nähe" are what people say.
      const explains = phrase && /\p{Lu}/u.test(bare) && !/^(?:von|nach|zu[mr]?|in|i[mn]s?|a[mn]s?|auf|aus|bei|beim|für|mit|um|unter|über|vor|ohne|so|es|man) /.test(bare);
      const usable = bare.endsWith('-') ? 0.4 : explains ? 0.6 : known(bare) || bare.includes(' ') || s.bases.has(bare) ? 1 : 0.6;
      const fit = !isName(word) && isGermanName(bare) ? 0.5 : germanFit(word, kinds, bare, s.german);
      return (1 + commonRu * (Math.min(phrase ? 4.5 : 8, s.zipf.de(bare)) - 4)) * usable * fit;
    });
    if (!ranked.length) continue;
    if (isGermanName(ranked[0].word)) word = [...r.spellings.keys()].find(isName) ?? word; // "палестина" is Palästina
    back.set(key, { word, own: r.own, ranked });
  }

  // A good translation also works the other way round: "боевик" is a poor answer for "Attraktion", because
  // the good answers for "боевик" are others.
  const share = (ranked) => new Map(ranked.map((v) => [v.key, v.score / ranked[0].score]));
  const deShare = new Map(); // "die Bank" → Map(russian key → 0…1)
  for (const [lemma, list] of heads) for (const h of list) if (h.ranked.length) deShare.set(shown(lemma, h), share(h.ranked));
  const ruShare = new Map();
  for (const [key, r] of back) ruShare.set(key, share(r.ranked));
  const both = (ranked, oneWay, other) =>
    ranked.map((v) => ({ ...v, score: v.score * (oneWay + (1 - oneWay) * Math.sqrt(other(v) ?? 0)) })).sort((a, b) => b.score - a.score || (a.word < b.word ? -1 : 1));
  const de = new Map();
  for (const [lemma, list] of heads) {
    for (const h of list) h.ranked = both(h.ranked, oneWayDe, (v) => ruShare.get(v.key)?.get(shown(lemma, h)));
    de.set(lemma, list.map(({ ballot: _, ...h }) => h));
  }
  for (const [key, r] of back) r.ranked = both(r.ranked, oneWayRu, (v) => deShare.get(v.key)?.get(key));
  return { de, ru: back };
}
