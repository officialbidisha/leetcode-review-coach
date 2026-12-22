import test from 'node:test';
import assert from 'node:assert/strict';
import * as core from '../core.js';

const NOW = new Date(2026, 5, 10, 12).getTime();
const DAY = 86400000;
const verdict = (id, code = 10, slug = 'two-sum') =>
  core.parseVerdict({ id, slug, state: 'SUCCESS', statusCode: code });

test('parseVerdict ignores run code, pending states and bad input', () => {
  const base = { id: '123', slug: 'two-sum', state: 'SUCCESS', statusCode: 10 };
  assert.deepEqual(core.parseVerdict(base), { id: '123', slug: 'two-sum', verdict: 'Accepted', accepted: true });
  assert.equal(core.parseVerdict({ ...base, id: 'runcode_1.2_abc' }), null);
  assert.equal(core.parseVerdict({ ...base, state: 'PENDING' }), null);
  assert.equal(core.parseVerdict({ ...base, state: 'STARTED' }), null);
  assert.equal(core.parseVerdict({ ...base, slug: '../x' }), null);
  assert.equal(core.parseVerdict({ ...base, statusCode: undefined }), null);
  assert.equal(core.parseVerdict({ ...base, statusCode: 11 }).accepted, false);
  assert.equal(core.parseVerdict({ ...base, statusCode: 99, statusMsg: 'x'.repeat(500) }).verdict.length, 40);
  assert.equal(core.parseVerdict(null), null);
});

test('parseMeta limits and drops invalid fields', () => {
  const meta = core.parseMeta({ slug: 'a', title: 't'.repeat(999), difficulty: 'Nope', topics: Array(50).fill('x'.repeat(99)) });
  assert.equal(meta.title.length, 200);
  assert.equal(meta.difficulty, undefined);
  assert.equal(meta.topics.length, 12);
  assert.equal(meta.topics[0].length, 40);
  assert.equal(core.parseMeta({ slug: 'A B' }), null);
});

test('schedule grows with good ratings and resets on again', () => {
  const a = core.schedule(null, 'good', NOW);
  const b = core.schedule(a, 'good', NOW);
  const c = core.schedule(b, 'good', NOW);
  assert.deepEqual([a.interval, b.interval, c.interval], [1, 6, 15]);
  assert.equal(a.due, new Date(2026, 5, 11).getTime());
  const again = core.schedule(c, 'again', NOW);
  assert.deepEqual([again.interval, again.reps, again.ease], [1, 0, 2.3]);
  assert.equal(core.schedule(null, 'easy', NOW).interval, 4);
  assert.ok(core.schedule(c, 'hard', NOW).interval < core.schedule(c, 'good', NOW).interval);
  assert.ok(core.schedule(c, 'easy', NOW).interval > core.schedule(c, 'good', NOW).interval);
  let s = c;
  for (let i = 0; i < 30; i++) s = core.schedule(s, 'hard', NOW);
  assert.equal(s.ease, 1.3);
  assert.ok(s.interval <= 365);
  assert.throws(() => core.schedule(null, 'meh', NOW));
});

test('records attempts, dedupes by id, times the solve and schedules a default', () => {
  const data = core.emptyData();
  core.recordOpen(data, 'two-sum', NOW);
  core.recordOpen(data, 'two-sum', NOW + 1000);
  core.recordVerdict(data, verdict('1', 11), NOW + 60000);
  core.recordVerdict(data, verdict('1', 11), NOW + 61000);
  assert.equal(data.problems['two-sum'].attempts, 1);
  assert.equal(data.problems['two-sum'].review, null);
  core.recordVerdict(data, verdict('2'), NOW + 120000);
  const p = data.problems['two-sum'];
  assert.equal(p.solveMs, 120000);
  assert.equal(p.needsRating, true);
  assert.equal(p.review.interval, 1);
  assert.equal(p.title, 'Two Sum');
});

test('history is capped', () => {
  const data = core.emptyData();
  for (let i = 0; i < 40; i++) core.recordVerdict(data, verdict(String(i), 11), NOW);
  assert.equal(data.problems['two-sum'].history.length, 20);
  assert.equal(data.problems['two-sum'].attempts, 40);
});

test('rating a fresh solve replaces the default, and same day resubmits do not advance', () => {
  const data = core.emptyData();
  core.recordVerdict(data, verdict('1'), NOW);
  core.rate(data, 'two-sum', 'easy', 'edge case', true, NOW);
  const p = data.problems['two-sum'];
  assert.deepEqual([p.review.interval, p.review.reps, p.needsRating, p.reason], [4, 1, false, 'edge case']);
  core.recordVerdict(data, verdict('2'), NOW + 1000);
  assert.deepEqual([p.review.interval, p.needsRating], [4, false]);
  core.rate(data, 'two-sum', 'good', '', false, NOW + DAY); // not due yet
  assert.equal(p.review.reps, 1);
  core.rate(data, 'two-sum', 'good', 'not a reason', false, NOW + 5 * DAY);
  assert.deepEqual([p.review.reps, p.review.interval, p.reason], [2, 6, '']);
  core.recordVerdict(data, verdict('3'), NOW + 5 * DAY + 1000);
  assert.equal(p.review.reps, 2);
});

test('rating a solve late does not count as a second review', () => {
  const data = core.emptyData();
  core.recordVerdict(data, verdict('1'), NOW);
  core.rate(data, 'two-sum', 'good', '', true, NOW + 3 * DAY);
  const p = data.problems['two-sum'];
  assert.deepEqual([p.review.reps, p.review.interval], [1, 1]);
  assert.ok(core.isDue(p, NOW + 3 * DAY));
});

test('metadata, lists, search, stats and delete', () => {
  const data = core.emptyData();
  core.recordMeta(data, core.parseMeta({ slug: 'two-sum', title: 'Two Sum', difficulty: 'Easy', topics: ['Array'] }));
  core.recordVerdict(data, verdict('1'), NOW);
  core.recordVerdict(data, verdict('2', 14, 'word-ladder'), NOW);
  core.recordMeta(data, core.parseMeta({ slug: 'word-ladder', difficulty: 'Hard' }));
  assert.equal(data.problems['two-sum'].difficulty, 'Easy');
  assert.equal(data.problems['word-ladder'].difficulty, 'Hard');
  assert.deepEqual(core.stats(data, NOW + 2 * DAY), { tracked: 2, solved: 1, submissions: 2, due: 1 });
  const { all, due, unrated } = core.lists(data, NOW);
  assert.deepEqual([all.length, due.length, unrated.length], [2, 0, 1]);
  assert.equal(core.search(all, 'array')[0].slug, 'two-sum');
  core.remove(data, 'two-sum');
  assert.equal(core.stats(data, NOW).tracked, 1);
});
