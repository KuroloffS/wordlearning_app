// Local runner (long polling). The production deployment is the Supabase Edge Function in
// supabase/functions/telegram-bot — do NOT run this with the same BOT_TOKEN at the same time:
// starting long polling removes the webhook (the Edge Function sets it back within an hour).
import http from 'node:http';
import { readdirSync, readFileSync } from 'node:fs';
import { createBot } from './bot.js';
import { createSupabaseDb } from './db/supabase.js';
import { createMemoryDb, parseEntries } from './db/memory.js';
import { startBackgroundLoop } from './reminders.js';
import { setupProfile } from './setup.js';
import { createTranslator } from './translate.js';
import { createLibrary } from './library.js';
import { createAudioFetcher } from './audio.js';

try {
  process.loadEnvFile(); // reads .env if present (Node >= 20.12)
} catch {}

const env = process.env;
function required(name) {
  if (!env[name]) {
    console.error(`Missing environment variable ${name}. Copy .env.example to .env and fill it in.`);
    process.exit(1);
  }
  return env[name];
}

const token = required('BOT_TOKEN');
let db;
if (env.DB === 'memory') {
  console.warn('⚠️  DB=memory: data is kept in RAM and lost on restart (for local testing only).');
  const files = new URL('../../supabase/dictionary/', import.meta.url);
  const words = readdirSync(files).filter((f) => f.endsWith('.tsv')).flatMap((f) => parseEntries(readFileSync(new URL(f, files), 'utf8')));
  db = createMemoryDb({ words });
} else {
  db = createSupabaseDb(required('SUPABASE_URL'), required('SUPABASE_SERVICE_ROLE_KEY'));
}

const library = createLibrary({ db, translate: createTranslator({ relay: db.machineTranslate, email: env.MYMEMORY_EMAIL }) });
const bot = createBot(token, db, { library, fetchAudio: createAudioFetcher() });
await setupProfile(bot.api);

const stopBackground = startBackgroundLoop(bot.api, db, {
  everySec: Number(env.REMINDER_CHECK_SECONDS || 60),
  idleMin: Number(env.REMINDER_IDLE_MINUTES || 20),
  library,
});

// Optional health-check endpoint for hosts that expect a web port.
let server;
if (env.PORT) server = http.createServer((_req, res) => res.end('ok')).listen(Number(env.PORT));

const shutdown = async () => {
  stopBackground();
  server?.close();
  await bot.stop();
  process.exit(0);
};
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);

await bot.start({
  allowed_updates: ['message', 'callback_query'],
  onStart: (me) => console.log(`✅ Bot @${me.username} is running (long polling)`),
});
