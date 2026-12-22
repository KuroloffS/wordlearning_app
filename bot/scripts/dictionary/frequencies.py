"""Writes the word frequencies of wordfreq (Zipf scale: 3 = once per million words) for German and Russian.

    pip install wordfreq==3.1.1
    python frequencies.py OUT_DIR     -> OUT_DIR/words.de.json, OUT_DIR/words.ru.json  {"haus": 5.32, ...}
"""
import json
import math
import sys

from wordfreq import get_frequency_dict

for lang in ("de", "ru"):
    words = {w: round(math.log10(f) + 9, 2) for w, f in get_frequency_dict(lang, wordlist="large").items() if f > 0}
    with open(f"{sys.argv[1]}/words.{lang}.json", "w", encoding="utf-8") as out:
        json.dump(words, out, ensure_ascii=False)
