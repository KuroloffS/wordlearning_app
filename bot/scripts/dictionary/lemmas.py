"""Finds the dictionary forms of all Russian words in the frequency list with the OpenCorpora dictionary.

    pip install pymorphy3==2.0.6 pymorphy3-dicts-ru==2.4.417150.4580142
    python lemmas.py WORK_DIR     words.ru.json -> forms.ru.json  {"езда": ["езды", "ездой", ...], ...}
"""
import json
import sys

import pymorphy3

work = sys.argv[1]
morph = pymorphy3.MorphAnalyzer(lang="ru")
forms = {}
with open(f"{work}/words.ru.json", encoding="utf-8") as file:
    words = json.load(file)
for word in words:
    if not morph.word_is_known(word):
        continue
    for lemma in {parse.normal_form for parse in morph.parse(word)}:
        if lemma != word:
            forms.setdefault(lemma, []).append(word)
with open(f"{work}/forms.ru.json", "w", encoding="utf-8") as out:
    json.dump(forms, out, ensure_ascii=False)
print(f"{len(words)} words, forms of {len(forms)} dictionary words")
