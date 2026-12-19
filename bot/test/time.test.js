import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  startOfLocalDay,
  localHour,
  parseOffset,
  formatOffset,
  streakFromDays,
  localDayKey,
  dueOnDay,
  formatClock,
  parseClock,
} from '../src/time.js';
import { DAY } from '../../js/srs.js';

test('local day and hour with offsets', () => {
  const t = Date.UTC(2026, 0, 5, 21, 30); // 02:30 next day in UTC+5
  assert.equal(localHour(t, 300), 2);
  assert.equal(localDayKey(t, 300), '2026-01-06');
  assert.equal(startOfLocalDay(t, 300), Date.UTC(2026, 0, 5, 19, 0));
  assert.equal(localHour(t, -240), 17);
});

test('multi-day intervals end at 04:00 local time on the due day', () => {
  // UTC+5: 14:12 local on Jan 5 → Jan 6, 04:00 local (= Jan 5, 23:00 UTC), whatever the minute of the review
  assert.equal(dueOnDay(Date.UTC(2026, 0, 5, 9, 12), 300, 1), Date.UTC(2026, 0, 5, 23, 0));
  assert.equal(dueOnDay(Date.UTC(2026, 0, 5, 9, 14, 37), 300, 1), Date.UTC(2026, 0, 5, 23, 0));
  assert.equal(dueOnDay(Date.UTC(2026, 0, 5, 9, 12), 300, 3), Date.UTC(2026, 0, 7, 23, 0));
  // 23:30 local still belongs to the same learning day; 02:00 local belongs to the previous one
  assert.equal(dueOnDay(Date.UTC(2026, 0, 5, 18, 30), 300, 1), Date.UTC(2026, 0, 5, 23, 0));
  assert.equal(dueOnDay(Date.UTC(2026, 0, 5, 21, 0), 300, 1), Date.UTC(2026, 0, 5, 23, 0));
  // negative offset (UTC-4): 10:00 local Jan 5 → 04:00 local Jan 6 = 08:00 UTC
  assert.equal(dueOnDay(Date.UTC(2026, 0, 5, 14, 0), -240, 1), Date.UTC(2026, 0, 6, 8, 0));
});

test('reminder times', () => {
  assert.equal(formatClock(540), '09:00');
  assert.equal(formatClock(1170), '19:30');
  assert.equal(parseClock('9'), 540);
  assert.equal(parseClock('19:30'), 1170);
  assert.equal(parseClock('7.05'), 425);
  assert.equal(parseClock('3:00'), null); // before the learning day starts
  assert.equal(parseClock('24:00'), null);
  assert.equal(parseClock('9:60'), null);
  assert.equal(parseClock('morning'), null);
});

test('offset parsing', () => {
  assert.equal(parseOffset('+5'), 300);
  assert.equal(parseOffset('UTC+5:30'), 330);
  assert.equal(parseOffset('-4'), -240);
  assert.equal(parseOffset('gmt 3'), 180);
  assert.equal(parseOffset('15'), null);
  assert.equal(parseOffset('x'), null);
  assert.equal(formatOffset(330), 'UTC+5:30');
  assert.equal(formatOffset(-240), 'UTC-4');
});

test('streak', () => {
  const now = Date.UTC(2026, 0, 10, 12);
  assert.equal(streakFromDays(['2026-01-10', '2026-01-09', '2026-01-08', '2026-01-06'], now, 0), 3);
  assert.equal(streakFromDays(['2026-01-09', '2026-01-08'], now, 0), 2); // today not studied yet
  assert.equal(streakFromDays(['2026-01-07'], now, 0), 0);
  assert.equal(streakFromDays([], now + DAY, 0), 0);
});
