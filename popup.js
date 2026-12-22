import { RATINGS, REASONS, emptyData, lists, search, startOfDay, stats } from './core.js';

const $ = (id) => document.getElementById(id);
const tabs = ['due', 'unrated', 'all'];
let data = emptyData();
let active = null;
let confirming = null;
const reasons = new Map(); // picks survive re-rendering

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter(Boolean));
  return node;
}

const label = (s) => s.charAt(0).toUpperCase() + s.slice(1);

function when(ms) {
  const days = Math.round((startOfDay(ms) - startOfDay(Date.now())) / 86400000);
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  if (days === -1) return 'yesterday';
  return days > 0 ? `in ${days} days` : `${-days} days ago`;
}

function duration(ms) {
  const min = Math.max(1, Math.round(ms / 60000));
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`;
}

async function send(type, payload) {
  const reply = await chrome.runtime.sendMessage({ type, payload }).catch(() => null);
  $('error').textContent = reply?.ok ? '' : 'Could not save. Close the popup and try again.';
}

function card(p, kind) {
  const link = el('a', { href: `https://leetcode.com/problems/${p.slug}/`, target: '_blank', rel: 'noreferrer', textContent: p.title });
  const tags = el('div', { className: 'tags' },
    p.difficulty && el('span', { className: `chip ${p.difficulty.toLowerCase()}`, textContent: p.difficulty }),
    ...p.topics.slice(0, 3).map((t) => el('span', { className: 'chip', textContent: t })));

  const facts = [`${p.attempts} ${p.attempts === 1 ? 'submission' : 'submissions'}`];
  if (p.solveMs !== null) facts.push(`solved in about ${duration(p.solveMs)}`);
  if (kind === 'all') {
    facts.push(`last: ${p.history.at(-1).verdict}`);
    facts.push(p.review ? `review ${when(p.review.due)}` : 'not solved yet');
    if (p.reason) facts.push(`struggle: ${p.reason}`);
  } else if (kind === 'due') {
    facts.push(`due ${when(p.review.due)}`);
  } else {
    facts.push(`accepted ${when(p.solvedAt)}`);
  }

  const node = el('article', { className: 'card' }, el('h2', {}, link), tags,
    el('p', { className: 'muted', textContent: facts.join(' \u00b7 ') }));
  node.append(kind === 'all' ? deleteControls(p) : ratingControls(p, kind));
  return node;
}

function ratingControls(p, kind) {
  const select = el('select', { id: `reason-${kind}-${p.slug}` },
    el('option', { value: '', textContent: 'No struggle noted' }),
    ...REASONS.map((r) => el('option', { value: r, textContent: label(r) })));
  select.value = reasons.get(p.slug) ?? p.reason;
  select.addEventListener('change', () => reasons.set(p.slug, select.value));

  const buttons = RATINGS.map((rating) => {
    const b = el('button', { type: 'button', textContent: label(rating), id: `${kind}-${rating}-${p.slug}` });
    b.setAttribute('aria-label', `${label(rating)}: ${p.title}`);
    b.addEventListener('click', () => send('rate', { slug: p.slug, rating, reason: select.value, ofSolve: kind === 'unrated' }));
    return b;
  });

  const group = el('div', { className: 'rating' }, ...buttons);
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', `How did ${p.title} go?`);
  return el('div', {},
    el('p', { className: 'ask', textContent: 'How did it go?' }), group,
    el('label', { className: 'reason muted' }, 'Struggle (optional)', select));
}

function deleteControls(p) {
  const button = (id, textContent, onClick, className = 'quiet') => {
    const b = el('button', { type: 'button', id: `${id}-${p.slug}`, textContent, className });
    b.setAttribute('aria-label', `${textContent}: ${p.title}`);
    b.addEventListener('click', onClick);
    return b;
  };
  const ask = (slug, focus) => {
    confirming = slug;
    render();
    $(`${focus}-${p.slug}`)?.focus();
  };
  return el('div', { className: 'actions' }, ...(confirming === p.slug
    ? [button('confirm', 'Confirm delete', () => send('delete', { slug: p.slug }), 'danger'),
      button('cancel', 'Cancel', () => ask(null, 'delete'))]
    : [button('delete', 'Delete', () => ask(p.slug, 'cancel'))]));
}

function empty(title, body) {
  return el('div', { className: 'empty' }, el('strong', { textContent: title }), el('p', { className: 'muted', textContent: body }));
}

function render() {
  const focused = document.activeElement?.id;
  const now = Date.now();
  const groups = lists(data, now);
  const s = stats(data, now);
  $('stats').textContent = `${s.tracked} tracked \u00b7 ${s.solved} solved \u00b7 ${s.submissions} submissions`;

  // Open where there is something to do.
  active ??= groups.unrated.length ? 'unrated' : 'due';
  for (const name of tabs) {
    const tab = $(`tab-${name}`);
    tab.querySelector('.count').textContent = groups[name].length;
    tab.setAttribute('aria-selected', String(name === active));
    tab.tabIndex = name === active ? 0 : -1;
    $(`panel-${name}`).hidden = name !== active;
  }

  const first = s.tracked
    ? null
    : () => empty('Nothing tracked yet', 'Submit a solution on leetcode.com and it will appear here. "Run code" is ignored. If a LeetCode tab was already open when you installed, reload it.');
  const fill = (id, items, kind, otherwise) =>
    $(id).replaceChildren(...(items.length ? items.map((p) => card(p, kind)) : [(first ?? otherwise)()]));

  fill('panel-due', groups.due, 'due', () => empty('All caught up', 'No reviews are due today.'));
  fill('panel-unrated', groups.unrated, 'unrated', () => empty('Nothing to rate', 'Accepted solves wait here for your rating.'));
  fill('all-list', search(groups.all, $('search').value), 'all', () => empty('No matches', 'Try a different search.'));
  $('search').hidden = !s.tracked;
  $('export').disabled = !s.tracked;
  // A rated or deleted card disappears; keep keyboard users on the current tab.
  if (focused) ($(focused) ?? $(`tab-${active}`)).focus();
}

function show(name) {
  active = name;
  confirming = null;
  render();
}

tabs.forEach((name, i) => {
  $(`tab-${name}`).addEventListener('click', () => show(name));
  $(`tab-${name}`).addEventListener('keydown', (event) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step) return;
    const next = tabs[(i + step + tabs.length) % tabs.length];
    show(next);
    $(`tab-${next}`).focus();
  });
});

$('search').addEventListener('input', render);

$('export').addEventListener('click', () => {
  const body = { exportedAt: new Date().toISOString(), version: 1, problems: Object.values(data.problems) };
  const url = URL.createObjectURL(new Blob([JSON.stringify(body, null, 2)], { type: 'application/json' }));
  el('a', { href: url, download: 'leetcode-review-coach.json' }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

async function refresh() {
  data = { ...emptyData(), ...(await chrome.storage.local.get(Object.keys(emptyData()))) };
  render();
}

chrome.storage.onChanged.addListener(refresh);
refresh();
