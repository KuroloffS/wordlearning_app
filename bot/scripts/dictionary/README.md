# Dictionary builder

Builds the bot's own German–Russian dictionary (table `public.dictionary`) from free sources. The bot itself never runs
this; it only reads the table. Run it again to refresh the words, for example once a year.

## Sources

| Source | What it gives | Licence |
|---|---|---|
| [German Wiktionary](https://de.wiktionary.org) | headwords, articles, forms, transcriptions, recordings, Russian translations | CC BY-SA 4.0 |
| [Russian Wiktionary](https://ru.wiktionary.org) | Russian meanings of German words, German translations of Russian words, genders | CC BY-SA 4.0 |
| [English Wiktionary](https://en.wiktionary.org) | tables that translate the same English meaning into German and Russian | CC BY-SA 4.0 |
| [OpenRussian](https://github.com/Badestrand/russian-dictionary) | Russian words with German translations and all inflected forms | CC BY-SA 4.0 |
| [wordfreq](https://github.com/rspeer/wordfreq) | how common a word is | CC BY-SA 4.0 (data) |

## How a translation is chosen

- Every source votes for the translations it gives (`merge.mjs`). A translation ranks higher the more sources agree, the
  earlier the meaning is listed, the more common the word is, and if it also works in the other direction.
- Words that a source lists under one meaning are synonyms (`,`); different meanings are separated by `;`. The first one
  or two meanings (`main`) go on the card, the others are offered as "other meanings".
- `reviewed.de.txt` and `reviewed.ru.txt` hold about 3,000 entries checked by hand. They win over all sources. To correct
  a word, add a line there:

  ```
  der Laster = грузовик, фура      meanings: "," between synonyms, ";" between meanings
  das Bild = картина; снимок | кадр   everything after "|" is only an "other meaning"
  der Teil = часть, доля !         "!" shown before its look-alikes, "?" after them
  мая = -                          removes an entry
  v:essen = есть, кушать           "v:" the verb, "o:" neither verb nor noun
  ```

- Nouns that no source gives an article for get it from the last part of the compound or from their ending. On 87,700
  nouns whose article is known, that rule is right for 98.3%.

## Running it

It needs Node 22, Python 3 with `wordfreq`, about 6 GB of memory and 4 GB of disk space.

1. Download `dewiktionary`, `ruwiktionary` and `enwiktionary` (`…-latest-pages-articles.xml.bz2`) from
   https://dumps.wikimedia.org and clone the OpenRussian repository.
2. Extract what the dictionary needs, 1–3 minutes per file (faster with `lbzip2` installed):

   ```bash
   node extract.mjs de dewiktionary-latest-pages-articles.xml.bz2 WORK
   node extract.mjs ru ruwiktionary-latest-pages-articles.xml.bz2 WORK
   node extract.mjs en enwiktionary-latest-pages-articles.xml.bz2 WORK
   python3 frequencies.py WORK
   ```

3. Build the rows, half a minute per language:

   ```bash
   node --max-old-space-size=6000 build.mjs de WORK OPENRUSSIAN ../../../supabase/dictionary
   node --max-old-space-size=6000 build.mjs ru WORK OPENRUSSIAN ../../../supabase/dictionary
   ```

   It prints how many of the most common words (inflected forms included) are found with a translation.
4. Commit and push the files, then load them into the database as described in `supabase/dictionary/load.sql`.

An entry keeps its number (`id`) between builds, so buttons in old chat messages still work.
