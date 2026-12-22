// Step 1 of the dictionary build: reads a Wiktionary dump and keeps what the dictionary needs, one JSON object per line.
//
//   node extract.mjs de dewiktionary-latest-pages-articles.xml.bz2 WORK_DIR   → german, russian-at-german, capitals
//   node extract.mjs ru ruwiktionary-latest-pages-articles.xml.bz2 WORK_DIR   → russian, german-at-russian
//   node extract.mjs en enwiktionary-latest-pages-articles.xml.bz2 WORK_DIR   → english (only its translation tables)
//
// The three can run at the same time. Unpacking takes most of the time: install lbzip2 to use all processor cores.
import { createWriteStream, writeFileSync } from 'node:fs';
import { once } from 'node:events';
import { matchingLines, pages, unescapeXml } from './pages.mjs';
import * as W from './wiktionary.mjs';

const [, , edition, dump, dir] = process.argv;

/** Writes JSON lines in larger pieces. */
function writer(name) {
  const file = createWriteStream(`${dir}/${name}.jsonl`);
  let pending = [];
  let count = 0;
  const flush = async () => {
    if (pending.length && !file.write(pending.join('\n') + '\n')) await once(file, 'drain');
    pending = [];
  };
  return {
    async add(o) {
      count++;
      if (pending.push(JSON.stringify(o)) >= 2000) await flush();
    },
    async close() {
      await flush();
      file.end();
      await once(file, 'finish');
      console.log(`${name}: ${count}`);
    },
  };
}

/** The sections of a page by language, { de, ru }. */
function languageSections(text, split, languageOf) {
  const out = {};
  for (const part of text.split(split)) {
    const lang = languageOf(part);
    if (lang) out[lang] = (out[lang] ?? '') + part;
  }
  return out;
}

/**
 * Counts how often a word is written with a capital or a small letter inside the example sentences of a page:
 * lower-case word → [capital, small]. This tells "das Leben" from "leben".
 */
function countCapitals(text, counts) {
  for (const line of text.split('\n')) {
    if (!/^:+\s*\[/.test(line) || line.length < 25) continue;
    const sentence = line
      .replace(/<ref[^>]*>.*?<\/ref>|<ref[^>]*\/>|<[^>]+>|\{\{[^{}]*\}\}/g, ' ')
      .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1')
      .replace(/^:+\s*\[[^\]]*\]\s*/, '');
    if ((sentence.match(/ /g) ?? []).length < 4) continue; // a list of words
    let start = true; // the first word of a sentence has a capital letter anyway
    for (const m of sentence.matchAll(/(\p{L}+(?:-\p{L}+)*)|([.!?:„“”»«"‚‘…–(])/gu)) {
      if (m[2] || start) {
        start = Boolean(m[2]);
        continue;
      }
      const key = m[1].toLowerCase();
      if (!counts.has(key)) counts.set(key, [0, 0]);
      counts.get(key)[m[1][0] === key[0] ? 1 : 0]++;
    }
  }
}

async function german() {
  const LANGUAGE = { '{{Sprache|Deutsch}}': 'de', '{{Sprache|Russisch}}': 'ru' };
  const languageOf = (part) => LANGUAGE[part.split('\n', 1)[0].match(/\{\{Sprache\|(?:Deutsch|Russisch)\}\}/)?.[0]];
  const words = writer('german');
  const russian = writer('russian-at-german');
  const counts = new Map();
  for await (const { title, text, redirect } of pages(dump)) {
    if (redirect) continue;
    const s = languageSections(text, /^(?=== [^=])/m, languageOf);
    if (s.de) {
      const page = W.parseGermanPage(title, s.de);
      if (page.entries.length || page.bases.length) await words.add({ t: title, ...page });
      if (s.de.includes('Beispiele')) countCapitals(s.de, counts);
    }
    const senses = s.ru ? W.parseRussianAtGerman(s.ru) : [];
    if (senses.length) await russian.add({ t: title, s: senses });
  }
  writeFileSync(`${dir}/capitals.json`, JSON.stringify(Object.fromEntries(counts)));
  await Promise.all([words.close(), russian.close()]);
}

async function russian() {
  const words = writer('russian');
  const atRussian = writer('german-at-russian');
  for await (const { title, text, redirect } of pages(dump)) {
    if (redirect) continue;
    const s = languageSections(text, /^(?== *\{\{-)/m, (part) => part.match(/^= *\{\{-(de|ru)-[|}]/)?.[1]);
    if (s.ru) {
      const senses = /de ?=/.test(s.ru) ? W.parseRussianPage(s.ru) : [];
      const sound = W.parseRussianSound(s.ru);
      if (senses.length || sound) await words.add({ t: title, s: senses, ...(sound ? { a: sound.accented, f: sound.audio } : {}) });
    }
    const senses = s.de ? W.parseGermanAtRussian(s.de) : [];
    if (senses.length) await atRussian.add({ t: title, s: senses });
  }
  await Promise.all([words.close(), atRussian.close()]);
}

/** German and Russian translations that stand in the same table of an English page translate each other. */
async function english() {
  const LINES = '^ *<title>|<ns>|\\{\\{(trans-top|trans-bottom|trans-top-also|checktrans-top|ttbc-top)|^\\*+:? *(German|Russian) *:|^( *<text[^>]*>)?=+ *[A-Z][A-Za-z -]*=+ *$';
  const POS = /^(?:Noun|Verb|Adjective|Adverb|Pronoun|Proper noun|Preposition|Conjunction|Interjection|Numeral|Determiner|Phrase|Particle|Article)$/;
  const out = writer('english');
  let title = '';
  let ns = '';
  let isEnglish = false;
  let pos = '';
  let gloss = '';
  let de = [];
  let ru = [];
  const flush = async () => {
    if (de.length || ru.length) await out.add({ t: title, pos, g: gloss.slice(0, 80), de, ru });
    de = [];
    ru = [];
  };
  for await (const raw of matchingLines(dump, LINES)) {
    const line = raw.replace(/^ *<text[^>]*>/, ''); // the first line of a page follows the tag
    if (line[0] === ' ') {
      const t = line.match(/<title>([^<]*)<\/title>/);
      if (t) {
        await flush();
        [title, isEnglish, pos, gloss] = [unescapeXml(t[1]), false, '', ''];
      } else ns = line.match(/<ns>(\d+)/)?.[1] ?? ns;
      continue;
    }
    if (ns !== '0') continue;
    const heading = line.match(/^(=+) *(.*?) *=+ *$/);
    if (heading) {
      if (heading[1].length === 2) {
        await flush();
        isEnglish = heading[2] === 'English';
      } else if (POS.test(heading[2])) pos = heading[2];
      continue;
    }
    if (!isEnglish && !title.endsWith('/translations')) continue;
    if (/^\{\{(?:trans-top|ttbc|checktrans)/.test(line)) {
      await flush();
      gloss = line.startsWith('{{checktrans') ? '?' : (line.match(/^\{\{trans-top[^|]*\|(?:id=[^|]*\|)?([^}]*)/)?.[1] ?? '');
    } else if (line.startsWith('{{trans-bottom')) await flush();
    else if (gloss !== '?' && line[0] === '*') {
      if (/^\*+:? *German *:/.test(line)) de.push(...W.englishTranslations(line, 'de'));
      else ru.push(...W.englishTranslations(line, 'ru'));
    }
  }
  await flush();
  await out.close();
}

const EDITIONS = { de: german, ru: russian, en: english };
if (!EDITIONS[edition] || !dump || !dir) {
  console.error('Usage: node extract.mjs de|ru|en DUMP.xml.bz2 WORK_DIR');
  process.exit(1);
}
await EDITIONS[edition]();
