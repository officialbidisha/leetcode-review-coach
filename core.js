// Pure logic: validation, recording, scheduling, stats. No browser APIs.
export const RATINGS = ['again', 'hard', 'good', 'easy'];
export const REASONS = ['wrong pattern', 'edge case', 'complexity', 'bug'];
export const DEFAULT_RATING = 'good';
const HISTORY_CAP = 20;
const ID_CAP = 200;
const META_CAP = 300;
const OPEN_MAX_MS = 6 * 60 * 60 * 1000;

const VERDICTS = {
  10: 'Accepted', 11: 'Wrong Answer', 12: 'Memory Limit Exceeded', 13: 'Output Limit Exceeded',
  14: 'Time Limit Exceeded', 15: 'Runtime Error', 16: 'Internal Error', 20: 'Compile Error',
};

export const isSlug = (s) => typeof s === 'string' && s.length <= 120 && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(s);

const text = (s, max) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, max) : '');

export function parseMeta(raw) {
  if (!raw || !isSlug(raw.slug)) return null;
  const meta = { slug: raw.slug };
  const title = text(raw.title, 200);
  if (title) meta.title = title;
  if (['Easy', 'Medium', 'Hard'].includes(raw.difficulty)) meta.difficulty = raw.difficulty;
  if (Array.isArray(raw.topics)) {
    const topics = raw.topics.slice(0, 12).map((t) => text(t, 40)).filter(Boolean);
    if (topics.length) meta.topics = topics;
  }
  return meta;
}

// Only finished, real submissions count. "Run code" ids are not numeric.
export function parseVerdict(raw) {
  if (!raw || raw.state !== 'SUCCESS' || !isSlug(raw.slug)) return null;
  const id = String(raw.id);
  if (!/^\d{1,20}$/.test(id)) return null;
  const code = Number(raw.statusCode);
  const verdict = VERDICTS[code] || text(raw.statusMsg, 40);
  if (!verdict) return null;
  return { id, slug: raw.slug, verdict, accepted: code === 10 || verdict === 'Accepted' };
}

export const titleFromSlug = (slug) =>
  slug.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');

export function startOfDay(ms) {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

// Calendar arithmetic, so daylight saving changes do not shift the due day.
export function addDays(ms, days) {
  const d = new Date(startOfDay(ms));
  d.setDate(d.getDate() + days);
  return d.getTime();
}

// Simplified SM-2.
export function schedule(prev, rating, now) {
  if (!RATINGS.includes(rating)) throw new Error('unknown rating');
  let { reps = 0, interval = 0, ease = 2.5 } = prev || {};
  if (rating === 'again') {
    reps = 0;
    interval = 1;
    ease -= 0.2;
  } else {
    if (rating === 'hard') {
      ease -= 0.15;
      interval = reps === 0 ? 1 : Math.max(interval + 1, Math.round(interval * 1.2));
    } else if (rating === 'good') {
      interval = reps === 0 ? 1 : reps === 1 ? 6 : Math.round(interval * ease);
    } else {
      interval = reps === 0 ? 4 : Math.round(interval * ease * 1.3);
      ease += 0.15;
    }
    reps += 1;
  }
  ease = Math.max(1.3, Math.round(ease * 100) / 100);
  interval = Math.min(365, Math.max(1, interval));
  return { reps, interval, ease, due: addDays(now, interval), rating };
}

export const isDue = (p, now) => Boolean(p.review) && p.review.due <= now;

export const emptyData = () => ({ problems: {}, meta: {}, opens: {} });

export function recordOpen(data, slug, now) {
  if (!isSlug(slug)) return data;
  for (const [key, at] of Object.entries(data.opens)) {
    if (now - at > OPEN_MAX_MS) delete data.opens[key];
  }
  data.opens[slug] ??= now;
  return data;
}

export function recordMeta(data, meta) {
  const { slug, ...fields } = meta;
  data.meta[slug] = { ...data.meta[slug], ...fields };
  const keys = Object.keys(data.meta);
  if (keys.length > META_CAP) delete data.meta[keys[0]];
  if (data.problems[slug]) Object.assign(data.problems[slug], fields);
  return data;
}

export function recordVerdict(data, v, now) {
  const p = data.problems[v.slug] ?? {
    slug: v.slug, title: titleFromSlug(v.slug), difficulty: '', topics: [],
    attempts: 0, history: [], ids: [], solveMs: null, solvedAt: null, reviewedAt: null,
    needsRating: false, reason: '', review: null, prev: null,
  };
  if (p.ids.includes(v.id)) return data;
  data.problems[v.slug] = Object.assign(p, data.meta[v.slug]);
  p.ids = [...p.ids, v.id].slice(-ID_CAP);
  p.attempts += 1;
  p.history = [...p.history, { verdict: v.verdict, at: now }].slice(-HISTORY_CAP);
  p.updatedAt = now;
  if (!v.accepted) return data;

  const opened = data.opens[v.slug];
  delete data.opens[v.slug];
  // One review per day: resubmitting (for example to optimise) must not advance the schedule again.
  if (p.reviewedAt !== null && startOfDay(p.reviewedAt) === startOfDay(now)) return data;
  p.reviewedAt = now;
  p.solveMs = opened && now - opened <= OPEN_MAX_MS ? now - opened : null;
  p.solvedAt = now;
  p.prev = p.review;
  p.review = schedule(p.prev, DEFAULT_RATING, now);
  p.needsRating = true;
  p.reason = '';
  return data;
}

// ofSolve: the rating describes the last accepted solve and replaces its default schedule,
// however late it is given. Otherwise it is a new review of a due problem.
export function rate(data, slug, rating, reason, ofSolve, now) {
  const p = data.problems[slug];
  if (!p || !p.review || !RATINGS.includes(rating)) return data;
  if (ofSolve && p.needsRating) {
    p.review = schedule(p.prev, rating, p.solvedAt);
  } else if (isDue(p, now)) {
    p.prev = p.review;
    p.review = schedule(p.prev, rating, now);
    p.reviewedAt = now;
  } else {
    return data;
  }
  p.needsRating = false;
  p.reason = REASONS.includes(reason) ? reason : '';
  return data;
}

export function remove(data, slug) {
  delete data.problems[slug];
  delete data.meta[slug];
  delete data.opens[slug];
  return data;
}

export function lists(data, now) {
  const all = Object.values(data.problems);
  return {
    due: all.filter((p) => isDue(p, now)).sort((a, b) => a.review.due - b.review.due),
    unrated: all.filter((p) => p.needsRating).sort((a, b) => b.solvedAt - a.solvedAt),
    all: all.sort((a, b) => b.updatedAt - a.updatedAt),
  };
}

export function search(problems, query) {
  const q = query.trim().toLowerCase();
  if (!q) return problems;
  return problems.filter((p) => [p.title, p.slug, p.difficulty, ...p.topics].join(' ').toLowerCase().includes(q));
}

export function stats(data, now) {
  const all = Object.values(data.problems);
  return {
    tracked: all.length,
    solved: all.filter((p) => p.solvedAt !== null).length,
    submissions: all.reduce((n, p) => n + p.attempts, 0),
    due: all.filter((p) => isDue(p, now)).length,
  };
}
