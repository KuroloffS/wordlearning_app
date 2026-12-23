"""Finds the dictionary forms of all Russian words in the frequency list with the OpenCorpora dictionary.

    pip install pymorphy3==2.0.6 pymorphy3-dicts-ru==2.4.417150.4580142
    python lemmas.py WORK_DIR     words.ru.json -> forms.ru.json     {"езда": ["езды", "ездой", ...], ...}
                                                   readings.ru.json  {"смогу": {"смочь": 0.882, "смог": 0.118}, ...}

The readings say how likely each dictionary form is, as counted in the texts of OpenCorpora.
"""
import json
import sys

import pymorphy3

work = sys.argv[1]
morph = pymorphy3.MorphAnalyzer(lang="ru")
counted = morph.prob_estimator.p_t_given_w.prob
forms = {}
readings = {}
with open(f"{work}/words.ru.json", encoding="utf-8") as file:
    words = json.load(file)
for word in words:
    if not morph.word_is_known(word):
        continue
    parses = morph.parse(word)
    shares = {}
    for parse in parses:
        shares[parse.normal_form] = shares.get(parse.normal_form, 0) + parse.score
    for lemma in shares:
        if lemma != word:
            forms.setdefault(lemma, []).append(word)
    if len(shares) > 1 and counted(word, parses[0].tag):
        readings[word.replace("ё", "е")] = {lemma: round(share, 3) for lemma, share in shares.items()}
for name, data in (("forms", forms), ("readings", readings)):
    with open(f"{work}/{name}.ru.json", "w", encoding="utf-8") as out:
        json.dump(data, out, ensure_ascii=False)
print(f"{len(words)} words, forms of {len(forms)} dictionary words, readings of {len(readings)} ambiguous words")
