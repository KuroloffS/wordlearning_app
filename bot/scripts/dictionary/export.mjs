// Writes the dictionary rows as text files that the database loads (supabase/dictionary/load.sql).
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';

/** One line per entry, values separated by tabs, in the column order of public.dictionary. */
export const COLUMNS = ['id', 'lang', 'key', 'lemma', 'article', 'cls', 'ipa', 'audio', 'tr', 'main', 'weight', 'forms'];

/** Characters that nobody sees, such as a soft hyphen. Some pages have them in file names and transcriptions. */
const INVISIBLE = /[\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g;

/** Wikimedia Commons file name → "7e/De-Haus.ogg" (the folder is part of the address, see audioUrl in src/words.js). */
export function commonsPath(file) {
  const clean = String(file ?? '').replace(INVISIBLE, '').trim();
  if (!clean) return '';
  const name = (clean[0].toUpperCase() + clean.slice(1)).replace(/ /g, '_');
  return `${createHash('md5').update(name).digest('hex').slice(0, 2)}/${name}`;
}

/**
 * Gives every row a number that stays the same when the dictionary is built again: buttons in old chat messages refer to
 * it. 31 bits of the entry's MD5; when two entries collide, the more common one keeps the number. Russian entries have
 * negative numbers, because the two languages are built apart from each other.
 */
export function assignIds(rows) {
  const taken = new Set();
  for (const r of rows) {
    let id = createHash('md5').update([r.lang, r.cls, r.article.split('/')[0], r.lemma].join('|')).digest().readUInt32BE(0) >>> 1;
    while (taken.has(id)) id = (id + 1) % 2 ** 31;
    taken.add(id);
    r.id = r.lang === 'ru' ? -1 - id : id;
  }
  return rows;
}

export function exportRows(rows, lang, dir, { maxBytes = 6_000_000 } = {}) {
  const list = assignIds([...rows].sort((a, b) => b.weight - a.weight || (a.key < b.key ? -1 : a.key > b.key ? 1 : a.lemma < b.lemma ? -1 : 1)));
  const files = [];
  let part = [];
  let bytes = 0;
  const finish = () => {
    if (part.length) files.push(part.join('\n') + '\n');
    part = [];
    bytes = 0;
  };
  for (const r of list) {
    const values = { ...r, ipa: r.ipa ? `[${r.ipa.replace(INVISIBLE, '')}]` : '', audio: commonsPath(r.audio), forms: [...new Set([r.key, ...r.forms])].join('|') };
    const line = COLUMNS.map((c) => String(values[c])).join('\t');
    if (/[\n\r\\]/.test(line) || line.split('\t').length !== COLUMNS.length) throw new Error(`Cannot export "${r.lemma}"`);
    const size = Buffer.byteLength(line) + 1;
    if (bytes + size > maxBytes) finish();
    part.push(line);
    bytes += size;
  }
  finish();
  mkdirSync(dir, { recursive: true });
  for (const f of readdirSync(dir)) if (new RegExp(`^${lang}\\.\\d+\\.tsv$`).test(f)) rmSync(`${dir}/${f}`);
  files.forEach((text, i) => writeFileSync(`${dir}/${lang}.${i + 1}.tsv`, text));
  return files.length;
}
