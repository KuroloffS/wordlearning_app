// Reads the German ↔ Russian content of three Wiktionaries (de, ru, en) into plain data.
// Pure functions: wikitext in, objects out. Used by build.mjs.

const CYRILLIC = /[\u0400-\u04FF]/;
const LATIN = /[A-Za-zÄÖÜäöüß]/;
const GENDER_ARTICLE = { m: 'der', f: 'die', n: 'das' };

/** Removes stress marks: "за́мок" → "замок" (й and ё stay as they are). */
export const plainRussian = (s) =>
  s.normalize('NFC').replace(/[\u0300\u0301]/g, '').replace(/ѐ/g, 'е').replace(/ѝ/g, 'и').replace(/Ѐ/g, 'Е');

const isRussian = (s) => CYRILLIC.test(s) && !LATIN.test(s);
const isGerman = (s) => LATIN.test(s) && !CYRILLIC.test(s);

/** Turns wikitext into plain text: links → their text, translation templates → the word, everything else in {{…}} away. */
function plain(wikitext) {
  let s = wikitext
    .replace(/<!--[\s\S]*?(?:-->|$)/g, ' ')
    .replace(/<ref[^>]*\/>|<ref[\s\S]*?<\/ref>/g, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;|\u00a0/g, ' ')
    .replace(/\{\{Üt?\??\|(?:ru|de)\|([^{}|]*)[^{}]*\}\}/g, '$1')
    .replace(/\{\{(?:t:=|=)\|([^{}|]*)[^{}]*\}\}/g, '$1');
  for (let i = 0; i < 4 && s.includes('{{'); i++) s = s.replace(/\{\{[^{}]*\}\}/g, ' ');
  return s
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1')
    .replace(/'''/g, '')
    .replace(/''[^'\n]*''/g, ' ') // remarks in italics: ''für A'', ''груб.''
    .replace(/''/g, ' ');
}

/** "a, b (note); c" → ['a', 'b', 'c'] */
function items(text, accept, maxWords) {
  let s = text;
  for (let i = 0; i < 3 && /\([^()]*\)/.test(s); i++) s = s.replace(/\([^()]*\)/g, ' ');
  const out = [];
  for (const piece of s.split(/[,;/]|\s[–—]\s|\[\d+[a-z]?\]/)) {
    const w = piece
      .replace(/[\u00ab\u00bb„“”"]/g, '')
      .replace(/\s+/g, ' ')
      .replace(/^[\s.:!?…*#=\-–—)\]]+|[\s.:…*=–—([]+$|\s-$/g, '')
      .trim();
    if (w && w.length <= 60 && accept(w) && w.split(' ').length <= maxWords && !/[|{}[\]<>=]/.test(w) && !out.includes(w)) out.push(w);
  }
  return out;
}

export const russianItems = (wikitext, maxWords = 4) => items(plainRussian(plain(wikitext)), isRussian, maxWords);

/**
 * German words of a translation line: "[[Schlüssel]] {{m}} -s, =" → [{ word: 'Schlüssel', gender: 'm' }],
 * "sich [[freuen]]" → [{ word: 'freuen', gender: '', sich: true }].
 * `strict` is for explanations written in German: only single words or fully linked terms are translations there.
 */
export function germanItems(wikitext, { maxWords = 4, strict = false } = {}) {
  const out = [];
  let s = wikitext.replace(/<!--[\s\S]*?(?:-->|$)/g, ' ');
  for (let i = 0; i < 3 && /\([^()]*\)/.test(s); i++) s = s.replace(/\([^()]*\)/g, ' ');
  for (const piece of s.split(/[,;/](?![^[]*\]\])(?![^{]*\}\})/)) {
    const gender = piece.match(/\{\{([mfn])\}\}/)?.[1] ?? piece.match(/\]\]\s*''([mfn])''/)?.[1] ?? '';
    const [word] = items(plain(piece).replace(/(^|\s)-\S*/g, ' '), isGerman, maxWords);
    if (!word) continue;
    if (strict) {
      const loose = plain(piece.replace(/\[\[[^\]]*\]\]/g, ' ')).trim();
      if (piece.includes('[[') ? /\p{L}/u.test(loose) : word.includes(' ')) continue;
    }
    pushGerman(out, word, gender);
  }
  return out;
}

/** Splits off the article ("das Haus") or "sich" ("sich freuen") and collects the word once. */
export function pushGerman(out, text, gender = '') {
  const article = text.match(/^(der|die|das)\s+(?=[A-ZÄÖÜ])/)?.[1];
  const sich = !article && /^sich\s+(?=[a-zäöü][a-zäöüß]*$)/.test(text);
  const word = article ? text.slice(4).trim() : sich ? text.slice(5).trim() : text;
  if (!word || out.some((x) => x.word === word)) return;
  out.push({ word, gender: gender || (article ? { der: 'm', die: 'f', das: 'n' }[article] : ''), ...(sich ? { sich } : {}) });
}

const FORM_POS = /Form\b|^Partizip|^Komparativ$|^Superlativ$|Infinitiv$|Gerundivum$/;
const FORM_FIELD = /^(?:Nominativ|Genitiv|Dativ|Akkusativ|Präsens|Präteritum|Partizip|Konjunktiv|Imperativ|Positiv|Komparativ|Superlativ)/;
const PLACE_WITH_ARTICLE = /(?:land|gebirge|gebiet|meer|tal|viertel|becken|delta|moor|haff|massiv|plateau|reich|kum|gäu)$|^(?:Elsass|Tessin|Wallis|Engadin|Kosovo|Pentagon|Vaterland)$/;
const PLACE_WITHOUT_ARTICLE = /(?:mai|deutsch|russ|eng|griechen|finn|thai|ir|is|est|lett|liv|neusee|see|hol|grön|schott|kur|lapp|jüt|got|queens|mary|swasi|somali|neufund|hel|fries|zu|matabele)land$|(?:öster|frank)reich$|wuppertal$/i;
const RARE = /veraltet|veraltend|historisch|landschaftlich|regional|mundartlich|dichterisch|selten|fachsprachlich/i;

/** The numbered senses of "{{Bedeutungen}}": [{ n: '1', rare: false }, …] */
function germanSenses(section) {
  const block = section.match(/\{\{Bedeutungen\}\}[^\n]*\n([\s\S]*?)(?=\n\s*\n|\n\{\{[A-ZÄÖÜ][^|{}]*\}\}|\n==|$)/)?.[1] ?? '';
  const out = [];
  for (const line of block.split('\n')) {
    const m = line.match(/^:+\s*\[(\d+[a-z]?)\]\s*(.*)$/);
    if (m) out.push({ n: m[1], rare: RARE.test(m[2].slice(0, 120)) });
  }
  return out;
}

/**
 * All German entries of a de.wiktionary page:
 * { entries: [{ lemma, pos, article, name, adj, ipa, audio, senses, tr: [{ n, words }], forms, weak }],
 *   bases: [{ lemma, cls }] }  — dictionary forms this page is an inflected form of; cls 'n' noun, 'v' verb,
 *   'c' comparative or superlative, 'o' other, '' another spelling of the same word.
 * article: the usual one first ("das/die" for Foto); name: person, place …; adj: declined like an adjective, the
 * title is then the form without article ("Jugendlicher" for der Jugendliche); weak: forms of a noun that are only
 * genitive or dative ("Dachs", "Dächern").
 */
export function parseGermanPage(title, wikitext) {
  const text = wikitext.replace(/^[ \t]+(?==)/gm, ''); // some headings are indented
  const entries = [];
  const bases = [];
  const base = (lemma, cls) => {
    if (lemma && lemma !== title && !bases.some((b) => b.lemma === lemma && b.cls === cls)) bases.push({ lemma, cls });
  };
  for (const section of text.split(/^(?==== *\{\{Wortart\|)/m)) {
    const header = section.match(/^=== *(\{\{Wortart\|[^\n]*)/)?.[1];
    if (!header) {
      // Old or Swiss spellings are pages that only point to today's spelling.
      const current = section.match(/\{\{(?:Alte Schreibweise|Schweizer und Liechtensteiner Schreibweise)\|([^|}\n]+)/)?.[1]?.trim();
      if (current) base(current, '');
      continue;
    }
    const kinds = [...header.matchAll(/\{\{Wortart\|([^|}]+)/g)].map((m) => m[1].trim());
    for (const m of section.matchAll(/\{\{Grundformverweis([^|}]*)((?:\|[^|}\n]*)+)\}\}/g)) {
      const cls = /Konj/.test(m[1]) ? 'v' : /Komparativ|Superlativ/.test(header) ? 'c' : /^[A-ZÄÖÜ]/.test(title) && /Deklinierte Form/.test(header) ? 'n' : 'o';
      const lemma = m[2].split('|').find((x) => x.trim() && !x.includes('=')) ?? '';
      base(lemma.split('#')[0].trim(), cls);
    }
    const current = section.match(/\{\{(?:Alte Schreibweise|Schweizer und Liechtensteiner Schreibweise)\|([^|}\n]+)/)?.[1]?.trim();
    if (current) base(current, '');
    const pos = kinds.find((k) => !FORM_POS.test(k));
    // "Wagen" is a word of its own and also the old spelling of "Waagen".
    if (!pos || (current && !/\{\{Bedeutungen\}\}/.test(section))) continue;

    const fields = [];
    const table = section.match(/\{\{Deutsch [^|\n{}]*Übersicht[^\n]*\n([\s\S]*?)\n\}\}/)?.[1] ?? '';
    for (const line of table.split('\n')) {
      const m = line.match(/^\s*\|\s*([^=]+?)\s*=\s*(.*?)\s*$/);
      if (m) fields.push([m[1], m[2]]);
    }
    const forms = new Set();
    const strong = new Set();
    for (const [name, value] of fields) {
      if (!FORM_FIELD.test(name)) continue;
      for (const v of plain(value).split(/[,/]|\s{2,}/)) {
        const w = v.trim().replace(/!$/, '').replace(/^(?:der|die|das|des|dem|den|am)\s+/, '');
        if (!w || w === title || !isGerman(w) || w.length > 60) continue;
        forms.add(w);
        if (!/^(?:Genitiv|Dativ)/.test(name)) strong.add(w);
      }
    }
    const weak = kinds.includes('Substantiv') ? [...forms].filter((f) => !strong.has(f)) : [];
    let genders = [...new Set([...header.matchAll(/\{\{([mfn])\}\}/g)].map((m) => m[1]))];
    for (const m of header.matchAll(/\{\{([mfn])([mfn])([mfn])?\.?\}\}/g)) genders.push(...[m[1], m[2], m[3]].filter(Boolean));
    if (!genders.length) genders = fields.filter(([k]) => /^Genus/.test(k)).map(([, v]) => v[0]).filter((g) => GENDER_ARTICLE[g]);
    genders = [...new Set(genders)];
    let article = '';
    if (kinds.includes('Substantiv')) {
      if (genders.length) article = genders.map((g) => GENDER_ARTICLE[g]).join('/');
      else if (/\{\{Pl\.?(?:\d)?\}\}|Pluraletantum|Plural/.test(header) || fields.some(([k, v]) => k === 'Genus' && /^(?:pl|0)/i.test(v))) article = 'die';
    }

    // "Russland", "Berlin", "Anna" — but "die Schweiz", "das Saarland".
    if (kinds.includes('Toponym')) {
      if (genders.includes('n') && (!PLACE_WITH_ARTICLE.test(title) || PLACE_WITHOUT_ARTICLE.test(title))) article = '';
    } else if (/\{\{Deutsch (?:Vorname|Nachname)[^\n{}]*Übersicht/.test(section)) article = '';

    const tr = [];
    const old = {}; // tables of the old layout number the senses inside the line
    let n = '';
    for (const m of section.matchAll(/\{\{Ü-Tabelle\|([^|\n]*)|^\*+ *\{\{ru\}\}:([^\n]*)/gm)) {
      if (m[1] !== undefined) {
        n = m[1].trim();
        continue;
      }
      for (const part of m[2].split(/(?=\[\d+[a-z]?(?:[,–-] ?\d+[a-z]?)*\])/)) {
        const own = part.match(/^\[(\d+[a-z]?)/)?.[1];
        const words = russianItems(part.replace(/^\[[^\]]*\]/, ''));
        if (!words.length) continue;
        const key = own ?? (n.match(/^\d+[a-z]?/)?.[0] || '*');
        (old[key] ??= { n: key, words: [] }).words.push(...words);
      }
    }
    tr.push(...Object.values(old));
    entries.push({
      lemma: title,
      pos,
      article,
      ...(kinds.some((k) => /^(?:Vorname|Nachname|Toponym|Eigenname|Straßenname)$/.test(k)) ? { name: true } : {}),
      ...(/\{\{Deutsch adjektivisch Übersicht|\{\{adjektivische Deklination\}\}/.test(section) ? { adj: true } : {}),
      ipa: section.match(/\{\{Lautschrift\|\s*(?!…?\s*\}|\.{3}\s*\})([^}|]+)\}\}/)?.[1]?.trim() ?? '', // "…": still missing
      audio: section.match(/\{\{Audio\|([^}|]+?\.(?:ogg|oga|opus|wav|mp3|flac))\s*[|}]/i)?.[1]?.trim() ?? '',
      senses: germanSenses(section),
      tr,
      forms: [...forms],
      ...(weak.length ? { weak } : {}),
    });
  }
  return { entries, bases };
}

/** Russian entry of a de.wiktionary page: [{ n, words: [{ word, gender }] }] (German words per sense). */
export function parseRussianAtGerman(text) {
  const out = [];
  for (const section of text.split(/^(?==== *\{\{Wortart\|)/m)) {
    if (/\{\{Wortart\|(?:Deklinierte|Konjugierte) Form/.test(section.slice(0, 200))) continue;
    const block = section.match(/\{\{Bedeutungen\}\}[^\n]*\n((?::[^\n]*(?:\n|$))+)/)?.[1] ?? '';
    for (const line of block.split('\n')) {
      const m = line.match(/^:+\s*(?:\[(\d+[a-z]?)[^\]]*\])?\s*(.*)$/);
      const words = m ? germanItems(m[2], { maxWords: 3, strict: true }) : [];
      if (words.length) out.push({ n: m[1] ?? '1', words });
    }
  }
  return out;
}

const RARE_RU = /\{\{(?:помета\.?\|)?(?:устар|стар|истор|рег|диал|спец|жарг|церк|поэт|редк|швейц|австр|ю\.-нем|с\.-нем)/;

/**
 * German entry of a ru.wiktionary page: homographs with their senses explained in Russian.
 * [{ kind: 's'|'v'|'a'|'', gender, senses: [{ n, rare, words }], same: 'Wort' }]  (`same`: "то же, что Wort")
 */
export function parseGermanAtRussian(text) {
  const out = [];
  for (const section of text.split(/^(?==+ *Морфологические)/m)) {
    const grammar = section.match(/\{\{(сущ|гл|прил|adv|нареч|числ|мест|prep|conj)[ .]*de\b([^\n]*)/);
    const kind = { сущ: 's', гл: 'v', прил: 'a' }[grammar?.[1]] ?? '';
    const gender = kind === 's' ? (grammar[2].match(/^\s+([mfn])\b/)?.[1] ?? '') : '';
    for (const m of section.matchAll(/^=+ *Значение[^\n=]*=+[^\n]*\n([\s\S]*?)(?=^=+[^\n]*=+ *$|(?![\s\S]))/gm)) {
      const senses = [];
      let same = '';
      let n = 0;
      for (const raw of m[1].split('\n')) {
        const line = raw.split(/\{\{пример|◆/)[0].trim();
        if (!line || /^(?:\{\{илл|\[\[(?:Файл|File|Изображение))/i.test(line)) continue;
        const body = line.replace(/^#+[:*]?\s*/, '');
        if (line.startsWith('#')) n++;
        const ref = body.match(/то же,? что (?:и )?(?:''|\{\{[^|}]*\||\[\[)+([^\]|}'{]+)/i)?.[1]?.trim();
        if (ref) {
          same ||= ref;
          continue;
        }
        const words = russianItems(body);
        if (words.length) senses.push({ n: Math.max(n, 1), rare: RARE_RU.test(body), words });
      }
      if (senses.length || same) out.push({ kind, gender, senses, same });
    }
  }
  return out;
}

/** Russian entry of a ru.wiktionary page: German translations per sense, [{ n, gloss, words: [{ word, gender }] }]. */
export function parseRussianPage(text) {
  const out = [];
  let n = 0;
  for (const block of text.split(/(?=\{\{перев-блок)/).slice(1)) {
    n++;
    const line = block.match(/^\s*\|\s*de\s*=([^\n]*)/m)?.[1];
    const words = line ? germanItems(line.replace(/\}\}\s*$/, (end) => (line.includes('{{') ? end : ''))) : [];
    if (words.length) out.push({ n, words });
  }
  return out;
}

/** German and Russian words of one en.wiktionary translation line ("* German: {{t+|de|Haus|n}}, {{t|de|…}}"). */
export function englishTranslations(line, lang) {
  const out = [];
  for (const m of line.matchAll(/\{\{tt?\+?\|([a-z-]+)\|((?:\[\[[^\]]*\]\]|[^{}|])+)((?:\|[^{}]*)?)\}\}/g)) {
    if (m[1] !== lang) continue;
    let word = m[2].replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/\s+/g, ' ').trim();
    if (lang === 'ru') word = plainRussian(word);
    if (!word || word.length > 60 || word.split(' ').length > 4 || !(lang === 'ru' ? isRussian(word) : isGerman(word))) continue;
    const gender = m[3].match(/\|([mfn])(?=[|}-]|$)/)?.[1] ?? '';
    if (lang === 'de') pushGerman(out, word, gender);
    else if (!out.some((x) => x.word === word)) out.push({ word });
  }
  return out;
}

/** Stressed spelling and recording of a Russian word: { accented: 'увлека́ться', audio: 'Ru-увлекаться.ogg' } */
export function parseRussianSound(text) {
  const m = text.match(/\{\{transcriptions?-ru\|([^|}\n]*)((?:\|[^|}\n]*)*)\}\}/);
  if (!m) return null;
  const accented = /[\u0301]/.test(m[1]) && (m[1].match(/[аеёиоуыэюя]/gi) ?? []).length > 1 ? m[1].trim() : '';
  const audio = text.match(/\|\s*([^|{}\n]+\.(?:ogg|oga|opus|wav|mp3|flac))\s*[|}]/i)?.[1]?.trim() ?? '';
  return accented || audio ? { accented, audio } : null;
}
