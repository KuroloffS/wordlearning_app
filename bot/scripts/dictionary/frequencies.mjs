// Word frequencies written by frequencies.py.
import { readFileSync } from 'node:fs';

/** Returns (text) => Zipf value, 0 for unknown words. A phrase is rarer than its rarest word. */
export function readFrequencies(file) {
  const list = new Map(Object.entries(JSON.parse(readFileSync(file, 'utf8'))));
  return (text) => {
    // The list is written without capital letters and with ss for ß.
    const tokens = text.toLowerCase().replace(/ß/g, 'ss').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    if (tokens.length === 1) return list.get(tokens[0]) ?? 0;
    let sum = 0;
    for (const t of tokens) {
      const z = list.get(t);
      if (!z) return 0;
      sum += 10 ** -z;
    }
    return tokens.length ? Math.max(0, Number((-Math.log10(sum)).toFixed(2))) : 0;
  };
}
