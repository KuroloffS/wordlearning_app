// Inflected forms by rule, for words whose forms no dictionary lists. The rules produce forms that do not exist,
// too ("могя"), so callers keep only those that occur in the word frequency list.

const endings = (stem, list) => list.split(' ').map((e) => stem + e);

// ---- German ----

const DECLINED = 'e en er es em';
const declined = (stem) => endings(/e$/.test(stem) ? stem.slice(0, -1) : stem, DECLINED);

/**
 * Forms that follow from the table on a word's page.
 * @param {string} lemma @param {string} pos 'Verb', 'Adjektiv' … @param {Iterable<string>} own forms in the table
 */
export function germanForms(lemma, pos, own) {
  const out = [];
  if (pos === 'Verb' || pos === 'Hilfsverb') {
    const verb = lemma.split(' ').pop();
    out.push(`${verb}d`, ...declined(`${verb}d`), verb.replace(/e?n$/, '')); // "ich seh"
    for (const f of own) {
      if (f.includes(' ')) continue;
      if (/(?:t|en|an)$/.test(f)) out.push(...declined(f)); // participle: gekauft → gekaufte, erschienen → erschienene
      if (/te$/.test(f)) out.push(`${f}st`, `${f}n`, `${f}t`); // past tense: kaufte → kauften
    }
  } else if (pos === 'Adjektiv') {
    out.push(...declined(lemma));
    for (const f of own) {
      if (/er$/.test(f)) out.push(...endings(f, DECLINED)); // comparative
      if (/en$/.test(f)) out.push(...declined(f.slice(0, -2))); // superlative "am schönsten"
    }
  }
  return out;
}

// ---- Russian (keys are written with е for ё) ----

const HARD = 'ый ой ая ое ые ого ому ым ом ую ою ых ыми';
const SOFT = 'ий яя ее ие его ему им ем ей юю ею их ими';
const HUSHING = 'ий ой ая ое ее ие ого его ому ему им ом ем ей ую ою ею их ими'; // after г к х ж ш ч щ

/** All cases of an adjective or of a noun that declines like one ("рабочий", "сборная"). */
export function russianAdjective(lemma) {
  const m = lemma.match(/^(.+?)(ый|ий|ой|ая|яя|ое|ее|ые|ие)$/);
  if (!m) return [];
  const [, stem, end] = m;
  if (/[гкхжшчщ]$/.test(stem)) return endings(stem, HUSHING);
  return endings(stem, /^(?:ий|яя|ее|ие)$/.test(end) ? SOFT : HARD);
}

/** "сложный" → сложнее, посложнее, сложнейший … */
export function russianComparison(lemma) {
  const stem = lemma.match(/^(.+?)(?:ый|ий|ой)$/)?.[1];
  if (!stem) return [];
  const change = { г: 'ж', к: 'ч', х: 'ш' }[stem.at(-1)];
  const most = change ? `${stem.slice(0, -1)}${change}айший` : `${stem}ейший`;
  return [`${stem}ее`, `${stem}ей`, `по${stem}ее`, `по${stem}ей`, ...russianAdjective(most)];
}

/** Cases of a noun or name, all that its ending allows. */
export function russianNoun(lemma) {
  const stem = lemma.slice(0, -1);
  if (/[бвгджзклмнпрстфхцчшщ]$/.test(lemma)) return endings(lemma, 'а у ом ем е ы и ов ев ей ам ами ах');
  if (/й$/.test(lemma)) return endings(stem, 'я ю ем е и ев ям ями ях');
  if (/ь$/.test(lemma)) return endings(stem, 'и ю ем я е ей ью ям ями ях');
  if (/а$/.test(lemma)) return [stem, ...endings(stem, 'ы и е у ой ою ей ам ами ах')];
  if (/я$/.test(lemma)) return endings(stem, 'и е ю ей ь й ям ями ях');
  if (/о$/.test(lemma)) return [stem, ...endings(stem, 'а у ом е ам ами ах')];
  if (/е$/.test(lemma)) return endings(stem, 'я ю ем и й ям ями ях а у ам ами ах');
  return [];
}

const reflexive = (form) => form + (/[аеиоуыэюя]$/.test(form) ? 'сь' : 'ся');

/**
 * Gerunds and participles of a verb with all their cases.
 * @param {{ infinitive: string, past: string, sg1: string, sg3: string, pl1: string, pl3: string }} v
 */
export function russianVerb(v) {
  const isReflexive = /с[ья]$/.test(v.infinitive);
  const plain = (f) => (f ?? '').replace(/ё/g, 'е').replace(isReflexive ? /с[ья]$/ : /$^/, '');
  const [inf, past, sg1, sg3, pl1, pl3] = [v.infinitive, v.past, v.sg1, v.sg3, v.pl1, v.pl3].map(plain);
  const gerunds = [];
  const active = [];
  const passive = [];
  const root = inf.replace(/ть$/, '');
  const present = pl3.match(/^(.+)[уюая]т$/)?.[1];
  if (/авать$/.test(inf) && !/вают$/.test(pl3)) {
    gerunds.push(`${root}я`); // давать, дают → давая
    passive.push(`${root}емый`);
  } else if (present) gerunds.push(present + (/[жшчщ]$/.test(present) ? 'а' : 'я'));
  if (/ть$/.test(inf)) gerunds.push(`${root}в`, `${root}вши`);
  if (/л$/.test(past)) {
    gerunds.push(`${past.slice(0, -1)}в`, `${past.slice(0, -1)}вши`);
    active.push(`${past.slice(0, -1)}вший`);
    if (/(?:ти|сть)$/.test(inf) && present) active.push(`${present}ший`); // вел, ведут → ведший
    if (/шел$/.test(past)) active.push(past.replace(/шел$/, 'шедший'));
  } else if (past) {
    gerunds.push(`${past}ши`);
    active.push(`${past}ший`);
  }
  if (/т$/.test(pl3)) active.push(`${pl3.slice(0, -1)}щий`);
  if (/[еи]м$/.test(pl1)) passive.push(`${pl1}ый`);
  if (/[ая]ть$/.test(inf)) passive.push(`${root}нный`);
  if (/еть$/.test(inf)) passive.push(`${root.slice(0, -1)}енный`);
  if (/ить$/.test(inf) && /[ую]$/.test(sg1)) passive.push(`${sg1.slice(0, -1)}енный`);
  if (/дить$/.test(inf)) passive.push(`${root.slice(0, -2)}жденный`);
  if (/(?:ти|сть|зть|чь)$/.test(inf) && /ет$/.test(sg3)) passive.push(`${sg3.slice(0, -2)}енный`);
  if (/(?:ну|о)ть$/.test(inf)) passive.push(`${root}тый`);
  if (/ереть$/.test(inf)) passive.push(`${past}тый`);
  if (/[аяиыеу]ть$/.test(inf) && /л$/.test(past)) passive.push(`${past.slice(0, -1)}тый`);
  if (isReflexive) return [...gerunds.map((f) => (/в$/.test(f) ? '' : reflexive(f))), ...active.flatMap(russianAdjective).map((f) => `${f}ся`)].filter(Boolean);
  const short = passive.flatMap((p) => {
    const stem = p.replace(/нный$/, 'н').replace(/([тм])ый$/, '$1');
    return [stem, ...endings(stem, 'а о ы')];
  });
  return [...gerunds, ...[...active, ...passive].flatMap(russianAdjective), ...short];
}

/** Passive "-ся" forms of a verb: "используется, использовались". @param {string[]} forms of the verb without -ся */
export const russianPassive = (infinitive, forms) =>
  [infinitive, ...forms].map((f) => f.replace(/ё/g, 'е')).filter((f) => /(?:ть|ти|чь|[еиуюая]т|л[аои]?)$/.test(f)).map(reflexive);
