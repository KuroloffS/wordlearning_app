// In-memory implementation of the same interface as db/supabase.js.
// Used by the tests, and handy for trying the bot locally without a database (DB=memory).
import { randomUUID } from 'node:crypto';
import { DAY, MINUTE } from '../../../js/srs.js';
import { startOfLocalDay, DEFAULT_REMIND_MINUTE } from '../time.js';

const USER_DEFAULTS = {
  mode: 'flip',
  direction: 'forward',
  new_per_day: 20,
  remind: true,
  remind_minute: DEFAULT_REMIND_MINUTE,
  tz_offset_min: 300,
  lang: 'ru',
  learn: 'de',
  auto_translate: true,
  pending: null,
  last_active_at: null,
  last_notified_at: null,
};

const localDate = (t, off) => new Date(t + off * MINUTE).toISOString().slice(0, 10);

/** Entries from the data files in supabase/dictionary (their columns: scripts/dictionary/export.mjs). */
export function parseEntries(tsv) {
  return tsv
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [id, lang, key, lemma, article, cls, ipa, audio, tr, main, weight, forms] = line.split('\t');
      return { id: Number(id), lang, key, lemma, article, cls, ipa, audio, tr, main: Number(main), weight: Number(weight), forms: forms.split('|') };
    });
}

/** Similarity of two words as PostgreSQL's pg_trgm calculates it: shared groups of three letters. */
function similarity(a, b) {
  const groups = (s) => new Set(s.split(/[^\p{L}\p{N}]+/u).filter(Boolean).flatMap((w) => Array.from({ length: w.length + 1 }, (_, i) => `  ${w} `.slice(i, i + 3))));
  const [x, y] = [groups(a), groups(b)];
  const shared = [...x].filter((g) => y.has(g)).length;
  return shared / (x.size + y.size - shared);
}

/** @param {{ words?: ReturnType<typeof parseEntries> }} [options] `words`: the dictionary */
export function createMemoryDb({ words = [] } = {}) {
  const users = new Map();
  const appState = new Map();
  let cards = [];
  let log = [];
  let byForm = null; // dictionary: key → entries
  const clone = (x) => (x ? structuredClone(x) : null);

  return {
    _state: {
      users,
      appState,
      get cards() {
        return cards;
      },
      get log() {
        return log;
      },
    },

    async touchUser(from, now, defaults = {}) {
      const prev = users.get(from.id) || {
        ...USER_DEFAULTS,
        id: from.id,
        lang: defaults.lang ?? 'ru',
        learn: defaults.learn ?? 'de',
        tz_offset_min: defaults.tz_offset_min ?? 300,
        created_at: now,
      };
      const u = {
        ...prev,
        username: from.username ?? null,
        first_name: from.first_name ?? null,
        language_code: from.language_code ?? null,
        last_active_at: now,
      };
      users.set(from.id, u);
      return clone(u);
    },
    async getUser(id) {
      return clone(users.get(id));
    },
    async updateUser(id, patch) {
      const u = users.get(id);
      if (u) users.set(id, { ...u, ...structuredClone(patch) });
    },
    async addCards(userId, items, now) {
      const added = [];
      items.forEach((it, i) => {
        const word = String(it.word || '').trim().slice(0, 200);
        const translation = String(it.translation || '').trim().slice(0, 300);
        if (!word || !translation) return;
        if (cards.some((c) => c.user_id === userId && c.word.toLowerCase() === word.toLowerCase())) return;
        const card = {
          id: randomUUID(),
          user_id: userId,
          word,
          translation,
          example: String(it.example || '').trim().slice(0, 500),
          phonetic: String(it.phonetic || '').slice(0, 100),
          audio_url: String(it.audio_url || '').slice(0, 500),
          audio_file_id: '',
          enriched: !!it.enriched,
          stage: 0,
          reps: 0,
          lapses: 0,
          due: now,
          last_reviewed: null,
          created_at: now + i + 1,
        };
        cards.push(card);
        added.push(clone(card));
      });
      return added;
    },
    async getCard(userId, id) {
      return clone(cards.find((c) => c.user_id === userId && c.id === id));
    },
    async getNextCard(userId, now, allowNew) {
      const mine = cards.filter((c) => c.user_id === userId);
      const due = mine.filter((c) => c.reps > 0 && c.due <= now).sort((a, b) => a.due - b.due)[0];
      if (due) return clone(due);
      if (!allowNew) return null;
      return clone(mine.filter((c) => c.reps === 0).sort((a, b) => a.created_at - b.created_at)[0]);
    },
    async saveReview(card, prevReps, grade, wasNew, now) {
      const i = cards.findIndex((c) => c.id === card.id && c.user_id === card.user_id && c.reps === prevReps);
      if (i < 0) return false;
      cards[i] = { ...cards[i], stage: card.stage, reps: card.reps, lapses: card.lapses, due: card.due, last_reviewed: card.last_reviewed };
      log.push({ user_id: card.user_id, card_id: card.id, grade, was_new: wasNew, reviewed_at: now });
      return true;
    },
    async updateCardText(userId, id, { word, translation, example, phonetic = '', audio_url = '', enriched = false }) {
      const c = cards.find((x) => x.user_id === userId && x.id === id);
      if (!c) return 'missing';
      const w = word.trim().slice(0, 200);
      if (cards.some((x) => x.user_id === userId && x.id !== id && x.word.toLowerCase() === w.toLowerCase())) return 'duplicate';
      if (enriched || w.toLowerCase() !== c.word.toLowerCase()) {
        Object.assign(c, { phonetic: phonetic.slice(0, 100), enriched, audio_file_id: audio_url === c.audio_url ? c.audio_file_id : '', audio_url });
      }
      Object.assign(c, { word: w, translation: translation.trim().slice(0, 300), example: (example ?? '').trim().slice(0, 500) });
      return 'ok';
    },
    async countDue(userId, now) {
      return cards.filter((c) => c.user_id === userId && c.reps > 0 && c.due <= now).length;
    },
    async countNew(userId) {
      return cards.filter((c) => c.user_id === userId && c.reps === 0).length;
    },
    async countNewLearnedSince(userId, since) {
      return log.filter((l) => l.user_id === userId && l.was_new && l.reviewed_at >= since).length;
    },
    async nextDueAt(userId, now) {
      const d = cards.filter((c) => c.user_id === userId && c.reps > 0 && c.due > now).map((c) => c.due);
      return d.length ? Math.min(...d) : null;
    },
    async recentAnswers(userId, excludeId, field) {
      return cards
        .filter((c) => c.user_id === userId && c.id !== excludeId)
        .sort((a, b) => b.created_at - a.created_at)
        .slice(0, 60)
        .map((c) => c[field]);
    },
    async listCards(userId, { offset = 0, limit = 20, search = '' } = {}) {
      const s = search.toLowerCase();
      const all = cards
        .filter((c) => c.user_id === userId)
        .filter((c) => !s || c.word.toLowerCase().includes(s) || c.translation.toLowerCase().includes(s))
        .sort((a, b) => b.created_at - a.created_at);
      return { cards: clone(all.slice(offset, offset + limit)), total: all.length };
    },
    async allCards(userId) {
      return clone(cards.filter((c) => c.user_id === userId).sort((a, b) => a.created_at - b.created_at));
    },
    async deleteCard(userId, id) {
      const before = cards.length;
      cards = cards.filter((c) => !(c.user_id === userId && c.id === id));
      return cards.length < before;
    },
    async resetCard(userId, id, now) {
      const c = cards.find((x) => x.user_id === userId && x.id === id);
      if (!c) return false;
      Object.assign(c, { stage: 0, reps: 0, lapses: 0, due: now, last_reviewed: null });
      return true;
    },
    async deleteAllCards(userId) {
      cards = cards.filter((c) => c.user_id !== userId);
    },
    async stats(userId, now, off, maxStage) {
      const c = cards.filter((x) => x.user_id === userId);
      const l = log.filter((x) => x.user_id === userId);
      const today = localDate(now, off);
      const lt = l.filter((x) => localDate(x.reviewed_at, off) === today);
      const forecast = Array.from({ length: 7 }, (_, n) => {
        const day = localDate(now + n * DAY, off);
        return c.filter(
          (x) => x.reps > 0 && (n === 0 ? x.due <= now || localDate(x.due, off) === day : x.due > now && localDate(x.due, off) === day),
        ).length;
      });
      return {
        total: c.length,
        new: c.filter((x) => x.reps === 0).length,
        learning: c.filter((x) => x.reps > 0 && x.stage < 4).length,
        known: c.filter((x) => x.reps > 0 && x.stage >= 4 && x.stage < maxStage).length,
        mastered: c.filter((x) => x.reps > 0 && x.stage >= maxStage).length,
        due: c.filter((x) => x.reps > 0 && x.due <= now).length,
        reviews_today: lt.length,
        correct_today: lt.filter((x) => x.grade >= 1).length,
        new_today: lt.filter((x) => x.was_new).length,
        reviews_total: l.length,
        correct_total: l.filter((x) => x.grade >= 1).length,
        days: [...new Set(l.map((x) => localDate(x.reviewed_at, off)))].sort().reverse(),
        forecast,
      };
    },
    /** Same rules as public.claim_daily_reminders(). */
    async claimReminders(now, idleMin, windowMin, limit, test = false) {
      const out = [];
      for (const u of users.values()) {
        if (out.length >= limit) break;
        if (!u.remind || (test ? u.id >= 0 : u.id <= 0)) continue;
        if (u.last_active_at != null && u.last_active_at >= now - idleMin * MINUTE) continue;
        const dayStart = startOfLocalDay(now, u.tz_offset_min);
        const mark = dayStart + u.remind_minute * MINUTE; // today's reminder time
        if (now < mark || now >= mark + windowMin * MINUTE) continue;
        if (u.last_notified_at != null && u.last_notified_at >= mark) continue; // already reminded today
        const mine = cards.filter((c) => c.user_id === u.id);
        const due = mine.filter((c) => c.reps > 0 && c.due <= now).length;
        const studiedToday = log.some((l) => l.user_id === u.id && l.reviewed_at >= dayStart);
        const fresh = studiedToday ? 0 : Math.min(mine.filter((c) => c.reps === 0).length, Math.max(0, u.new_per_day));
        if (!due && !fresh) continue;
        out.push({ user_id: u.id, due_count: due, new_count: fresh, lang: u.lang, prev_notified_at: u.last_notified_at, remind_minute: u.remind_minute });
        u.last_notified_at = now;
      }
      return out;
    },
    async cardsToEnrich(limit) {
      return cards
        .filter((c) => !c.enriched)
        .sort((a, b) => a.created_at - b.created_at)
        .slice(0, limit)
        .map((c) => ({ id: c.id, word: c.word, translation: c.translation }));
    },
    async saveEnrichment(id, { phonetic = '', audio_url = '', word }) {
      const c = cards.find((x) => x.id === id);
      if (!c) return;
      Object.assign(c, { phonetic, audio_url, audio_file_id: '', enriched: true });
      const taken = word && cards.some((x) => x.user_id === c.user_id && x.id !== id && x.word.toLowerCase() === word.toLowerCase());
      if (word && !taken) c.word = word;
    },
    async saveAudioFileId(id, fileId) {
      const c = cards.find((x) => x.id === id);
      if (c) c.audio_file_id = fileId;
    },
    async findEntries(keys) {
      for (const row of byForm ? [] : words) {
        byForm ??= new Map();
        for (const form of row.forms) byForm.set(form, [...(byForm.get(form) ?? []), row]);
      }
      const matched = new Map(); // entry → keys
      for (const key of keys) for (const row of byForm?.get(key) ?? []) matched.set(row, [...(matched.get(row) ?? []), key]);
      return [...matched].map(([{ forms, ...row }, list]) => ({ ...row, matched: list }));
    },
    async entriesById(ids) {
      return ids.map((id) => words.find((r) => r.id === id)).filter(Boolean).map(({ forms, ...row }) => row);
    },
    async similarEntries(key, lang) {
      return words
        .filter((r) => r.lang === lang && r.tr)
        .map(({ forms, ...row }) => ({ ...row, similarity: similarity(row.key, key) }))
        .filter((r) => r.similarity >= 0.3)
        .sort((a, b) => b.similarity - a.similarity || b.weight - a.weight)
        .slice(0, 20);
    },
    async getAppState(key) {
      return clone(appState.get(key) ?? null);
    },
    async setAppState(key, value) {
      appState.set(key, structuredClone(value));
    },
  };
}
