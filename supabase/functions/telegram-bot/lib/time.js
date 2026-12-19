// GENERATED from bot/src/time.js by bot/scripts/build-edge.mjs — edit the source file, then run `npm run build:edge` in bot/.
// Time helpers that work with a fixed UTC offset (in minutes) per user.
import { DAY, HOUR, MINUTE } from './srs.js';

/** Timestamp (ms) of local midnight for the day containing `now`. */
export function startOfLocalDay(now, offsetMin) {
  const off = offsetMin * MINUTE;
  return Math.floor((now + off) / DAY) * DAY - off;
}

export function localHour(now, offsetMin) {
  return Math.floor(((now + offsetMin * MINUTE) % DAY + DAY) % DAY / HOUR);
}

export function localDayKey(now, offsetMin) {
  return new Date(now + offsetMin * MINUTE).toISOString().slice(0, 10);
}

export function localTime(now, offsetMin) {
  return new Date(now + offsetMin * MINUTE).toISOString().slice(11, 16);
}

/** A learning day starts at 04:00 local time (as in Anki), so a late-evening review still counts as "today". */
export const DAY_START_HOUR = 4;

/**
 * When an interval of `days` whole days ends: 04:00 local time, `days` learning days after `now`.
 * All words due on a day are ready together in the morning, so the daily reminder includes them,
 * and the reminder time no longer depends on the minute a word was last reviewed.
 */
export function dueOnDay(now, offsetMin, days) {
  const shift = offsetMin * MINUTE - DAY_START_HOUR * HOUR;
  return (Math.floor((now + shift) / DAY) + days) * DAY - shift;
}

/** Daily reminder times are between 04:00 (the start of the learning day) and 23:59. */
export const REMIND_MIN = DAY_START_HOUR * 60;
export const REMIND_MAX = 23 * 60 + 59;
export const DEFAULT_REMIND_MINUTE = 9 * 60;

/** 540 → "09:00" */
export function formatClock(minuteOfDay) {
  const m = Number.isFinite(minuteOfDay) ? minuteOfDay : DEFAULT_REMIND_MINUTE;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** Parses a reminder time: "9", "09:30", "19.30", "7:05". Returns minutes after midnight or null. */
export function parseClock(text) {
  const m = String(text).trim().match(/^(\d{1,2})(?:[:.](\d{2}))?$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  if (h > 23 || min > 59) return null;
  const value = h * 60 + min;
  return value >= REMIND_MIN && value <= REMIND_MAX ? value : null;
}

export function formatOffset(offsetMin) {
  const sign = offsetMin < 0 ? '-' : '+';
  const abs = Math.abs(offsetMin);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return `UTC${sign}${h}${m ? ':' + String(m).padStart(2, '0') : ''}`;
}

/** Parses "+5", "-3", "5:30", "UTC+5:30", "GMT-4". Returns minutes or null. */
export function parseOffset(text) {
  const m = String(text).trim().toUpperCase().replace(/^(UTC|GMT)\s*/, '').match(/^([+-]?)(\d{1,2})(?::?(\d{2}))?$/);
  if (!m) return null;
  const minutes = Number(m[2]) * 60 + Number(m[3] || 0);
  const value = m[1] === '-' ? -minutes : minutes;
  if (value < -720 || value > 840 || Number(m[3] || 0) >= 60) return null;
  return value;
}

/** Consecutive days (ending today, or yesterday if today has no reviews yet) present in `dayKeys`. */
export function streakFromDays(dayKeys, now, offsetMin) {
  const set = new Set(dayKeys);
  let t = now;
  if (!set.has(localDayKey(t, offsetMin))) t -= DAY;
  let count = 0;
  while (set.has(localDayKey(t, offsetMin))) {
    count++;
    t -= DAY;
  }
  return count;
}
