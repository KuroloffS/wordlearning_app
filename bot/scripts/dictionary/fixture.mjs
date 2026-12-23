// Picks the entries that the bot's tests need from the built dictionary, so that the tests run on real data:
//   node fixture.mjs ../../../supabase/dictionary ../../test/dictionary.tsv
// It takes every entry that one of these words could mean, not only the obvious one.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { dictionaryKeys } from '../../src/words.js';

const WORDS = `
Haus, Katze, Hund, Sonne, Maus, Apfel, Buch, Kind, Mann, Frau, Wasser, Zeit, Tag, Tisch, Stuhl, Lehrer
eins, zwei, drei, schnell, schön, müde, grün, Grüne, gut, groß, alt, neu, sehr, nicht, ich, das, mir
lernen, sprechen, essen, trinken, gehen, sein, müssen, freuen, sich freuen, halten, waschen, warten, aufstehen, laufen
Schmetterling, Bildband, Vorgeschmack, Ratschlag, Fahrrad, fahren, Fahrrad fahren, Vogel, Hausarbeit, Bahnhof, Straße, Spaß
Bank, Band, Bild, See, Laster, Blog, wissen, weiß, arm, Arm, Angestellte, Mädchen, Schloss, Obergeschoss, dass
Einführung, Seminar, Austausch, Programm, Schule, Freund, Sommer, Reise
guten Morgen, wie geht's, Pause machen, mit freundlichen Grüßen, z. B., die Nase voll haben, der Reihe nach, im Laufe, das heißt
дом, кошка, собака, солнце, яблоко, мышь, книга, вода, день, время, друг, птица, велосипед, бабочка, банк, скамейка
учить, говорить, идти, радоваться, держать, держаться, вставать, ждать, быстрый, красивый, хороший, усталый
лук, замок, всё, все, мир, привет, молоко, сделать, спасибо, фотоальбом, предвкушение, совет, том, лента, группа
доброе утро, как дела, с уважением, делать перерыв
`;

const [dir, target] = process.argv.slice(2);
const keys = new Set(WORDS.split(/[,\n]/).map((w) => w.trim()).filter(Boolean).flatMap((w) => dictionaryKeys(w)));
const lines = readdirSync(dir)
  .filter((f) => f.endsWith('.tsv'))
  .sort()
  .flatMap((f) => readFileSync(join(dir, f), 'utf8').split('\n'))
  .filter((line) => line && line.slice(line.lastIndexOf('\t') + 1).split('|').some((form) => keys.has(form)));
writeFileSync(target, lines.join('\n') + '\n');
console.log(`${lines.length} entries written to ${target}`);
