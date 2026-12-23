// GENERATED from bot/src/translate.js by bot/scripts/build-edge.mjs — edit the source file, then run `npm run build:edge` in bot/.
// Language helpers for the German ↔ Russian pair, and machine translation with MyMemory
// (https://mymemory.translated.net — free, no key; ~5000 characters/day per address, ~50000 with MYMEMORY_EMAIL).
// Machine translation only fills in for what the dictionary (library.js) doesn't have: phrases and rare compounds.
import { levenshtein } from './srs.js';

const ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&apos;': "'" };
const decodeEntities = (s) =>
  s.replace(/&(?:amp|lt|gt|quot|apos|#39);/g, (m) => ENTITIES[m]).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)));

export const isCyrillic = (s) => /[Ѐ-ӿ]/.test(String(s));
/** 'ru' for Cyrillic text, 'de' otherwise (the bot only works with German and Russian). */
export const langOf = (s) => (isCyrillic(s) ? 'ru' : 'de');

const ARTICLE = /^(der|die|das)\s+(.+)$/i;
/** "das Haus" → { article: 'das', rest: 'Haus' } */
export function splitArticle(s) {
  const text = String(s ?? '').trim();
  const m = text.match(ARTICLE);
  return m ? { article: m[1].toLowerCase(), rest: m[2].trim() } : { article: '', rest: text };
}
export const stripArticle = (s) => splitArticle(s).rest;

function fitsTarget(text, to) {
  if (!text || /MYMEMORY WARNING|QUERY LENGTH LIMIT|INVALID LANGUAGE PAIR/i.test(text) || text.length > 200) return false;
  if (/\p{L}{4,}/u.test(text) && text === text.toUpperCase()) return false; // "WOHNSITZ"-style shouting entries
  return to === 'ru' ? isCyrillic(text) : !isCyrillic(text) && /\p{L}/u.test(text);
}

/** A sentence ("Ich habe heute keine Zeit") rather than a word or expression ("Guten Appetit"). */
export const isSentence = (text) => /^\p{Lu}/u.test(text) && (/[.!?…]$/.test(text) || text.split(/\s+/).length > 3);

/**
 * Chooses from MyMemory's answer. For common phrases it lists what several people wrote, some of it free or for
 * another context, so the version that the others resemble most wins.
 */
function choose(data, q, to) {
  const matches = Array.isArray(data.matches) ? data.matches : [];
  const answers = matches.filter((m) => Number(m?.match) >= 0.85).map((m) => m.translation); // 0.85: machine translation; less: another sentence
  const list = (answers.length ? answers : [data.responseData?.translatedText])
    .map((a) => decodeEntities(String(a ?? '')).replace(/\s+/g, ' ').trim())
    .filter((a) => fitsTarget(a, to) && a.toLowerCase() !== q.toLowerCase());
  const plain = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const distance = (a) => list.reduce((sum, b) => sum + levenshtein(plain(a), plain(b)) / Math.max(a.length, b.length), 0);
  const [best] = list.map((text) => ({ text, d: distance(text) })).sort((a, b) => a.d - b.d);
  if (!best) return null;
  let out = best.text;
  if (!/[.!?…]$/.test(q)) out = out.replace(/(?<=\p{L}|\))[.!]+$/u, '');
  // Only sentences and names ("Карл Маркс") keep the capital letter; German nouns are left to the dictionary.
  if (to === 'ru' && !isSentence(q) && !/^\p{Lu}\S*\s+\p{Lu}/u.test(out)) out = out.replace(/^\p{Lu}(?!\p{Lu})/u, (c) => c.toLowerCase());
  return out;
}

/**
 * Returns translate(text, to, from) → translated string or null ('de' ↔ 'ru').
 * Throws if the service can't be reached.
 * `relay(text, from, to, email)` asks through the database, whose address has a daily quota of its own. A direct
 * request is the second choice: the addresses of Edge Functions are shared, and their quota is usually used up.
 * @param {{ fetch?: typeof globalThis.fetch, relay?: ((text: string, from: string, to: string, email?: string) => Promise<any>) | null,
 *   email?: string, timeoutMs?: number }} [options]
 */
export function createTranslator({ fetch: f = globalThis.fetch, relay = null, email, timeoutMs = 5000 } = {}) {
  async function direct(q, from, to) {
    let url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(q)}&langpair=${encodeURIComponent(`${from}|${to}`)}`;
    if (email) url += `&de=${encodeURIComponent(email)}`;
    const res = await f(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) throw new Error(`MyMemory HTTP ${res.status}`);
    return res.json();
  }
  return async function translate(text, to, from = to === 'ru' ? 'de' : 'ru') {
    const q = String(text).trim();
    if (!q || !['de', 'ru'].includes(to) || !['de', 'ru'].includes(from)) return null;
    let problem = null;
    for (const ask of relay ? [relay, direct] : [direct]) {
      try {
        const data = await ask(q, from, to, email);
        if (!data.quotaFinished && Number(data.responseStatus) === 200) return choose(data, q, to);
        problem = new Error(`MyMemory status ${data.responseStatus}`);
      } catch (e) {
        problem = e;
      }
    }
    throw problem;
  };
}

/** Runs fn over items with at most `limit` in flight. */
export async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}
