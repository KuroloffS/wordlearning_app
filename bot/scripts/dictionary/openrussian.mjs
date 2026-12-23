// Reads the OpenRussian word lists (https://github.com/Badestrand/russian-dictionary, CC BY-SA 4.0).
import { readFileSync } from 'node:fs';
import { russianComparison, russianPassive, russianVerb } from './inflect.mjs';
import { plainRussian, pushGerman } from './wiktionary.mjs';

const FILES = ['nouns', 'verbs', 'adjectives', 'others'];

/**
 * @param {string} dir folder with nouns.csv, verbs.csv, adjectives.csv, others.csv
 * @returns {{ list: Array<{ t: string, kind: string, s: Array<{ n: number, words: object[] }> }>,
 *   forms: Array<{ word: string, given: string[], derived: string[], passive: string[] }> }}
 *   kind: first letter of the file; given: forms in the list; derived: participles, comparatives …, made by rule (they
 *   may not exist); passive: forms with -ся of a verb without it
 */
export function readOpenRussian(dir) {
  const list = [];
  const forms = [];
  for (const file of FILES) {
    const lines = readFileSync(`${dir}/${file}.csv`, 'utf8').split(/\r?\n/);
    const head = lines[0].split('\t');
    const from = head.findIndex((h) => /^(?:sg_nom|imperative_sg|comparative)$/.test(h));
    const kind = file[0];
    for (const line of lines.slice(1)) {
      const c = line.split('\t');
      const bare = plainRussian(c[0] ?? '').trim();
      if (!bare) continue;
      const clean = (v) => plainRussian((v ?? '').replace(/'/g, '')).trim();
      const accented = clean(c[1]);
      const word = /ё/.test(accented) && accented.replace(/ё/g, 'е') === bare.replace(/ё/g, 'е') ? accented : bare;
      const senses = [];
      for (const sense of (c[3] ?? '').replace(/\([^()]*(?:\)|$)/g, ' ').split(';')) {
        const words = [];
        for (const w of sense.split(',')) {
          const g = w.replace(/\s+/g, ' ').replace(/[.!?:]+$/, '').trim();
          if (/^Eigennamen?$/.test(g)) continue; // says what "Коваленко" is, not how it is called in German
          if (/^[A-Za-zÄÖÜäöüß][A-Za-zÄÖÜäöüßéèàç' -]*$/.test(g) && g.split(' ').length <= 4) pushGerman(words, g);
        }
        if (words.length) senses.push({ n: senses.length + 1, words });
      }
      if (senses.length) list.push({ t: word, s: senses, kind });
      if (from < 0) continue;
      const variants = (v) => (v ?? '').split(/,|\/\//).map(clean).filter((x) => /^[а-яё -]+$/i.test(x));
      const given = new Set(c.slice(from).flatMap(variants).filter((x) => x !== word && x !== bare));
      const field = (name) => variants(c[head.indexOf(name)])[0] ?? '';
      let derived = kind === 'a' ? russianComparison(word) : [];
      let passive = [];
      if (kind === 'v' && given.size) {
        const verb = { infinitive: word, past: field('past_m'), sg1: field('presfut_sg1'), sg3: field('presfut_sg3'), pl1: field('presfut_pl1'), pl3: field('presfut_pl3') };
        derived = russianVerb(verb);
        if (!/с[ья]$/.test(word)) passive = [...russianPassive(word, [...given]), ...russianVerb(Object.fromEntries(Object.entries(verb).map(([k, f]) => [k, f && `${f}ся`])))];
      }
      forms.push({ word, given: [...given], derived: [...new Set(derived)], passive: [...new Set(passive)] });
    }
  }
  return { list, forms };
}
