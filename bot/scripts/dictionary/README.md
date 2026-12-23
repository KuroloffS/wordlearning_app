# Dictionary builder

Builds the bot's own German–Russian dictionary (table `public.dictionary`) from free sources. The bot itself never runs
this; it only reads the table. Run it again to refresh the words, for example once a year.

## Correcting a word

Add a line to `reviewed.de.txt` (German words) or `reviewed.ru.txt` (Russian words). These lists hold about 10,700 entries
checked by hand and win over all sources; the last line about a word counts.

```
der Laster = грузовик, фура         meanings: "," between synonyms, ";" between meanings
das Bild = картина; снимок | кадр   everything after "|" is only an "other meaning"
der Teil = часть, доля !            "!" shown before its look-alikes (nouns with a capital letter, other words without), "?" after them
мая = -                             removes an entry
v:essen = есть, кушать              "v:" the verb, "o:" neither verb nor noun
klein, aber fein = мал\, да удал    "\," is a comma inside one translation
```

Then build and load the dictionary again (see below). To correct one word at once, change its row in the table, too:

```sql
select id, article, lemma, tr, main from dictionary where lang = 'de' and key = 'laster';
update dictionary set tr = 'грузовик, фура', main = 1 where id = …; -- main: how many meanings go on the card
```

Other lists by hand: `articles.de.txt` (nouns with two articles in the sources, but one in standard German) and
`known-forms.mjs` (forms of pronouns and numerals, contractions, colloquial spellings; `NOT_FORMS`: forms that belong to
another word, like *Akten* to *die Akte* and not to *der Akt*; and `ARTICLES`: nouns whose gender is wrong in the source).

## Sources

| Source | What it gives | Licence |
|---|---|---|
| [German Wiktionary](https://de.wiktionary.org) | headwords, articles, forms, transcriptions, recordings, Russian translations | CC BY-SA 4.0 |
| [Russian Wiktionary](https://ru.wiktionary.org) | Russian meanings of German words, German translations of Russian words, genders | CC BY-SA 4.0 |
| [English Wiktionary](https://en.wiktionary.org) | tables that translate the same English meaning into German and Russian | CC BY-SA 4.0 |
| [OpenRussian](https://github.com/Badestrand/russian-dictionary) | Russian words with German translations and all inflected forms | CC BY-SA 4.0 |
| [wordfreq](https://github.com/rspeer/wordfreq) | how common a word is | CC BY-SA 4.0 (data) |
| [OpenCorpora](http://opencorpora.org), through [pymorphy3](https://github.com/no-plagiarism/pymorphy3) | dictionary forms of Russian words and how often a form belongs to which word | CC BY-SA 3.0 (data) |
| Treebanks [UD German-HDT](https://github.com/UniversalDependencies/UD_German-HDT) and [UD German-GSD](https://github.com/UniversalDependencies/UD_German-GSD) | how often a German form belongs to which word | CC BY-SA 4.0 (annotations) |

The text of the HDT treebank may be passed on for academic use only. It is not part of this repository: only counts are
taken from it.

## How an answer is chosen

**The translation** (`merge.mjs`)
- Every source votes for the translations it gives. A translation ranks higher the more sources agree, the earlier the
  meaning is listed, the more common the word is, and if it also works in the other direction.
- Words that a source lists under one meaning are synonyms (`,`); different meanings are separated by `;`. The first one
  or two meanings (`main`) go on the card, the others are offered as "other meanings".
- Swear words never translate an ordinary word. Common nouns are written small in Russian (*версия*), names are not.
- Homographs are entries of their own: *der/das Band*, *der Gläubiger* (creditor) and *der Gläubige* (believer).

**The article**
- Nouns that no source gives an article for get it from the last part of the compound or from their ending. On 87,700
  nouns whose article is known, that rule is right for 98.3%.
- For nouns without a page in the German Wiktionary, the last part also wins over a source that says something else
  (*der Streitwert*), if there is only one way to divide the word.
- Nouns made from adjectives are shown the way they follow the article: *der Bekannte*, not *Bekannter*.
- Russian entries use the article of the German entry: *километр* is *der Kilometer*, although some source says *das*.

**The word a form belongs to** (`rows.mjs`, `review.mjs`)
- A typed form can belong to several words: *Angaben* to *die Angabe* and *angeben*, *смогу* to *смочь* and *смог*. In
  real texts one of them is often so rare that the form is taken away from it (`dropRareReadings`).
- Genitive and dative forms that would hide another word are left out (`dropHidingForms`): *Dachs* is the badger, not the
  roof's.
- What is left is ranked by `weight`: how common the word is and how well its translation is supported.
- *Türkisch* is the language and *türkisch* the adjective, even if one of them is much more common (`balanceLanguages`).
- Abbreviations are one entry in every spelling (*z. B.*, *zB*).
- Words and phrases with spaces, hyphens or apostrophes are also found without them (`proposeJoinedForms`): *ubahn*,
  *aufjedenfall*, *незнаю*. The bot searches for the same spelling when somebody types *U Bahn* or *кто то*.

**Phrases** (`rows.mjs`)
- They are stored and looked up without punctuation, so *klein aber fein* and *поживем увидим* are found, too.
- They are also found without *sich*, *jemandem*, *что-либо* or the article: *Daumen drücken*, *trockener Humor*.
- A phrase that only occurs as the translation of another phrase becomes an entry of its own (`addPhrasePairs`): *die
  Wahrheit sagen* comes from the line *говорить правду*. All of these pairs were read once. Entries that the hand-checked
  lists remove don't come back this way.
- Phrases that only differ in capital letters are one entry (`mergePhrases`): *das schwarze/Schwarze Loch*.

## Running it

It needs Node 22, Python 3, about 6 GB of memory and 5 GB of disk space.

1. Download
   - `dewiktionary`, `ruwiktionary` and `enwiktionary` (`…-latest-pages-articles.xml.bz2`) from
     https://dumps.wikimedia.org;
   - the `.conllu` files of the two treebanks;
   - a clone of the OpenRussian repository.
2. Extract what the dictionary needs into a folder `WORK`, 1–3 minutes per file (faster with `lbzip2` installed):

   ```bash
   node extract.mjs de dewiktionary-latest-pages-articles.xml.bz2 WORK
   node extract.mjs ru ruwiktionary-latest-pages-articles.xml.bz2 WORK
   node extract.mjs en enwiktionary-latest-pages-articles.xml.bz2 WORK
   ```

   ```bash
   pip install wordfreq==3.1.1 pymorphy3==2.0.6 pymorphy3-dicts-ru==2.4.417150.4580142
   python3 frequencies.py WORK
   python3 lemmas.py WORK
   node readings.mjs WORK UD_German-HDT/*.conllu UD_German-GSD/*.conllu
   ```

3. Build the rows, half a minute per language:

   ```bash
   node --max-old-space-size=6000 build.mjs de WORK OPENRUSSIAN ../../../supabase/dictionary
   node --max-old-space-size=6000 build.mjs ru WORK OPENRUSSIAN ../../../supabase/dictionary
   ```

   It prints how many of the most common words (inflected forms included) are found with a translation.
4. Refresh the entries that the bot's tests use, and run the tests:

   ```bash
   node --max-old-space-size=6000 fixture.mjs ../../../supabase/dictionary ../../test/dictionary.tsv
   cd ../.. && npm test
   ```

5. Commit and push the files, then load them into the database as described in `supabase/dictionary/load.sql`.

An entry keeps its number (`id`) between builds as long as its word, article and word class stay the same, so buttons in
old chat messages still work.

## How good it is

Measured with the build of December 2026:

| | German | Russian |
|---|---|---|
| entries with a translation | 125,600 | 96,583 |
| of the 1,000 most common words and forms, found with a translation | 992 | 999 |
| of the first 10,000 | 9,592 | 9,907 |
| of the first 20,000 | 18,368 | 19,595 |

What is missing among the common German words are mostly names, English words and fragments (*nbsp*, *of*). In a random
sample of 240 words among the 20,000 most common ones, 5 had no entry; none of the 235 answers was wrong and about 5 were
imprecise, judged while reading them. In an earlier sample of rarer words (places 10,000 to 40,000), 3 of 265 answers were
wrong. Beyond that, expect more errors. Of 220 random phrases (entries with several words), about 3 were wrong and 10
imprecise; these are corrected.
