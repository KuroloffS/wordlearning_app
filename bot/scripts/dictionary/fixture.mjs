// Picks the entries that the bot's tests need from the data files, so that the tests run on real data:
//   node fixture.mjs ../../../supabase/dictionary ../../test/dictionary.tsv
// It takes every entry that one of these words could mean, not only the obvious one.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { dictionaryKeys } from '../../src/words.js';

const WORDS = `
Haus, Katze, Hund, Sonne, Maus, Apfel, Buch, Kind, Mann, Frau, Wasser, Zeit, Tag, Tisch, Lehrer, Schlüssel
eins, zwei, drei, schnell, schön, müde, gut, besser, am besten, grün, sehr, nicht, keine, ich, haben, heute, mein, spielen
lernen, sprechen, essen, trinken, gehen, sein, freuen, sich freuen, halten, sich halten, waschen, warten, warten auf, aufstehen, laufen
Schmetterling, Bildband, Vorgeschmack, Ratschlag, Fahrrad, fahren, Fahrrad fahren, Vogel, Straße, Mädchen, Schloss, dass
Bank, Band, Blog, wissen, weiß, arm, Arm, Angestellte, Krankenhaus, Fernseher, Geschäft, hallo, Hut, Zwiebel, Bogen, machen
Einführung, Seminar, Austausch, Programm, Bus
guten Morgen, wie geht's, mit freundlichen Grüßen, z. B., die Nase voll haben, der Reihe nach, das heißt
klein aber fein, мал да удал, поживём — увидим, so, wie, so wie, Wahrheit sagen, trockener Humor
U-Bahn, E-Mail, Hauskatze, Krankenhaus, auf jeden Fall, кто-то, какой-то, никто, немой, по-немецки, по-английски
дом, кошка, собака, солнце, яблоко, мышь, книга, вода, один, два, три, улица, ключ, быстрый, красивый, предвкушение
учить, говорить, идти, радоваться, держаться, вставать, делать, сделать, мыться, лук, замок, всё, все, мир, привет, молоко
доброе утро, как дела, у меня нет времени
`;

const [dir, target] = process.argv.slice(2);
if (!dir || !target) {
  console.error('Usage: node fixture.mjs DATA_DIR TARGET_FILE');
  process.exit(1);
}
const keys = new Set(WORDS.split(/[,\n]/).map((w) => w.trim()).filter(Boolean).flatMap((w) => dictionaryKeys(w)));
const lines = readdirSync(dir)
  .filter((f) => f.endsWith('.tsv'))
  .sort()
  .flatMap((f) => readFileSync(join(dir, f), 'utf8').split('\n'))
  .filter((line) => line && line.slice(line.lastIndexOf('\t') + 1).split('|').some((form) => keys.has(form)));
writeFileSync(target, lines.join('\n') + '\n');
console.log(`${lines.length} entries written to ${target}`);
