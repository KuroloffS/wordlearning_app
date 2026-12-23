// Counts in German treebanks (texts annotated with dictionary forms) how often a spelling belongs to which word:
// "angaben" is a form of die Angabe and hardly ever of angeben. Only the counts are kept, not the texts.
//
//   node readings.mjs WORK_DIR FILE.conllu ...     → WORK_DIR/readings.de.json  { "angaben": { "n:angabe": 812 }, … }
import { createReadStream, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';

const CLASS = { NOUN: 'n', PROPN: 'n', VERB: 'v', AUX: 'v', PUNCT: '', X: '', SYM: '', NUM: '' };

const [work, ...files] = process.argv.slice(2);
if (!work || !files.length) {
  console.error('Usage: node readings.mjs WORK_DIR FILE.conllu ...');
  process.exit(1);
}
const counts = new Map(); // spelling → Map(word → how often)
let words = 0;
for (const file of files) {
  for await (const line of createInterface({ input: createReadStream(file, 'utf8'), crlfDelay: Infinity })) {
    const [id, form, lemma, pos] = line.split('\t');
    if (!/^\d+$/.test(id) || !/^\p{L}[\p{L}-]*$/u.test(form ?? '')) continue;
    const cls = CLASS[pos] ?? 'o';
    if (!cls) continue;
    words++;
    const spelling = form.toLowerCase();
    if (!counts.has(spelling)) counts.set(spelling, new Map());
    const word = `${cls}:${lemma.toLowerCase()}`;
    counts.get(spelling).set(word, (counts.get(spelling).get(word) ?? 0) + 1);
  }
}
const out = {};
for (const [spelling, list] of counts) if ([...list.values()].reduce((a, b) => a + b) >= 5) out[spelling] = Object.fromEntries(list);
writeFileSync(`${work}/readings.de.json`, JSON.stringify(out));
console.log(`${words} words, ${Object.keys(out).length} spellings that occur at least five times`);
