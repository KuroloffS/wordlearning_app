// Streams the articles of a MediaWiki dump (…-pages-articles.xml.bz2) without unpacking it to disk.
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';

const ENTITIES = { '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'", '&#039;': "'", '&amp;': '&' };
export const unescapeXml = (s) => s.replace(/&(?:lt|gt|quot|apos|#039|amp);/g, (m) => ENTITIES[m]);

/** lbzip2 unpacks with several processor cores; bzcat is available everywhere. */
function unpacker(file) {
  const parallel = spawnSync('lbzip2', ['--version'], { stdio: 'ignore' }).status === 0;
  return parallel ? ['lbzip2', ['-dc', file]] : ['bzcat', [file]];
}

/** Yields { title, text, redirect } for every page of the main namespace. */
export async function* pages(file) {
  const [command, args] = unpacker(file);
  const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'inherit'] });
  const closed = once(child, 'close'); // also rejects if the program can't be started
  closed.catch(() => {}); // reported by the await below
  child.stdout.setEncoding('utf8');
  let buf = '';
  for await (const chunk of child.stdout) {
    buf += chunk;
    let from = 0;
    for (;;) {
      const end = buf.indexOf('</page>', from);
      if (end < 0) break;
      const start = buf.indexOf('<page>', from);
      const page = buf.slice(start, end);
      from = end + 7;
      if (!page.includes('<ns>0</ns>')) continue;
      const title = unescapeXml(page.match(/<title>([^<]*)<\/title>/)?.[1] ?? '');
      const redirect = unescapeXml(page.match(/<redirect title="([^"]*)"/)?.[1] ?? '');
      const open = page.indexOf('<text');
      const body = open < 0 ? '' : page.slice(page.indexOf('>', open) + 1, page.lastIndexOf('</text>'));
      if (title) yield { title, text: unescapeXml(body), redirect };
    }
    if (from) buf = buf.slice(from);
  }
  const [code] = await closed;
  if (code) throw new Error(`${command} exited with code ${code}`);
}

/** Yields only the lines of the unpacked dump that match the pattern (grep -E): much faster for a very large dump. */
export async function* matchingLines(file, pattern) {
  const [command, args] = unpacker(file);
  const unpack = spawn(command, args, { stdio: ['ignore', 'pipe', 'inherit'] });
  const grep = spawn('grep', ['-aE', pattern], { stdio: [unpack.stdout, 'pipe', 'inherit'] });
  const closed = Promise.all([once(unpack, 'close'), once(grep, 'close')]);
  closed.catch(() => {});
  unpack.stdout.destroy(); // grep has its own handle
  yield* createInterface({ input: grep.stdout, crlfDelay: Infinity });
  for (const [code] of await closed) if (code) throw new Error(`Unpacking ${file} failed (exit code ${code})`);
}
