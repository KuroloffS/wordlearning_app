// GENERATED from bot/src/audio.js by bot/scripts/build-edge.mjs — edit the source file, then run `npm run build:edge` in bot/.
// Pronunciation recordings from Wikimedia Commons (the addresses come from the dictionary, see audioUrl in words.js).

/** Wikimedia asks programs to say who they are. */
export const USER_AGENT = 'vocabulary-bot/1.0';

/** Downloads a recording (sent to Telegram as a voice message). */
export function createAudioFetcher({ fetch: f = globalThis.fetch, timeoutMs = 8000, maxBytes = 2_000_000 } = {}) {
  return async function fetchAudio(url) {
    const res = await f(url, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) throw new Error(`Audio HTTP ${res.status}`);
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (!bytes.length || bytes.length > maxBytes) throw new Error(`Audio size ${bytes.length}`);
    return bytes;
  };
}
